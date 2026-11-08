import "server-only";
import { randomUUID } from "node:crypto";
import { isPreRegistration, type ResolvedConfig } from "@/config/resolve";
import { isRegistrationOpen } from "@/lib/schedule";
import { registrationInputSchema } from "@/lib/registration-input";
import type { RegistrationRow, RegistrationSheet } from "./sheets/types";
import type { PaymentProviderAdapter } from "./payments/types";
import { withLock } from "./lock";
import { logEvent } from "./http";

export type RegisterResult =
  | {
      ok: true;
      registrationId: string;
      mode: "free" | "paid" | "manual" | "pre";
      redirectUrl: string;
      /** Server-side only (logs): true for any repeat (double submit OR existing email). Never sent to the browser. */
      duplicate: boolean;
    }
  | { ok: false; status: number; code: string; message: string; fieldErrors?: Record<string, string> };

const g = globalThis as unknown as { __cfReqKeys?: Map<string, { rid: string; exp: number; redirectUrl: string; mode: "free" | "paid" | "manual" | "pre" }> };
const recentKeys = (g.__cfReqKeys ??= new Map()) as Map<string, { rid: string; exp: number; redirectUrl: string; mode: "free" | "paid" | "manual" | "pre" }>;

/**
 * Registration flow (all checks server-side):
 *  - closed after registrationClosesAt (server clock) even for direct API calls
 *  - validates name/phone/email + required consents, honeypot
 *  - free: dedupe by email inside the cohort tab, append, then thank-you
 *  - paid: ALWAYS save the lead first (pending), then hand off to checkout
 *  - v1.4 pre-registration: dedupe by email like free, status pre_registered, no checkout, no access
 * Nothing reports success unless the sheet write succeeded.
 *
 * Privacy (v1.1): the response NEVER reveals whether an email was already registered or paid.
 * New, repeat and already-paid emails get the same response shape, message and receipt.
 */
export async function register(
  cfg: ResolvedConfig,
  raw: unknown,
  deps: {
    sheet: RegistrationSheet;
    adapter: PaymentProviderAdapter | null;
    now: Date;
    origin: string;
    /** Injected only by tests to simulate separate server instances (no shared memory). */
    lock?: <T>(key: string, fn: () => Promise<T>) => Promise<T>;
  },
): Promise<RegisterResult> {
  if (!isRegistrationOpen(cfg, deps.now)) {
    return { ok: false, status: 403, code: "registration_closed", message: cfg.landing.registrationClosed.title };
  }

  const parsed = registrationInputSchema.safeParse(raw);
  // v1.6.1: report EVERY problem in one response (fields + missing consents), so a visitor never needs a second
  // attempt just to discover the next error.
  const rawConsents = (raw && typeof raw === "object" && (raw as { consents?: unknown }).consents) || {};
  const given = (id: string) => (rawConsents as Record<string, unknown>)[id] === true;
  const consentErrors: Record<string, string> = {};
  for (const c of cfg.registration.consents) if (c.required && !given(c.id)) consentErrors[`consent_${c.id}`] = "יש לסמן כדי להמשיך";
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const i of parsed.error.issues) fieldErrors[String(i.path[0] ?? "form")] ??= i.message;
    if (fieldErrors.website) return { ok: false, status: 400, code: "rejected", message: "הבקשה נדחתה" };
    delete fieldErrors.consents;
    return { ok: false, status: 400, code: "invalid_input", message: "נא לתקן את השדות המסומנים", fieldErrors: { ...fieldErrors, ...consentErrors } };
  }
  const input = parsed.data;

  if (Object.keys(consentErrors).length) {
    return { ok: false, status: 400, code: "consent_required", message: "נא לסמן את ההסכמות המסומנות", fieldErrors: consentErrors };
  }

  const nowMs = deps.now.getTime();
  if (input.requestKey) {
    const hit = recentKeys.get(input.requestKey);
    if (hit && hit.exp > nowMs) return { ok: true, registrationId: hit.rid, mode: hit.mode, redirectUrl: hit.redirectUrl, duplicate: true };
  }

  const tab = cfg.challenge.sheetTabName;
  await withLock(`tab:${tab}`, () => deps.sheet.ensureTab(tab));

  const isPaid = cfg.registration.mode === "paid";
  // v1.4: pre-registration = lead only. Never touches a payment adapter, one row per email (like free).
  const isPre = isPreRegistration(cfg);
  const mode: "free" | "paid" | "manual" | "pre" = isPre ? "pre" : !isPaid ? "free" : deps.adapter?.automatic ? "paid" : "manual";


  const consentRecord = cfg.registration.consents
    .map((c) => `${c.id}=${input.consents[c.id] === true ? "yes" : "no"}`)
    .join(";");

  const row: RegistrationRow = {
    registration_id: randomUUID(),
    cohort_id: cfg.challenge.cohortId,
    created_at: deps.now.toISOString(),
    full_name: input.fullName,
    phone: input.phone,
    email: input.email,
    challenge_type: isPaid ? "paid" : "free",
    payment_status: isPre ? "pre_registered" : !isPaid ? "free" : mode === "paid" ? "pending_payment" : "pending_manual_verification",
    payment_provider: isPaid && !isPre ? deps.adapter!.id : "",
    transaction_id: "",
    payment_verified_at: "",
    consent_record: consentRecord ? `${consentRecord}@${deps.now.toISOString()}` : "",
  };

  const lock = deps.lock ?? withLock;
  if (isPaid && !isPre) {
    // Each checkout attempt is its own row with its own id (an attempt can't be hijacked by someone
    // who only knows the email). Privacy: the visitor is NOT told that an email already paid — that
    // would let anyone check whether an address is registered. Instead the server detects it:
    //  - every attempt does the same lookup (uniform work), and a repeat after a paid row is logged
    //    with registration ids only (no personal data);
    //  - `npm run check:duplicates` lists repeat attempts and double payments for refund review.
    // The payment mechanism itself is unchanged (see TECH_SPEC: duplicate payments).
    const previous = await deps.sheet.findAllByEmail(tab, input.email);
    await deps.sheet.append(tab, row);
    const priorPaid = previous.find((r) => r.payment_status === "paid");
    if (priorPaid) {
      logEvent("paid_repeat_attempt", { registrationId: row.registration_id, priorPaidRegistrationId: priorPaid.registration_id, provider: row.payment_provider });
    } else if (previous.length > 0) {
      logEvent("paid_repeat_attempt_unpaid", { registrationId: row.registration_id, priorAttempts: previous.length });
    }
  } else {
    // Free and pre-registration are deduplicated separately: a pre-registered email can still register
    // for real once the registration opens (its pre_registered row is kept, never changed).
    const counts = isPre
      ? (r: RegistrationRow) => r.payment_status === "pre_registered"
      : (r: RegistrationRow) => r.payment_status !== "duplicate" && r.payment_status !== "pre_registered";
    const winner = await lock(`reg:${tab}:${input.email}`, () => saveFreeOnce(deps.sheet, tab, row, counts));
    if (winner) {
      if (input.requestKey) recentKeys.set(input.requestKey, { rid: winner.registration_id, mode, redirectUrl: "/thank-you", exp: nowMs + 10 * 60_000 });
      return { ok: true, registrationId: winner.registration_id, mode, redirectUrl: "/thank-you", duplicate: true };
    }
  }

  let redirectUrl = "/thank-you";
  if (isPaid && !isPre) {
    const paid = cfg.registration.paid!;
    const checkout = await deps.adapter!.createCheckout({
      registrationId: row.registration_id,
      amount: paid.price,
      currency: paid.currency,
      productName: paid.productName,
      returnUrl: `${deps.origin}/thank-you`,
    });
    redirectUrl = checkout.redirectUrl;
  }

  if (input.requestKey) recentKeys.set(input.requestKey, { rid: row.registration_id, mode, redirectUrl, exp: nowMs + 10 * 60_000 });
  if (recentKeys.size > 2000) for (const [k, v] of recentKeys) if (v.exp <= nowMs) recentKeys.delete(k);

  return { ok: true, registrationId: row.registration_id, mode, redirectUrl, duplicate: false };
}

/**
 * Free registration, one row per email per cohort — also across separate serverless instances,
 * with Google Sheets as the only shared state (no extra database):
 *   1. already registered? → return the existing registration
 *   2. append our row
 *   3. read back all rows for this email: the FIRST one in sheet order wins.
 * Sheets appends are serialized, so every instance agrees on the same winner. A losing instance marks
 * its own fresh row "duplicate" (never deletes anything) and returns the winner's registration.
 * Returns the existing/winning row, or null when our row is the registration.
 */
async function saveFreeOnce(
  sheet: RegistrationSheet,
  tab: string,
  row: RegistrationRow,
  counts: (r: RegistrationRow) => boolean,
): Promise<RegistrationRow | null> {
  const before = await sheet.findAllByEmail(tab, row.email);
  const existing = before.find(counts);
  if (existing) return existing;

  await sheet.append(tab, row);

  const after = await sheet.findAllByEmail(tab, row.email);
  const winner = after.find(counts);
  if (!winner || winner.registration_id === row.registration_id) return null;
  try {
    await sheet.updatePayment(tab, row.registration_id, { payment_status: "duplicate", transaction_id: "", payment_verified_at: "" });
  } catch {
    logEvent("duplicate_mark_failed");
  }
  return winner;
}

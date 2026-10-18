import "server-only";
import { randomUUID } from "node:crypto";
import type { ResolvedConfig } from "@/config/resolve";
import { isRegistrationOpen } from "@/lib/schedule";
import { registrationInputSchema } from "@/lib/registration-input";
import type { RegistrationRow, RegistrationSheet } from "./sheets/types";
import type { PaymentProviderAdapter } from "./payments/types";
import { withLock } from "./lock";

export type RegisterResult =
  | { ok: true; registrationId: string; mode: "free" | "paid" | "manual"; redirectUrl: string; duplicate: boolean }
  | { ok: false; status: number; code: string; message: string; fieldErrors?: Record<string, string> };

const g = globalThis as unknown as { __cfReqKeys?: Map<string, { rid: string; exp: number; redirectUrl: string; mode: "free" | "paid" | "manual" }> };
const recentKeys = (g.__cfReqKeys ??= new Map());

/**
 * Registration flow (all checks server-side):
 *  - closed after registrationClosesAt (server clock) even for direct API calls
 *  - validates name/phone/email + required consents, honeypot
 *  - free: dedupe by email inside the cohort tab, append, then thank-you
 *  - paid: ALWAYS save the lead first (pending), then hand off to checkout
 * Nothing reports success unless the sheet write succeeded.
 */
export async function register(
  cfg: ResolvedConfig,
  raw: unknown,
  deps: { sheet: RegistrationSheet; adapter: PaymentProviderAdapter | null; now: Date; origin: string },
): Promise<RegisterResult> {
  if (!isRegistrationOpen(cfg, deps.now)) {
    return { ok: false, status: 403, code: "registration_closed", message: cfg.landing.registrationClosed.title };
  }

  const parsed = registrationInputSchema.safeParse(raw);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const i of parsed.error.issues) fieldErrors[String(i.path[0] ?? "form")] ??= i.message;
    if (fieldErrors.website) return { ok: false, status: 400, code: "rejected", message: "הבקשה נדחתה" };
    return { ok: false, status: 400, code: "invalid_input", message: "נא לתקן את השדות המסומנים", fieldErrors };
  }
  const input = parsed.data;

  for (const c of cfg.registration.consents) {
    if (c.required && input.consents[c.id] !== true) {
      return { ok: false, status: 400, code: "consent_required", message: "יש לאשר את התנאים הנדרשים", fieldErrors: { [`consent_${c.id}`]: "שדה חובה" } };
    }
  }

  const nowMs = deps.now.getTime();
  if (input.requestKey) {
    const hit = recentKeys.get(input.requestKey);
    if (hit && hit.exp > nowMs) return { ok: true, registrationId: hit.rid, mode: hit.mode, redirectUrl: hit.redirectUrl, duplicate: true };
  }

  const tab = cfg.challenge.sheetTabName;
  await withLock(`tab:${tab}`, () => deps.sheet.ensureTab(tab));

  const isPaid = cfg.registration.mode === "paid";
  const mode: "free" | "paid" | "manual" = !isPaid ? "free" : deps.adapter?.automatic ? "paid" : "manual";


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
    payment_status: !isPaid ? "free" : mode === "paid" ? "pending_payment" : "pending_manual_verification",
    payment_provider: isPaid ? deps.adapter!.id : "",
    transaction_id: "",
    payment_verified_at: "",
    consent_record: consentRecord ? `${consentRecord}@${deps.now.toISOString()}` : "",
  };

  if (isPaid) {
    // Each paid attempt is its own row (unique id) — nothing to dedupe.
    await deps.sheet.append(tab, row);
  } else {
    // Free: "is this email already registered?" + append must not interleave for the same email.
    const existing = await withLock(`reg:${tab}:${input.email}`, async () => {
      const found = await deps.sheet.findByEmail(tab, input.email);
      if (!found) await deps.sheet.append(tab, row);
      return found;
    });
    if (existing) return { ok: true, registrationId: existing.registration_id, mode, redirectUrl: "/thank-you", duplicate: true };
  }

  let redirectUrl = "/thank-you";
  if (isPaid) {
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

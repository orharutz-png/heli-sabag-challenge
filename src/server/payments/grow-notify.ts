import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { isPreRegistration, type ResolvedConfig } from "@/config/resolve";
import type { RegistrationRow, RegistrationSheet } from "../sheets/types";
import { logEvent } from "../http";
import { GROW_PUBLISHED_IPS } from "./grow-ips";

/**
 * v1.5 — Grow fixed payment link: server notifications ("קישור לעדכון מערכות מידע (שרת)").
 *
 * What Grow documents (developers.grow.business, checked 02.11.2026):
 *  - The notification is an HTTPS POST to the URL configured for the link (notifyUrl / fixed server address).
 *  - It is NOT signed. There is no secret or HMAC. Grow publishes the IP addresses it sends from.
 *  - Payment-link payloads look like {"err":"","status":"1","data":{ statusCode:"2", sum, transactionId, ... }};
 *    Light-API callbacks are form-encoded with the same field names at the top level.
 *  - Grow retries when it gets no response (10, 20, 30 minutes).
 *
 * Because the message is unsigned, this module NEVER marks a registration as paid and never grants access.
 * It (1) records every notification in an append-only log tab, (2) links a valid notification to exactly one
 * pending registration when the match is unambiguous AND the request came from an IP address Grow publishes,
 * by writing Grow's transaction id into that row
 * (status stays `pending_manual_verification`), and (3) leaves everything else for the business to resolve.
 * Full automation needs Grow API credentials to re-check each transaction with Grow (see docs/kit).
 */

export const GROW_LOG_HEADERS = [
  "received_at",
  "transaction_id",
  "verdict",
  "registration_id",
  "match_basis",
  "sum",
  "status_code",
  "status",
  "payment_link_process_id",
  "process_id",
  "asmachta",
  "payment_date",
  "payment_method",
  "full_name",
  "phone",
  "email",
  "description",
  "source_ip",
  "source_ip_published",
  /** v1.5: result of an optional server-to-server lookup at Grow (see grow-api.ts). Informational only. */
  "api_check",
  "note",
] as const;

export type GrowVerdict =
  /** Valid paid notification linked to one registration — the business confirms in Grow and sends access. */
  | "linked"
  /** Valid paid notification, but no pending registration with this phone/email. */
  | "unmatched"
  /** Valid paid notification, several different people could match. */
  | "ambiguous"
  /** The matching person already has a linked Grow payment — possible second charge; nothing is changed. */
  | "already_linked"
  /** Would link, but the request did not come from an IP address Grow publishes: candidate is noted in the log only. */
  | "linked_unverified_source"
  | "not_paid"
  | "amount_mismatch"
  | "other_payment_link"
  | "malformed";

export type GrowNotification = {
  transactionId: string;
  statusCode: string;
  status: string;
  wrapperStatus: string;
  err: string;
  sum: number | null;
  sumRaw: string;
  paymentLinkProcessId: string;
  /** Needed only for an optional lookup at Grow; never written to the sheet or logs. */
  paymentLinkProcessToken: string;
  processId: string;
  asmachta: string;
  paymentDate: string;
  paymentMethod: string;
  fullName: string;
  phone: string;
  email: string;
  description: string;
  /** Field names that arrived (values are not logged here). */
  keys: string[];
};

export const MAX_BODY = 64 * 1024;

/** Grow transaction ids are numeric; anything outside this shape is treated as malformed and never written to a registration. */
const TX_ID = /^[A-Za-z0-9_-]{1,64}$/;

/**
 * Text that came from the request, made safe for a spreadsheet cell (defence in depth on top of RAW writes):
 * control characters removed, length capped, and a leading = + - @ neutralized with an apostrophe so the value
 * can never become a formula — also after a CSV export opened in Excel. Phone-like values ("+972…") are kept.
 */
export function safeCell(v: string, max = 200): string {
  const t = v.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max);
  if (/^[=+\-@]/.test(t) && !/^[+-]?[\d\s().-]+$/.test(t)) return "'" + t;
  return t;
}

/**
 * The caller's real IP for a request that reached this app through Vercel.
 * On Vercel, `x-vercel-forwarded-for` / `x-real-ip` are set by Vercel itself and cannot be supplied by the caller
 * (Vercel docs: request headers). A client-sent `x-forwarded-for` is trusted ONLY in local development/tests.
 * Anything else → "unknown", which is never treated as a Grow address.
 */
export function growSourceIp(headers: Headers, e: Record<string, string | undefined> = process.env): string {
  const first = (v: string | null) => (v ?? "").split(",")[0]!.trim().replace(/^::ffff:/i, "");
  let ip = "";
  if (e.VERCEL === "1") ip = first(headers.get("x-vercel-forwarded-for")) || first(headers.get("x-real-ip"));
  else if (e.APP_ENV === "test" || e.APP_ENV === "development") ip = first(headers.get("x-forwarded-for"));
  return /^[0-9a-fA-F:.]{2,45}$/.test(ip) ? ip : "unknown";
}

/** Token check in constant time. Returns false when the token env is missing or not 32–128 letters/digits. */
export function growTokenMatches(configured: string | undefined, given: string): boolean {
  if (!configured || !/^[A-Za-z0-9]{32,128}$/.test(configured)) return false;
  const a = createHash("sha256").update(configured).digest();
  const b = createHash("sha256").update(given).digest();
  return timingSafeEqual(a, b);
}

/** Is the Grow notification endpoint live for this config? (paid + manual + growNotify.enabled + purchase open) */
export function growNotifyEnabled(cfg: ResolvedConfig): boolean {
  const paid = cfg.registration.paid;
  return !!paid && paid.provider === "manual" && !!paid.growNotify?.enabled && !isPreRegistration(cfg);
}

type Obj = Record<string, unknown>;

const FORBIDDEN_KEYS = new Set(["__proto__", "prototype", "constructor"]);
const MAX_FORM_FIELDS = 300;
const MAX_DEPTH = 5;

/**
 * "data[sum]" / "data[productData][0][name]" → nested object.
 * Null-prototype objects and a key blocklist: a crafted field name can never reach Object.prototype.
 */
function setDeep(target: Obj, key: string, value: string) {
  const parts = key.replace(/\]/g, "").split("[");
  if (parts.length > MAX_DEPTH || parts.some((p) => FORBIDDEN_KEYS.has(p))) return;
  let o: Obj = target;
  parts.forEach((p, i) => {
    if (i === parts.length - 1) {
      o[p] = value;
      return;
    }
    if (typeof o[p] !== "object" || o[p] === null) o[p] = Object.create(null) as Obj;
    o = o[p] as Obj;
  });
}

function parseBody(raw: string, contentType: string): Obj | null {
  const text = raw.trim();
  if (!text) return null;
  if (contentType.includes("json") || text.startsWith("{")) {
    try {
      const j = JSON.parse(text) as unknown;
      return j && typeof j === "object" && !Array.isArray(j) ? (j as Obj) : null;
    } catch {
      return null;
    }
  }
  const out = Object.create(null) as Obj;
  let n = 0;
  for (const [k, v] of new URLSearchParams(text)) {
    if (++n > MAX_FORM_FIELDS) return null;
    setDeep(out, k, v);
  }
  // Some senders put the whole payload as a JSON string in one form field.
  if (typeof out.data === "string") {
    try {
      const d = JSON.parse(out.data) as unknown;
      if (d && typeof d === "object") out.data = d;
    } catch {
      /* keep as string */
    }
  }
  return Object.keys(out).length ? out : null;
}

const str = (v: unknown) => (typeof v === "string" || typeof v === "number" ? String(v).trim() : "");

export function parseGrowNotification(raw: string, contentType = ""): GrowNotification | null {
  if (raw.length > MAX_BODY) return null;
  const top = parseBody(raw, contentType);
  if (!top) return null;
  const d = (top.data && typeof top.data === "object" && !Array.isArray(top.data) ? top.data : top) as Obj;
  const sumRaw = str(d.sum ?? d.paymentSum ?? d.amount);
  const sumNum = sumRaw && /^\d+(\.\d+)?$/.test(sumRaw.replace(/,/g, "")) ? Number(sumRaw.replace(/,/g, "")) : null;
  return {
    transactionId: str(d.transactionId ?? d.transactionCode),
    statusCode: str(d.statusCode),
    status: str(d.status),
    wrapperStatus: top.data && typeof top.data === "object" ? str(top.status) : "",
    err: top.data && typeof top.data === "object" ? str(top.err) : "",
    sum: sumNum,
    sumRaw,
    paymentLinkProcessId: str(d.paymentLinkProcessId),
    paymentLinkProcessToken: str(d.paymentLinkProcessToken),
    processId: str(d.processId),
    asmachta: str(d.asmachta),
    paymentDate: str(d.paymentDate),
    paymentMethod: str(d.transactionType ?? d.transactionTypeId),
    fullName: str(d.fullName),
    phone: str(d.payerPhone ?? d.phone),
    email: str(d.payerEmail ?? d.email).toLowerCase(),
    description: str(d.description ?? d.paymentDesc),
    keys: Object.keys(d).sort(),
  };
}

/** Israeli mobile/landline digits: "+972 50-111-2222" → "0501112222". Empty when not a plausible number. */
export function normalizeIlPhone(p: string): string {
  let d = p.replace(/\D/g, "");
  if (d.startsWith("972")) d = "0" + d.slice(3);
  return /^0\d{8,9}$/.test(d) ? d : "";
}

export type GrowMatch =
  | { kind: "linked"; row: RegistrationRow; basis: string; candidates: number }
  | { kind: "unmatched" | "ambiguous" | "already_linked"; basis: string; candidates: number };

/**
 * Find the ONE registration this payment belongs to. Never guesses:
 *  - candidates = pending manual registrations of this cohort with the same phone (and, when Grow sent an email
 *    that matches one of them, the same email); email alone only when no phone matches;
 *  - all candidates must be the same person (same phone + email). Several attempts by one person → newest attempt;
 *  - if the person already has a linked Grow payment, the new one is flagged (already_linked); names never decide.
 */
export function matchRegistration(rows: RegistrationRow[], n: GrowNotification, cohortId: string): GrowMatch {
  const phone = normalizeIlPhone(n.phone);
  const email = n.email.includes("@") ? n.email : "";
  // v1.6: approved / refunded rows of the same person count too — a new payment from them is a possible second charge.
  const pending = rows.filter(
    (r) => r.cohort_id === cohortId && r.challenge_type === "paid" && r.payment_provider === "manual" && ["pending_manual_verification", "paid", "refund_pending", "refunded"].includes(r.payment_status),
  );
  const byPhone = phone ? pending.filter((r) => normalizeIlPhone(r.phone) === phone) : [];
  let candidates: RegistrationRow[];
  let basis: string;
  if (byPhone.length) {
    const both = email ? byPhone.filter((r) => r.email.toLowerCase() === email) : [];
    [candidates, basis] = both.length ? [both, "phone+email"] : [byPhone, "phone"];
  } else if (email) {
    [candidates, basis] = [pending.filter((r) => r.email.toLowerCase() === email), "email"];
  } else {
    return { kind: "unmatched", basis: phone ? "phone" : "no_phone_or_email", candidates: 0 };
  }
  if (!candidates.length) return { kind: "unmatched", basis, candidates: 0 };
  const people = new Set(candidates.map((r) => `${normalizeIlPhone(r.phone)}|${r.email.toLowerCase()}`));
  if (people.size > 1) return { kind: "ambiguous", basis, candidates: candidates.length };
  // This person already has a linked Grow payment → a second payment is flagged, never silently attached.
  if (candidates.some((r) => r.transaction_id || r.payment_status !== "pending_manual_verification")) return { kind: "already_linked", basis, candidates: candidates.length };
  return { kind: "linked", row: candidates[candidates.length - 1]!, basis, candidates: candidates.length };
}

/**
 * `autoApprove` is set ONLY when the notification passed every check (see growNotify.autoApprove in the schema) and was just
 * linked to exactly one registration. It is never part of the HTTP response.
 */
export type GrowResult = { status: number; body: Record<string, unknown>; autoApprove?: { registrationId: string; transactionId: string } };

/**
 * Handle one notification. Caller has already checked the token and that the endpoint is enabled.
 * 200 = recorded (Grow stops retrying); 503 = storage failed (Grow retries; handling is idempotent).
 */
export async function handleGrowNotification(
  cfg: ResolvedConfig,
  sheet: RegistrationSheet,
  input: {
    raw: string;
    contentType: string;
    sourceIp: string;
    apiCheck?: (n: GrowNotification) => Promise<string>;
    /** v1.6: a test notification created by an owner in the admin desk OUTSIDE Production. Labeled everywhere. */
    simulatedBy?: string;
  },
  now: Date,
): Promise<GrowResult> {
  const paid = cfg.registration.paid!;
  const tab = cfg.challenge.sheetTabName;
  const logTab = `${tab} · Grow`;
  const n = parseGrowNotification(input.raw, input.contentType);
  const ipPublished = input.simulatedBy ? "simulation" : GROW_PUBLISHED_IPS.has(input.sourceIp) ? "yes" : "no";

  const base = (verdict: GrowVerdict, extra: Partial<Record<(typeof GROW_LOG_HEADERS)[number], string>> = {}) => {
    const rec: Record<string, string> = {
      received_at: now.toISOString(),
      transaction_id: n?.transactionId ?? "",
      verdict,
      registration_id: "",
      match_basis: "",
      sum: n?.sumRaw ?? "",
      status_code: n?.statusCode ?? "",
      status: n?.status ?? "",
      payment_link_process_id: n?.paymentLinkProcessId ?? "",
      process_id: n?.processId ?? "",
      asmachta: n?.asmachta ?? "",
      payment_date: n?.paymentDate ?? "",
      payment_method: n?.paymentMethod ?? "",
      full_name: n?.fullName ?? "",
      phone: n?.phone ?? "",
      email: n?.email ?? "",
      description: n?.description ?? "",
      source_ip: input.simulatedBy ? "simulation" : input.sourceIp,
      source_ip_published: ipPublished,
      api_check: "",
      note: "",
      ...extra,
    };
    return GROW_LOG_HEADERS.map((h) => safeCell(rec[h] ?? "", h === "note" ? 500 : 200));
  };

  try {
    await sheet.ensureLogTab(logTab, GROW_LOG_HEADERS);

    if (!n || !TX_ID.test(n.transactionId)) {
      // Record field names only, so an unexpected format can be diagnosed without storing card data.
      await sheet.appendLog(
        logTab,
        base("malformed", { transaction_id: "", note: n ? `${n.transactionId ? "invalid transactionId; " : ""}fields: ${n.keys.join(" ").slice(0, 400)}` : "unparseable body" }),
      );
      logEvent("grow_notify", { verdict: "malformed", ip_published: ipPublished });
      return { status: 200, body: { ok: true, result: "malformed" } };
    }

    // Idempotency: one log row per Grow transaction. Retries and repeats are no-ops.
    const log = await sheet.listLog(logTab);
    const txCol = GROW_LOG_HEADERS.indexOf("transaction_id");
    if (log.some((r) => r[txCol] === n.transactionId)) {
      logEvent("grow_notify", { verdict: "duplicate", ip_published: ipPublished });
      return { status: 200, body: { ok: true, result: "duplicate" } };
    }

    let verdict: GrowVerdict;
    let extra: Partial<Record<(typeof GROW_LOG_HEADERS)[number], string>> = {};
    const isPaid = (n.statusCode ? n.statusCode === "2" : n.status === "שולם") && !n.err && (n.wrapperStatus === "" || n.wrapperStatus === "1");
    const expectedLink = paid.growNotify?.paymentLinkProcessId ?? null;

    if (!isPaid) verdict = "not_paid";
    else if (n.sum === null || Math.round(n.sum * 100) !== Math.round(paid.price * 100) || paid.currency !== "ILS") verdict = "amount_mismatch";
    else if (expectedLink && n.paymentLinkProcessId !== expectedLink) verdict = "other_payment_link";
    else {
      const m = matchRegistration(await sheet.listAll(tab), n, cfg.challenge.cohortId);
      verdict = m.kind;
      extra = { match_basis: m.basis, note: m.candidates > 1 ? `candidates: ${m.candidates}` : "" };
      if (m.kind === "linked" && ipPublished === "no") {
        // Unsigned AND not from a Grow address: name the candidate in the log, leave the registration untouched.
        verdict = "linked_unverified_source";
        extra.registration_id = m.row.registration_id;
      } else if (m.kind === "linked") {
        // Writes ONLY the transaction_id cell, and only if the row is still pending and unlinked at write time.
        // Status and verification time are never touched: the notification is not proof of payment.
        const ok = await sheet.linkTransaction(tab, m.row.registration_id, `grow:${n.transactionId}`);
        extra.registration_id = m.row.registration_id;
        if (!ok) {
          verdict = "already_linked";
          extra.note = "row changed before linking (no longer pending or already linked) — left untouched";
        }
      }
    }
    if (input.apiCheck && verdict !== "not_paid" && verdict !== "amount_mismatch" && verdict !== "other_payment_link") {
      // Informational lookup at Grow (when API credentials exist). Never changes the verdict or any registration.
      extra.api_check = await input.apiCheck(n).catch(() => "error: lookup failed");
    }
    if (input.simulatedBy) extra.note = [`SIMULATION by ${input.simulatedBy} — not a real Grow payment`, extra.note].filter(Boolean).join("; ");
    if (!expectedLink) extra.note = [extra.note, "paymentLinkProcessId not pinned in config"].filter(Boolean).join("; ");

    await sheet.appendLog(logTab, base(verdict, extra));
    logEvent("grow_notify", { verdict, ip_published: ipPublished });
    const eligible =
      verdict === "linked" && !!paid.growNotify?.autoApprove && !!expectedLink && n.paymentLinkProcessId === expectedLink && (ipPublished === "yes" || (ipPublished === "simulation" && !!input.simulatedBy)) && !!extra.registration_id;
    return { status: 200, body: { ok: true, result: verdict }, ...(eligible ? { autoApprove: { registrationId: extra.registration_id!, transactionId: n.transactionId } } : {}) };
  } catch {
    logEvent("grow_notify_store_failed", {});
    return { status: 503, body: { ok: false, code: "temporarily_unavailable" } };
  }
}

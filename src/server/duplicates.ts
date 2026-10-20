import type { RegistrationRow } from "./sheets/types";

/**
 * v1.1.2 — server-side duplicate detection for one cohort tab (read-only, pure).
 * Registration responses are uniform on purpose (no "already registered/paid" signal), so repeats are
 * found here instead, for the business to handle:
 *   double_paid         – the same email has 2+ PAID rows → refund review
 *   attempt_after_paid  – a payment attempt was opened after the email already paid → make sure it
 *                         is not paid (manual: don't approve it; automatic: refund if it gets paid)
 *   repeat_attempts     – several unpaid attempts for one email (informational)
 * Output contains registration ids and a masked email only.
 */
export type DuplicateKind = "double_paid" | "attempt_after_paid" | "repeat_attempts";
export type DuplicateFinding = { kind: DuplicateKind; maskedEmail: string; paidIds: string[]; otherIds: string[] };

export function maskEmail(email: string): string {
  const [user = "", domain = ""] = email.toLowerCase().split("@");
  return `${user.slice(0, 1)}***@${domain}`;
}

export function findDuplicates(rows: RegistrationRow[]): DuplicateFinding[] {
  const byEmail = new Map<string, RegistrationRow[]>();
  for (const r of rows) {
    if (r.challenge_type !== "paid" || !r.email) continue;
    const k = r.email.toLowerCase();
    byEmail.set(k, [...(byEmail.get(k) ?? []), r]);
  }
  const out: DuplicateFinding[] = [];
  for (const [email, list] of byEmail) {
    if (list.length < 2) continue;
    const paid = list.filter((r) => r.payment_status === "paid");
    const firstPaidIdx = list.findIndex((r) => r.payment_status === "paid");
    const after = firstPaidIdx >= 0 ? list.slice(firstPaidIdx + 1).filter((r) => r.payment_status !== "paid") : [];
    const base = { maskedEmail: maskEmail(email), paidIds: paid.map((r) => r.registration_id) };
    if (paid.length >= 2) out.push({ kind: "double_paid", ...base, otherIds: [] });
    if (after.length > 0) out.push({ kind: "attempt_after_paid", ...base, otherIds: after.map((r) => r.registration_id) });
    if (paid.length === 0) out.push({ kind: "repeat_attempts", ...base, otherIds: list.map((r) => r.registration_id) });
  }
  return out;
}

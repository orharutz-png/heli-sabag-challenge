import "server-only";
import type { ResolvedConfig } from "@/config/resolve";
import type { RegistrationSheet } from "../sheets/types";
import type { VerifiedPaymentEvent } from "./types";

export type ApplyResult =
  | { status: "applied"; paymentStatus: "paid" | "failed" }
  | { status: "duplicate" }
  | { status: "ignored"; reason: string }
  | { status: "rejected"; reason: "unknown_registration" | "not_paid_registration" | "provider_mismatch" | "amount_mismatch" | "transaction_conflict" };

/**
 * Apply a VERIFIED provider event to the registration row. Idempotent:
 * the row itself (Google Sheets) is the state, so a repeated webhook is a no-op.
 */
export async function applyPaymentEvent(
  cfg: ResolvedConfig,
  sheet: RegistrationSheet,
  providerId: string,
  ev: VerifiedPaymentEvent,
  now: Date,
): Promise<ApplyResult> {
  const tab = cfg.challenge.sheetTabName;
  const row = await sheet.findById(tab, ev.registrationId);
  if (!row || row.cohort_id !== cfg.challenge.cohortId) return { status: "rejected", reason: "unknown_registration" };
  if (row.challenge_type !== "paid") return { status: "rejected", reason: "not_paid_registration" };
  if (row.payment_provider !== providerId) return { status: "rejected", reason: "provider_mismatch" };

  const expected = cfg.registration.paid!;
  const amountOk = Math.round(ev.amount * 100) === Math.round(expected.price * 100) && ev.currency.toUpperCase() === expected.currency;

  if (row.payment_status === "paid") {
    return row.transaction_id === ev.transactionId ? { status: "duplicate" } : { status: "rejected", reason: "transaction_conflict" };
  }

  if (ev.outcome === "failed") {
    if (row.payment_status === "failed") return { status: "duplicate" };
    await sheet.updatePayment(tab, row.registration_id, { payment_status: "failed", transaction_id: ev.transactionId, payment_verified_at: "" });
    return { status: "applied", paymentStatus: "failed" };
  }

  if (!amountOk) return { status: "rejected", reason: "amount_mismatch" };

  await sheet.updatePayment(tab, row.registration_id, {
    payment_status: "paid",
    transaction_id: ev.transactionId,
    payment_verified_at: now.toISOString(),
  });
  return { status: "applied", paymentStatus: "paid" };
}

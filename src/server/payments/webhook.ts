import "server-only";
import type { ResolvedConfig } from "@/config/resolve";
import type { RegistrationSheet } from "../sheets/types";
import { logEvent } from "../http";
import { applyPaymentEvent } from "./apply";
import { WebhookVerificationError, type PaymentProviderAdapter } from "./types";

export async function handleWebhook(
  cfg: ResolvedConfig,
  sheet: RegistrationSheet,
  adapter: PaymentProviderAdapter,
  rawBody: string,
  headers: Headers,
  now: Date,
): Promise<{ status: number; body: Record<string, unknown> }> {
  let ev;
  try {
    ev = adapter.verifyWebhook!(rawBody, headers, now);
  } catch (e) {
    const reason = e instanceof WebhookVerificationError ? e.message : "verification error";
    logEvent("webhook_rejected", { provider: adapter.id, reason });
    return { status: 401, body: { ok: false, code: "verification_failed" } };
  }
  try {
    const result = await applyPaymentEvent(cfg, sheet, adapter.id, ev, now);
    logEvent("webhook_processed", { provider: adapter.id, result: result.status, reason: "reason" in result ? result.reason : undefined });
    if (result.status === "rejected") return { status: 422, body: { ok: false, code: result.reason } };
    return { status: 200, body: { ok: true, result: result.status } };
  } catch {
    logEvent("webhook_store_failed", { provider: adapter.id });
    // 5xx so the provider retries later; idempotent apply makes retries safe.
    return { status: 503, body: { ok: false, code: "temporarily_unavailable" } };
  }
}

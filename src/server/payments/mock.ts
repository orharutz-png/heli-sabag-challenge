import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { WebhookVerificationError, type PaymentProviderAdapter, type VerifiedPaymentEvent } from "./types";

const MAX_SKEW_SEC = 300;

/** Sign exactly like a provider would: HMAC-SHA256 over "<timestamp>.<rawBody>". */
export function signMockWebhook(rawBody: string, secret: string, timestampSec: number): string {
  const v1 = createHmac("sha256", secret).update(`${timestampSec}.${rawBody}`).digest("hex");
  return `t=${timestampSec},v1=${v1}`;
}

/**
 * Local test provider (development/tests only). Imitates a real provider:
 * hosted checkout page + signed server-to-server webhook with replay protection.
 */
export function mockProvider(secret: string | undefined): PaymentProviderAdapter {
  return {
    id: "mock",
    automatic: true,
    productionAllowed: false,
    async createCheckout(input) {
      return { redirectUrl: `/mock-checkout?rid=${encodeURIComponent(input.registrationId)}` };
    },
    verifyWebhook(rawBody, headers, now): VerifiedPaymentEvent {
      if (!secret) throw new WebhookVerificationError("MOCK_PAYMENT_WEBHOOK_SECRET not set");
      const header = headers.get("x-mock-signature") ?? "";
      const m = /^t=(\d+),v1=([a-f0-9]{64})$/.exec(header);
      if (!m) throw new WebhookVerificationError("missing or malformed signature");
      const ts = Number(m[1]);
      if (Math.abs(now.getTime() / 1000 - ts) > MAX_SKEW_SEC) throw new WebhookVerificationError("stale timestamp (possible replay)");
      const expected = createHmac("sha256", secret).update(`${ts}.${rawBody}`).digest();
      const given = Buffer.from(m[2]!, "hex");
      if (given.length !== expected.length || !timingSafeEqual(given, expected)) throw new WebhookVerificationError("bad signature");
      let body: Record<string, unknown>;
      try {
        body = JSON.parse(rawBody) as Record<string, unknown>;
      } catch {
        throw new WebhookVerificationError("invalid JSON");
      }
      const { eventId, type, registrationId, amount, currency, transactionId } = body;
      if (
        typeof eventId !== "string" || typeof registrationId !== "string" || typeof amount !== "number" ||
        typeof currency !== "string" || typeof transactionId !== "string" ||
        (type !== "payment.succeeded" && type !== "payment.failed")
      ) {
        throw new WebhookVerificationError("unexpected payload");
      }
      return { eventId, outcome: type === "payment.succeeded" ? "succeeded" : "failed", registrationId, amount, currency, transactionId };
    },
  };
}

import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { getConfig } from "@/server/config";
import { getSheet } from "@/server/sheets";
import { env } from "@/server/env";
import { getWebhookAdapter } from "@/server/payments";
import { signMockWebhook } from "@/server/payments/mock";
import { handleWebhook } from "@/server/payments/webhook";
import { nowFromRequest } from "@/server/clock";
import { isSameOrigin, jsonError } from "@/server/http";

export const dynamic = "force-dynamic";

/**
 * DEVELOPMENT/TEST ONLY: plays the role of the payment provider for the mock checkout page.
 * It builds a signed webhook exactly like a provider would and feeds it to the real webhook handler.
 */
export async function POST(req: Request) {
  if (env().APP_ENV === "production") return jsonError(404, "not_found", "Not found");
  if (!isSameOrigin(req)) return jsonError(403, "bad_origin", "Rejected");
  const cfg = getConfig();
  const adapter = getWebhookAdapter(cfg, "mock");
  const secret = env().MOCK_PAYMENT_WEBHOOK_SECRET;
  if (!adapter || !secret) return jsonError(404, "mock_disabled", "Mock provider not active");
  const form = await req.formData();
  const rid = String(form.get("rid") ?? "");
  const outcome = form.get("outcome") === "fail" ? "payment.failed" : "payment.succeeded";
  const now = nowFromRequest(req);
  const raw = JSON.stringify({
    eventId: randomUUID(),
    type: outcome,
    registrationId: rid,
    amount: cfg.registration.paid!.price,
    currency: cfg.registration.paid!.currency,
    transactionId: `mock_${rid.slice(0, 8)}`,
  });
  const headers = new Headers({ "x-mock-signature": signMockWebhook(raw, secret, Math.floor(now.getTime() / 1000)) });
  await handleWebhook(cfg, getSheet(), adapter, raw, headers, now);
  // Like a real provider: send the buyer back WITHOUT any proof in the URL.
  return NextResponse.redirect(new URL("/thank-you", req.url), 303);
}

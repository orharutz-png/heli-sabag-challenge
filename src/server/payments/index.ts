import "server-only";
import { isPreRegistration, type ResolvedConfig } from "@/config/resolve";
import { env, SetupBlockedError } from "../env";
import { mockProvider } from "./mock";
import { manualProvider } from "./manual";
import type { PaymentProviderAdapter } from "./types";

/**
 * Provider registry. Only providers listed here exist.
 * To add a real provider (e.g. Cardcom/Grow/PayPlus/Tranzila/Stripe), implement
 * PaymentProviderAdapter from its official docs, test with its sandbox keys, then register it.
 */
export function getPaymentAdapter(cfg: ResolvedConfig): PaymentProviderAdapter {
  const paid = cfg.registration.paid;
  if (!paid) throw new SetupBlockedError("payments", "Challenge is free — no payment adapter");
  // v1.4: no checkout, mock or webhook can run while the form only collects pre-registrations.
  if (isPreRegistration(cfg)) throw new SetupBlockedError("payments", "Pre-registration only — payments are closed");
  let adapter: PaymentProviderAdapter;
  switch (paid.provider) {
    case "mock":
      adapter = mockProvider(env().MOCK_PAYMENT_WEBHOOK_SECRET);
      break;
    case "manual":
      adapter = manualProvider(paid.manualCheckoutUrl!);
      break;
    default:
      throw new SetupBlockedError("payments", `Payment provider "${paid.provider}" is not implemented — use "manual" or add a verified adapter`);
  }
  if (env().APP_ENV === "production" && !adapter.productionAllowed) {
    throw new SetupBlockedError("payments", `Payment provider "${adapter.id}" is not allowed in production`);
  }
  return adapter;
}

export function getWebhookAdapter(cfg: ResolvedConfig, providerId: string): PaymentProviderAdapter | null {
  try {
    const a = getPaymentAdapter(cfg);
    return a.id === providerId && a.automatic && a.verifyWebhook ? a : null;
  } catch {
    return null;
  }
}

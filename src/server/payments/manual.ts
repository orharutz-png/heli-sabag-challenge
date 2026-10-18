import type { PaymentProviderAdapter } from "./types";

/**
 * Manual fallback: send the buyer to the client's own payment page.
 * No automatic verification — access is never granted by this site.
 * The business verifies with its provider and shares access itself.
 */
export function manualProvider(checkoutUrl: string): PaymentProviderAdapter {
  return {
    id: "manual",
    automatic: false,
    productionAllowed: true,
    async createCheckout() {
      return { redirectUrl: checkoutUrl };
    },
  };
}

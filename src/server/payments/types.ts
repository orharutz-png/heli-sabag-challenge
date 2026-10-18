export type CheckoutInput = {
  registrationId: string;
  amount: number;
  currency: string;
  productName: string;
  /** Absolute URL of /thank-you on this site. */
  returnUrl: string;
};

/** A payment event whose authenticity has been verified server-side (signature + freshness). */
export type VerifiedPaymentEvent = {
  eventId: string;
  outcome: "succeeded" | "failed";
  registrationId: string;
  amount: number;
  currency: string;
  transactionId: string;
};

export class WebhookVerificationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "WebhookVerificationError";
  }
}

/**
 * Extension point for real providers. Implement ONLY against the provider's real
 * documentation and test keys, then add it to the registry in ./index.ts.
 */
export interface PaymentProviderAdapter {
  id: string;
  /** true only when the provider confirms payments server-to-server (signed webhook / API). */
  automatic: boolean;
  /** Allowed in production? (false for the mock) */
  productionAllowed: boolean;
  createCheckout(input: CheckoutInput): Promise<{ redirectUrl: string }>;
  /** Required when automatic: authenticate the raw webhook and return a normalized event. */
  verifyWebhook?(rawBody: string, headers: Headers, now: Date): VerifiedPaymentEvent;
}

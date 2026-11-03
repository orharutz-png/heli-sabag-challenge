import { defineClientConfig } from "../../src/config/schema";
import paid from "./demo-paid.config";

/** DEMO DATA ONLY — paid challenge with a provider that has no verified webhook (manual approval). */
export default defineClientConfig({
  ...paid,
  meta: { ...paid.meta, clientId: "demo-manual", isDemo: true },
  challenge: { ...paid.challenge, cohortId: "2026-10-demo-manual" },
  registration: {
    ...paid.registration,
    paid: {
      ...paid.registration.paid!,
      provider: "manual",
      manualCheckoutUrl: "https://example.com/demo-payment-page",
      // v1.5: Grow server notifications are recorded/linked only (endpoint 404 without GROW_NOTIFY_TOKEN).
      growNotify: { enabled: true, paymentLinkProcessId: "12128" },
      // v1.6: purchase desk (/admin; endpoint 404 without ADMIN_ACCOUNTS).
      purchaseDesk: { enabled: true, welcomeMessage: null },
    },
  },
  // v1.6: business email on every new registration (nothing is sent without RESEND_API_KEY + NOTIFY_FROM).
  notifications: {
    registrationEmail: { enabled: true, to: ["office@example.com"], subject: null },
    paymentApprovedEmail: { enabled: false, to: ["office@example.com"], subject: null },
  },
});

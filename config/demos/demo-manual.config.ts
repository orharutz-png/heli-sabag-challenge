import { defineClientConfig } from "../../src/config/schema";
import paid from "./demo-paid.config";

/** DEMO DATA ONLY — paid challenge with a provider that has no verified webhook (manual approval). */
export default defineClientConfig({
  ...paid,
  meta: { ...paid.meta, clientId: "demo-manual", isDemo: true },
  challenge: { ...paid.challenge, cohortId: "2026-10-demo-manual" },
  registration: {
    ...paid.registration,
    paid: { ...paid.registration.paid!, provider: "manual", manualCheckoutUrl: "https://example.com/demo-payment-page" },
  },
});

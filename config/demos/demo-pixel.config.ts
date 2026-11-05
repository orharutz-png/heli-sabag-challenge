import { defineClientConfig } from "../../src/config/schema";
import demoPaid from "./demo-paid.config";

/**
 * DEMO DATA ONLY — v1.5.1: the paid demo with a (fake) Meta Pixel id and InitiateCheckout on, to test measurement:
 * consent first, PageView, InitiateCheckout before the payment page, Purchase only after server verification,
 * each event once per browser, no tags on /mock-checkout, no personal data in what is sent.
 */
export default defineClientConfig({
  ...demoPaid,
  meta: { ...demoPaid.meta, clientId: "demo-pixel", isDemo: true },
  challenge: { ...demoPaid.challenge, cohortId: "2026-11-pixel", sheetTabName: "פיקסל" },
  analytics: { ...demoPaid.analytics, metaPixelId: "100000000000001", consentRequired: true, initiateCheckout: true },
});

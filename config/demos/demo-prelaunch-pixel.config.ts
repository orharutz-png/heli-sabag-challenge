import { defineClientConfig } from "../../src/config/schema";
import demoPrelaunch from "./demo-prelaunch.config";

/**
 * DEMO DATA ONLY — v1.5.1: pre-registration with a (fake) Meta Pixel id and initiateCheckout switched ON, to prove
 * that a pre-registration sends Lead (once) and never InitiateCheckout, even with the switch on.
 */
export default defineClientConfig({
  ...demoPrelaunch,
  meta: { ...demoPrelaunch.meta, clientId: "demo-prelaunch-pixel", isDemo: true },
  challenge: { ...demoPrelaunch.challenge, cohortId: "2026-11-prelaunch-pixel", sheetTabName: "הרשמה מוקדמת פיקסל" },
  analytics: { ...demoPrelaunch.analytics, metaPixelId: "100000000000002", consentRequired: true, initiateCheckout: true },
});

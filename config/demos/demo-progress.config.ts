import { defineClientConfig } from "../../src/config/schema";
import demoFree from "./demo-free.config";

/**
 * DEMO DATA ONLY — v1.2 portal features: day accordion + "done" button + progress meter.
 * Same days and schedule as demo-free (days 1–2 open by 2026-10-18, day 3+ locked), different client/cohort
 * so its browser storage keys never mix with another profile.
 */
export default defineClientConfig({
  ...demoFree,
  meta: { configVersion: 1, clientId: "demo-progress", isDemo: true, siteUrl: null },
  challenge: { ...demoFree.challenge, name: "אתגר דמו: התקדמות ואקורדיון", cohortId: "2026-10-progress", sheetTabName: "מחזור התקדמות" },
  portal: {
    ...demoFree.portal,
    accordion: { enabled: true, openByDefault: "latest-open" },
    progress: { completion: true, meter: true },
  },
});

import { defineClientConfig } from "../../src/config/schema";
import demoFree from "./demo-free.config";

/**
 * DEMO DATA ONLY — v1.6: a FREE challenge in pre-registration mode with the WhatsApp group button switched ON
 * (registration.preRegistration.showWhatsapp). The lead is saved as pre_registered; the thank-you page shows the
 * group button and nothing else: no portal, no password, no checkout. The landing never shows the invite.
 */
export default defineClientConfig({
  ...demoFree,
  meta: { ...demoFree.meta, clientId: "demo-prelaunch-wa", isDemo: true },
  challenge: { ...demoFree.challenge, name: "אתגר דמו: הרשמה מוקדמת עם קבוצה", cohortId: "2026-11-prelaunch-wa", sheetTabName: "הרשמה מוקדמת וואטסאפ" },
  registration: {
    ...demoFree.registration,
    preRegistration: {
      enabled: true,
      thankYouTitle: "את בפנים!",
      thankYouText: "ההרשמה המוקדמת נשמרה. מועד הפתיחה יפורסם בקבוצה.",
      showWhatsapp: true,
    },
  },
  whatsapp: { groupUrl: "https://chat.whatsapp.com/DemoPreWaGroup777?s=cl&p=i" },
});

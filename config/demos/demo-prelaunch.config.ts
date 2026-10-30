import { defineClientConfig } from "../../src/config/schema";
import demoPaid from "./demo-paid.config";

/**
 * DEMO DATA ONLY — v1.4: a PAID challenge in pre-registration (waitlist) mode, before payment opens.
 * The landing shows the price; the form saves a lead with status pre_registered and nothing else:
 * no checkout, no mock payment, no portal (even though portalEnabled is left at its default), and the
 * WhatsApp link below is configured on purpose to prove it never reaches a pre-registered visitor.
 */
export default defineClientConfig({
  ...demoPaid,
  meta: { ...demoPaid.meta, clientId: "demo-prelaunch", isDemo: true },
  challenge: { ...demoPaid.challenge, name: "אתגר דמו: הרשמה מוקדמת", cohortId: "2026-10-prelaunch", sheetTabName: "הרשמה מוקדמת" },
  landing: { ...demoPaid.landing, form: { ...demoPaid.landing.form, submitLabel: "עדכנו אותי כשההרשמה נפתחת" } },
  registration: {
    ...demoPaid.registration,
    preRegistration: {
      enabled: true,
      thankYouTitle: "הפרטים נשמרו",
      thankYouText: "ההרשמה לאתגר עוד לא נפתחה. נעדכן אותך כשהיא נפתחת — לא בוצע שום חיוב.",
    },
  },
  whatsapp: { groupUrl: "https://chat.whatsapp.com/DemoPaidOnly999?s=cl&p=i" },
});

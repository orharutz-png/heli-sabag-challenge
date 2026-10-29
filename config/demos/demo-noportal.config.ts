import { defineClientConfig } from "../../src/config/schema";
import demoFree from "./demo-free.config";

/**
 * DEMO DATA ONLY — v1.3: a free challenge WITHOUT a participant portal (live sessions + WhatsApp group).
 * portalEnabled: false → /portal and /api/portal/* answer 404, the thank-you page shows only the WhatsApp
 * step, no password is read. The invite link keeps WhatsApp's share parameters (allowed since v1.3).
 */
const { portalLabel: _portalLabel, passwordLabel: _passwordLabel, ...thankYou } = demoFree.thankYou;
void _portalLabel;
void _passwordLabel;

export default defineClientConfig({
  ...demoFree,
  meta: { configVersion: 1, clientId: "demo-noportal", isDemo: true, siteUrl: null },
  challenge: { ...demoFree.challenge, name: "אתגר דמו: בלי פורטל", cohortId: "2026-10-noportal", sheetTabName: "מחזור בלי פורטל" },
  portalEnabled: false,
  thankYou: {
    ...thankYou,
    title: "ההרשמה הושלמה!",
    text: "עכשיו נשאר רק להצטרף לקבוצת הוואטסאפ של האתגר.",
    whatsappText: "בקבוצה יישלחו העדכונים, התזכורות והקישורים למפגשים החיים.",
    nextStep: { title: "חשוב לדעת", text: "המפגשים מתקיימים בשידור חי. הקישורים נשלחים בקבוצה." },
  },
  whatsapp: { groupUrl: "https://chat.whatsapp.com/DemoNoPortal123?s=cl&p=i&mlu=4&ilr=4&iam=2" },
});

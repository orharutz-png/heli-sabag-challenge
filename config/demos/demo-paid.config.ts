import { defineClientConfig } from "../../src/config/schema";
import free from "./demo-free.config";

/** DEMO DATA ONLY — paid challenge using the local mock payment provider (non-production only). */
export default defineClientConfig({
  ...free,
  meta: { ...free.meta, clientId: "demo-paid", isDemo: true },
  challenge: { ...free.challenge, name: "אתגר דמו בתשלום: 5 ימים של בוקר מסודר", cohortId: "2026-10-demo-paid" },
  branding: { ...free.branding, colors: { ...free.branding.colors, primary: "#3b3a8f", secondary: "#f08a5d" } },
  landing: {
    ...free.landing,
    hero: { ...free.landing.hero, eyebrow: "אתגר בתשלום · 5 ימים · נתוני דמו", ctaLabel: "להרשמה ותשלום" },
    faq: {
      title: "שאלות נפוצות",
      items: [
        { q: "כמה זה עולה?", a: "197 ₪ (מחיר דמו)." },
        { q: "מתי מקבלים גישה?", a: "מיד אחרי שספק התשלום מאשר את העסקה לשרת." },
      ],
    },
    form: { ...free.landing.form, submitLabel: "המשך לתשלום" },
  },
  registration: {
    ...free.registration,
    mode: "paid",
    paid: { price: 197, currency: "ILS", productName: "אתגר דמו בתשלום", provider: "mock", manualCheckoutUrl: null },
  },
});

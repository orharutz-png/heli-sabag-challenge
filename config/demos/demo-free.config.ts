import { defineClientConfig } from "../../src/config/schema";

/**
 * DEMO DATA ONLY — free challenge.
 * Fictional business. No real results, testimonials or promises.
 * Used for local preview and automated tests. isDemo: true blocks production.
 */
export default defineClientConfig({
  meta: { configVersion: 1, clientId: "demo-free", isDemo: true, siteUrl: null },
  business: { name: "סטודיו דמו", field: "הרגלים ופרודוקטיביות (נתוני דמו)" },
  challenge: {
    name: "אתגר דמו: 5 ימים של בוקר מסודר",
    cohortId: "2026-10-demo",
    cohortLabel: "מחזור אוקטובר 2026 (דמו)",
    sheetTabName: "מחזור 2026-10",
    timezone: "Asia/Jerusalem",
  },
  branding: {
    logo: { src: "/demo/logo.svg", alt: "סטודיו דמו" },
    heroImage: null,
    colors: {
      primary: "#1f5f4a",
      primaryText: "#ffffff",
      secondary: "#e9b44c",
      background: "#f8f6f1",
      surface: "#ffffff",
      text: "#1e2421",
      muted: "#5d6661",
    },
    fontFamily: "Heebo",
    googleFontsHref: "https://fonts.googleapis.com/css2?family=Heebo:wght@400;500;700;800&display=swap",
  },
  copyStatus: "draft_pending_approval",
  landing: {
    hero: {
      eyebrow: "אתגר חינמי · 5 ימים · נתוני דמו",
      title: "5 ימים לבוקר מסודר יותר",
      subtitle: "בכל יום נפתח שיעור קצר ומשימה אחת ליישום. זהו אתר דמו לבדיקת התבנית.",
      ctaLabel: "אני רוצה להצטרף",
    },
    about: {
      title: "על האתגר",
      paragraphs: [
        "אתגר של חמישה ימים. כל יום נפתח לכל המשתתפים באותה שעה, ובו סרטון קצר ומשימה מעשית.",
        "התוכן כאן הוא תוכן דמו בלבד, שנועד להדגים את מבנה הדף.",
      ],
    },
    whoFor: {
      title: "למי זה מתאים",
      items: ["למי שרוצה להתחיל את היום עם סדר", "למי שמעדיף צעדים קטנים ומעשיים", "למי שיכול להקדיש כ-15 דקות ביום"],
    },
    whatYouGet: {
      title: "מה מקבלים",
      items: ["5 שיעורי וידאו קצרים", "משימה יומית ליישום", "קבוצת WhatsApp של המחזור", "דף עבודה להורדה"],
    },
    schedule: { title: "לוח הזמנים", show: true },
    host: {
      title: "מי מנחה",
      name: "דמו דמואי",
      paragraphs: ["כאן יופיע תיאור קצר של בעל/ת העסק, לפי חומרים שהלקוח סיפק."],
    },
    faq: {
      title: "שאלות נפוצות",
      items: [
        { q: "כמה זה עולה?", a: "האתגר בחינם." },
        { q: "מתי נפתח כל יום?", a: "כל יום נפתח בתאריך ובשעה שמופיעים בלוח הזמנים, לפי שעון ישראל." },
        { q: "איך נכנסים לפורטל?", a: "אחרי ההרשמה מוצגים קישור לפורטל, סיסמה וקישור לקבוצת ה-WhatsApp." },
      ],
    },
    form: {
      title: "הרשמה לאתגר",
      note: "שם, טלפון ואימייל בלבד. הפרטים נשמרים אצל בעל העסק.",
      submitLabel: "הרשמה לאתגר",
    },
    registrationClosed: {
      title: "ההרשמה למחזור הזה נסגרה",
      text: "תודה על ההתעניינות. ההרשמה למחזור הנוכחי הסתיימה.",
    },
  },
  registration: {
    mode: "free",
    paid: null,
    consents: [
      {
        id: "terms",
        label: "קראתי ואני מסכים/ה לתנאי השימוש ולמדיניות הפרטיות",
        required: true,
        link: { label: "מדיניות פרטיות", href: "/privacy" },
      },
      { id: "marketing", label: "אשמח לקבל עדכונים שיווקיים מבעל העסק", required: false },
    ],
  },
  schedule: {
    registrationClosesAt: "2026-10-20T23:59",
    portalClosesAt: "2026-11-30T23:59",
  },
  days: [
    {
      id: "day-1",
      title: "יום 1 · נקודת פתיחה",
      shortDescription: "מגדירים מה נחשב בוקר טוב בשבילך.",
      opensAt: "2026-10-14T20:00",
      content: {
        intro: ["ברוכים הבאים ליום הראשון. צפו בסרטון ובצעו את המשימה."],
        videos: [{ title: "שיעור 1 (סרטון דמו)", url: "https://www.youtube.com/watch?v=M7lc1UVf-VE" }],
        tasks: ["כתבו שלושה דברים שהייתם רוצים שיקרו בכל בוקר."],
        files: [{ id: "workbook", label: "דף עבודה (דמו)", source: { type: "private", path: "demo/workbook.txt" } }],
        buttons: [{ label: "לקבוצת ה-WhatsApp", href: "https://chat.whatsapp.com/DemoInviteCode123" }],
      },
    },
    {
      id: "day-2",
      title: "יום 2 · הערב שלפני",
      shortDescription: "איך הערב משפיע על הבוקר.",
      opensAt: "2026-10-16T20:00",
      content: {
        intro: ["היום מתמקדים בהכנה של הערב הקודם."],
        videos: [{ title: "שיעור 2 (סרטון דמו)", url: "https://vimeo.com/76979871" }],
        tasks: ["בחרו פעולה אחת שתעשו הערב לקראת מחר."],
        files: [],
        buttons: [],
      },
    },
    {
      id: "day-3",
      title: "יום 3 · עשר הדקות הראשונות",
      shortDescription: "בונים רצף פתיחה קצר.",
      opensAt: "2026-10-19T20:00",
      content: {
        intro: ["תוכן נעול של יום 3 — לא אמור להגיע לדפדפן לפני מועד הפתיחה."],
        videos: [{ title: "שיעור 3 (סרטון דמו)", url: "https://youtu.be/M7lc1UVf-VE" }],
        tasks: ["SECRET-DAY3-TASK: נסו את הרצף שלוש פעמים."],
        files: [{ id: "checklist", label: "צ'קליסט (דמו)", source: { type: "external", url: "https://example.com/secret-day-3-checklist" } }],
        buttons: [],
      },
    },
    {
      id: "day-4",
      title: "יום 4 · כשמשהו משתבש",
      shortDescription: "תוכנית גיבוי לבקרים עמוסים.",
      opensAt: "2026-10-21T20:00",
      content: {
        intro: ["תוכן נעול של יום 4."],
        videos: [],
        tasks: ["כתבו גרסה מקוצרת של הרצף."],
        files: [],
        buttons: [],
      },
    },
    {
      id: "day-5",
      title: "יום 5 · סיכום והמשך",
      shortDescription: "מסכמים ובוחרים איך ממשיכים.",
      opensAt: "2026-10-27T20:00",
      content: {
        intro: ["תוכן נעול של יום 5."],
        videos: [{ title: "סיכום (סרטון דמו)", url: "https://player.vimeo.com/video/76979871" }],
        tasks: [],
        files: [],
        buttons: [],
      },
    },
  ],
  thankYou: {
    title: "נרשמת בהצלחה!",
    text: "שמרו את הפרטים הבאים. כל יום ייפתח בפורטל בשעה שנקבעה.",
    whatsappLabel: "הצטרפות לקבוצת ה-WhatsApp",
    portalLabel: "כניסה לפורטל האתגר",
    passwordLabel: "סיסמת הפורטל",
    pendingPaymentTitle: "התשלום בבדיקה",
    pendingPaymentText: "ממתינים לאישור מספק התשלום. הדף יתעדכן אוטומטית.",
    manualPendingTitle: "קיבלנו את הפרטים",
    manualPendingText: "לאחר אימות התשלום יישלחו אליך פרטי הגישה.",
    paymentFailedTitle: "התשלום לא הושלם",
    paymentFailedText: "לא חויבת. אפשר לנסות שוב מדף ההרשמה.",
  },
  whatsapp: { groupUrl: "https://chat.whatsapp.com/DemoInviteCode123" },
  portal: {
    title: "פורטל האתגר",
    intro: "כל הימים מופיעים כאן מראש. יום נעול ייפתח אוטומטית בשעה שמופיעה לידו.",
    loginTitle: "כניסה לפורטל",
    loginText: "הזינו את הסיסמה שקיבלתם בדף התודה או בקבוצת ה-WhatsApp.",
    closed: { title: "הפורטל נסגר", text: "תודה שהשתתפת! הגישה לחומרי המחזור הסתיימה." },
  },
  analytics: { ga4MeasurementId: null, metaPixelId: null, consentRequired: true },
  legal: {
    privacy: {
      status: "draft_pending_approval",
      url: null,
      body: [
        "טיוטת דמו של מדיניות פרטיות. יש להחליף בנוסח של הלקוח או לקבל את אישורו לפני פרסום.",
        "הפרטים שנאספים בטופס: שם מלא, טלפון ואימייל, לצורך ניהול ההשתתפות באתגר.",
      ],
      lastUpdated: null,
    },
    terms: {
      status: "draft_pending_approval",
      url: null,
      body: ["טיוטת דמו של תנאי שימוש. יש להחליף בנוסח של הלקוח או לקבל את אישורו לפני פרסום."],
      lastUpdated: null,
    },
    contactEmail: null,
  },
  deployment: { target: "NOT_YET_DECIDED", domain: null },
});

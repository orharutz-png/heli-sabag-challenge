import { defineClientConfig } from "../../src/config/schema";
import demoFree from "./demo-free.config";

/**
 * DEMO DATA ONLY — v1.1 platform features: unconfirmed dates, WhatsApp pending state,
 * thank-you steps, ordered day blocks, video placeholder and the three exercise types.
 */
export default defineClientConfig({
  ...demoFree,
  meta: { configVersion: 1, clientId: "demo-blocks", isDemo: true, siteUrl: null },
  challenge: { ...demoFree.challenge, name: "אתגר דמו: בלוקים ותרגילים", cohortId: "2026-11-blocks", sheetTabName: "מחזור בלוקים" },
  landing: {
    ...demoFree.landing,
    hero: { ...demoFree.landing.hero, title: "דמו v1.1" },
    form: {
      ...demoFree.landing.form,
      fields: { fullName: { label: "שם מלא", placeholder: "איך קוראים לך?" }, phone: { label: "טלפון", placeholder: "05X-XXXXXXX" }, email: { label: "אימייל" } },
      messages: { submitting: "רגע, רושמות אותך...", success: "SUCCESS-MSG: את בפנים!", phoneInvalid: "PHONE-MSG: המספר לא תקין", emailInvalid: "EMAIL-MSG: המייל לא תקין", genericError: "GENERIC-MSG" },
    },
  },
  schedule: { datesConfirmed: false, registrationClosesAt: "2026-12-20T23:59", portalClosesAt: null },
  days: [
    {
      id: "day-1",
      title: "יום 1 · בלוקים",
      shortDescription: "יום פתוח עם תרגילים.",
      opensAt: "2026-10-14T09:00",
      content: {
        videos: [],
        tasks: ["משימת דמו"],
        files: [],
        buttons: [],
        blocks: [
          { kind: "text", paragraphs: ["פתיחה של יום 1."] },
          { kind: "videos", placeholder: { title: "סרטון יום 1", text: "הסרטון יעלה כאן בקרוב" } },
          {
            kind: "exercise",
            exercise: {
              type: "questions",
              id: "compass",
              title: "המצפן שלי",
              questions: [
                { id: "q1", label: "שאלה ראשונה?" },
                { id: "q2", label: "שאלה שנייה?", hint: "רמז קצר" },
              ],
            },
          },
          {
            kind: "exercise",
            exercise: {
              type: "script",
              id: "script",
              title: "מחולל תסריט",
              previewTitle: "התסריט המחובר",
              fields: [
                { id: "hook", label: "הוק" },
                { id: "problem", label: "בעיה" },
                { id: "solution", label: "פתרון" },
                { id: "cta", label: "הנעה לפעולה" },
              ],
            },
          },
          { kind: "exercise", exercise: { type: "checklist", id: "shoot", title: "צ'קליסט צילום", items: [{ id: "light", label: "אור" }, { id: "sound", label: "סאונד" }] } },
          { kind: "tasks" },
          { kind: "text", tone: "teaser", paragraphs: ["מחר: טיזר."] },
        ],
      },
    },
    {
      id: "day-2",
      title: "יום 2 · נעול",
      shortDescription: "יום נעול.",
      opensAt: "2026-12-30T09:00",
      content: {
        blocks: [
          { kind: "text", paragraphs: ["SECRET-BLOCKS-DAY2-TEXT"] },
          { kind: "exercise", exercise: { type: "questions", id: "secret", title: "SECRET-BLOCKS-EXERCISE", questions: [{ id: "s", label: "SECRET-BLOCKS-QUESTION" }] } },
        ],
      },
    },
  ],
  thankYou: {
    ...demoFree.thankYou,
    title: "דמו: את בפנים",
    whatsappText: "שלב וואטסאפ.",
    whatsappPendingText: "הקבוצה תיפתח בקרוב.",
    portalText: "שלב פורטל.",
    nextStep: { title: "מה עכשיו", text: "שלב שלישי." },
    signoff: "נתראה בקרוב.",
    alreadyRegisteredText: "נראה שכבר נרשמת. אין צורך להירשם שוב.",
  },
  whatsapp: { groupUrl: null },
});

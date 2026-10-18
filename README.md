# Challenge Factory — תבנית אתר אתגר

אתר עצמאי ופשוט לאתגר דיגיטלי: **נחיתה + הרשמה → דף תודה → פורטל ימים מתוזמן**. לקוח אחד = פרויקט אחד = `client.config.ts` אחד.

```bash
npm install
cp .env.example .env.local   # ממלאים ערכי פיתוח
npm run dev                  # http://localhost:3000
```

פרופילים מוכנים: `CONFIG_PROFILE=demo-free | demo-paid | demo-manual`.

| פקודה | מה עושה |
|---|---|
| `npm run validate:config` | בודק את כל קובצי ה-config: תאריכים, שעון קיץ, וידאו, סדר ימים |
| `npm run verify` | lint, typecheck, בדיקות יחידה ואינטגרציה, build |
| `npm run test:e2e` | Playwright מול build אמיתי, שלושה פרופילים (דורש `npm run build` קודם) |
| `npm run check:readiness` | מה חוסם עלייה לפרודקשן עבור ה-config והסביבה הנוכחיים |

- הוראות הקמה: `SETUP.md`
- פריסה ומסירה: `DEPLOY.md`
- כללי פרויקט: `CLAUDE.md`
- אפיון: `TECH_SPEC.md`
- בדיקות לפני עלייה: `QA_CHECKLIST.md`

## מבנה
```
client.config.ts            ← הקובץ היחיד שמשתנה בין לקוחות
config/demos/               ← נתוני דמו (חינם / mock / ידני)
private-files/              ← קבצים מוגנים (מוגשים רק דרך השרת אחרי פתיחה)
src/config/                 ← סכימת Zod + המרת זמנים ו-embed
src/lib/schedule.ts         ← גבול האבטחה: מה נשלח לדפדפן לכל יום
src/server/                 ← סשנים, Sheets, תשלומים, הגבלת קצב (server-only)
src/app/                    ← עמודים ו-API
tests/                      ← unit, integration, e2e
```

תלויות ריצה: `next`, `react`, `zod` בלבד.

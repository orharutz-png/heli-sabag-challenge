# Challenge Factory — תשתית אתרי אתגר

> הגרסה המאושרת = התג האחרון במאגר. הקמת לקוח חדש: "בונים אתגר חדש" → `.claude/skills/create-client-challenge/` · מדיניות: `ops/AUTONOMY_POLICY.md` · ידע ולקחים: `ops/KNOWLEDGE_BASE.md`

אתר עצמאי ופשוט לאתגר דיגיטלי: **נחיתה + הרשמה → דף תודה → פורטל ימים מתוזמן**. לקוח אחד = פרויקט אחד = `client.config.ts` אחד.

## לקוח חדש
**שאלון (`CLIENT_INTAKE.md`) + חומרים + פרומפט קבוע (`MASTER_PROMPT.md` → `CREATE_CLIENT_SITE`) = אתר מוכן לבדיקה.**
- תמיד משכפלים את המאגר הזה, בתג הגרסה האחרונה. לא משכפלים את הפיילוט ולא אתר של לקוח אחר.
- בלקוח משנים רק את `client.config.ts`, שכבת הלקוח `client/` (דף נחיתה ייחודי + `theme.css`), `public/<clientId>/` ו-`private-files/<clientId>/`. בדיקה: `npm run check:scope`.
- **אתגר חדש (v1.2+):** אקורדיון ימים, "סיימתי את המשימה" ומד התקדמות מופעלים כברירת מחדל בהקמה (שאלון 41א–41ב, אפשר לבטל). אתרים קיימים לא משתנים.
- **לכל לקוח דף נחיתה משלו** — מבנה, קופי, עיצוב ואסטרטגיית המרה. התשתית (הרשמה, Sheets, דף תודה, פורטל, תרגילים, אבטחה) משותפת ומגורסת כאן. פירוט: `client/README.md`.
- לכל לקוח: מאגר, פרויקט Vercel, סודות, Service Account וגיליון נפרדים.
- שינויים בקוד נעשים רק כאן, ואחריהם מתייגים גרסה חדשה (ראו `CHANGELOG.md`).

```bash
npm install
cp .env.example .env.local   # ממלאים ערכי פיתוח
npm run dev                  # http://localhost:3000
```

פרופילים מוכנים: `CONFIG_PROFILE=demo-free | demo-paid | demo-manual | demo-blocks`.

| פקודה | מה עושה |
|---|---|
| `npm run validate:config` | בודק את כל קובצי ה-config: תאריכים, שעון קיץ, וידאו, סדר ימים |
| `npm run verify` | lint, typecheck, בדיקות יחידה ואינטגרציה, build |
| `npm run test:e2e` | Playwright מול build אמיתי, שלושה פרופילים (דורש `npm run build` קודם) |
| `npm run check:readiness` | מה חוסם עלייה לפרודקשן עבור ה-config והסביבה הנוכחיים |
| `npm run check:scope` | במאגר לקוח: מוודא ששונו רק קבצים מותרים מאז תג התבנית |

- הוראות הקמה: `SETUP.md`
- פריסה ומסירה: `DEPLOY.md`
- כללי פרויקט: `CLAUDE.md`
- אפיון: `TECH_SPEC.md`
- בדיקות לפני עלייה: `QA_CHECKLIST.md`

## מבנה
```
client.config.ts            ← תוכן, תזמון, פורטל והגדרות הלקוח
client/landing/             ← שכבת הלקוח: דף הנחיתה הייחודי (ברירת מחדל = הפריסה הסטנדרטית)
client/theme.css            ← שכבת הלקוח: נגיעות מיתוג לעמודים המשותפים
src/platform/               ← ה-API היחיד ששכבת הלקוח רשאית לייבא
config/demos/               ← נתוני דמו (חינם / mock / ידני)
private-files/              ← קבצים מוגנים (מוגשים רק דרך השרת אחרי פתיחה)
src/config/                 ← סכימת Zod + המרת זמנים ו-embed
src/lib/schedule.ts         ← גבול האבטחה: מה נשלח לדפדפן לכל יום
src/server/                 ← סשנים, Sheets, תשלומים, הגבלת קצב (server-only)
src/app/                    ← עמודים ו-API
tests/                      ← unit, integration, e2e
```

תלויות ריצה: `next`, `react`, `zod` בלבד.

# DEPLOY — פריסה ומסירה

> אין לפרוס ל-Production, להעביר דומיין או להעביר בעלות בלי אישור מפורש של המפעיל.

## עלויות ותלויות
- אתר Next.js יחיד, ללא מסד נתונים, Redis או CMS.
- שירותים חיצוניים: Google Sheets בלבד, ובנוסף ספק התשלום של הלקוח וכלי מדידה אם הוגדרו.
- מתאים לתוכנית אחסון בסיסית. ב-Vercel יש לוודא שהתוכנית מתאימה לשימוש מסחרי: Hobby מיועדת לשימוש לא-מסחרי.

## Preview בלבד (פיילוט): Vercel CLI
`vercel deploy` **בלי** `--prod` יוצר תמיד פריסת Preview. בשלב הזה לא מחברים את Git ל-Vercel, כי ייבוא דרך הדשבורד מפעיל מיד פריסת Production של הענף הראשי.

1. במחשב עם Node 22: `git clone <repo>`, אחר כך `cd <repo>` ו-`npm install`.
2. `npx vercel login`, ואז `npx vercel link`, שיוצר פרויקט חדש בשם הלקוח.
3. ב-Vercel → Project → Settings → Environment Variables מגדירים את המשתנים **בסביבת Preview בלבד**:
   - `APP_ENV=preview`
   - `CONFIG_PROFILE` (`client`, או `demo-free` לבדיקה ראשונה)
   - `PORTAL_PASSWORD`, `SESSION_SECRET`
   - `SHEETS_MODE=google`
   - `GOOGLE_SHEETS_SPREADSHEET_ID`, `GOOGLE_SERVICE_ACCOUNT_EMAIL`, `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY`
4. `npx vercel deploy`. הפקודה מחזירה כתובת `https://<project>-<hash>.vercel.app`. הקובץ `.vercelignore` מונע העלאה של `.env.local` ושל נתונים מקומיים.
5. Deployment Protection: פריסות Preview מוגנות כברירת מחדל בהתחברות ל-Vercel. לבדיקה בטלפון: מתחברים ל-Vercel בטלפון, או יוצרים Shareable Link (Deployment → Share), או מכבים זמנית את ההגנה ל-Preview.
6. בודקים לפי `QA_CHECKLIST.md`.

## Production (רק באישור מפעיל מפורש)
1. מגדירים את המשתנים בסביבת **Production**, עם `APP_ENV=production`.
2. `npm run check:readiness` עם אותם ערכים מחזיר 0 BLOCKERS.
3. `npx vercel deploy --prod`. אם רוצים פריסה אוטומטית מ-Git, מחברים את המאגר ב-Settings → Git רק בשלב הזה.
4. דומיין: Settings → Domains → DNS. מוודאים HTTPS והפניית www.
5. ב-Vercel, תוכנית Hobby מיועדת לשימוש לא-מסחרי. לאתר של לקוח משלם יש לבחור תוכנית מתאימה.

### חשבון הלקוח או חשבון המפעיל
- **חשבון הלקוח (מומלץ אם קיים):** הלקוח מזמין את המפעיל לצוות שלו, והפריסה נעשית שם. הלקוח הוא הבעלים של החיוב ושל הדומיין.
- **חשבון המפעיל:** פרויקט נפרד לכל לקוח. אפשר להעביר בהמשך (Settings → Transfer Project).

## מסירה ללקוח (TRANSFER_SITE)
העברת פרויקט ב-Vercel **לא** מעבירה הכל. רשימת בדיקה:
- [ ] מאגר Git: העברה או הוספת הלקוח כבעלים
- [ ] פרויקט Vercel: Transfer, ואז לוודא שמשתני הסביבה עברו
- [ ] דומיין ו-DNS: לוודא שמצביעים לפרויקט החדש ו-HTTPS תקין
- [ ] Google Sheet: הבעלות על הגיליון אצל הלקוח; ה-Service Account נשאר Editor. אם רוצים, יוצרים Service Account בפרויקט Google של הלקוח ומחליפים את המשתנים
- [ ] ספק תשלום: כתובת webhook וסודות שייכים לחשבון הלקוח
- [ ] GA4 / Meta Pixel: הנכסים בחשבונות הלקוח
- [ ] אחרי ההעברה: לבדוק מחדש HTTPS, הרשמה לגיליון, תשלום, פתיחת יום ודף תודה

## אחרי כל שינוי
`npm run verify` ו-`npm run test:e2e`, אחר כך Preview, ואז Production רק באישור.

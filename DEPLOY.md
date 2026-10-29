# DEPLOY — פריסה ומסירה

> אין לפרוס ל-Production, להעביר דומיין או להעביר בעלות בלי אישור מפורש של המפעיל.

## עלויות ותלויות
- אתר Next.js יחיד, ללא מסד נתונים, Redis או CMS.
- שירותים חיצוניים: Google Sheets בלבד, ובנוסף ספק התשלום של הלקוח וכלי מדידה אם הוגדרו.
- מתאים לתוכנית אחסון בסיסית. ב-Vercel יש לוודא שהתוכנית מתאימה לשימוש מסחרי: Hobby מיועדת לשימוש לא-מסחרי.

## Preview — חשוב לדעת לפני פריסה ראשונה ב-Vercel
- **הדרך הבטוחה (נבדקה ברותם):** יוצרים את הפרויקט בקריאה אחת עם `ssoProtection: { deploymentType: "all" }` ו-`commandForIgnoringBuildStep: '[ "$VERCEL_ENV" = "production" ]'`, ורק אחר כך מחברים Git או פורסים. כך פריסת ה-Production הראשונה מבוטלת לפני בנייה (CANCELED).
- **הפריסה הראשונה תמיד מסומנת Production.** כך קורה בייבוא מ-Git, ב-`vercel deploy` בלי `--prod` ובפריסה מענף שאינו ענף הייצור. אין דרך לעקוף את זה ([תיעוד](https://vercel.com/docs/deployments/environments#first-deployment)). רק מהפריסה השנייה ואילך, ענף שאינו ענף הייצור ו-`vercel` בלי `--prod` יוצרים Preview.
- **להשאיר את הפריסה הראשונה פרטית:** לפני הפריסה הראשונה מגדירים Deployment Protection = **All Deployments** עם **Vercel Authentication**, בברירת המחדל של הצוות או בפרויקט. ההגדרה זמינה בחינם בכל התוכניות ([תיעוד](https://vercel.com/docs/deployment-protection)), והיא מגינה על כל הכתובות, כולל כתובת ה-Production, כך שרק משתמשי Vercel עם הרשאה נכנסים.
- **פריסות Preview:** הקוד נדחף לענף `preview`, וכל דחיפה יוצרת Preview. משתני הסביבה מוגדרים בסביבת **Preview** בלבד.
- **בטלפון:** מתחברים ל-Vercel, או יוצרים Shareable Link לפריסה.
- **שינוי הגנה** הוא הגדרת אבטחה, ולכן בעל החשבון מבצע אותו בעצמו.

## צ'קליסט הקמה ללקוח חדש (נבדק בפיילוט הראשון)
1. **GitHub:** משכפלים **רק** את מאגר התבנית `challenge-factory-template`, בתג הגרסה האחרונה (`git clone --branch "$(latest-tag.sh)" …` — הסקריפט ב-`.claude/skills/create-client-challenge/scripts/`). לא משכפלים את הפיילוט ולא אתר של לקוח אחר. יוצרים מאגר פרטי חדש `<clientId>-challenge` ודוחפים אליו את `main` ואת `preview`. את אפליקציית Vercel ל-GitHub מתקינים עם **Only select repositories** ומוסיפים רק את מאגר הלקוח.
2. **Google:** הפרויקט `challenge-sites` משותף למפעיל. **לכל לקוח** יוצרים:
   - Service Account חדש בשם `sheets-<clientId>`, **בלי Roles**, עם מפתח JSON משלו.
   - גיליון חדש, ששותף עם כתובת ה-Service Account הזה בלבד, בהרשאת Editor.
   
   כך מפתח שדלף או בוטל משפיע על לקוח אחד בלבד.
3. **Vercel, לפני הייבוא:** ב-Team Settings → Deployment Protection → Settings מפעילים Vercel Authentication במצב **All Deployments** ולוחצים **Save**. אחרי ריענון מוודאים שההגדרה נשמרה.
4. **ייבוא המאגר:** הפריסה הראשונה תמיד Production, ולכן מבצעים אותה **בלי משתני סביבה** ועם נתוני דמו בלבד. מבחוץ מוודאים שכל כתובת מחזירה הפניה (302) לדף ההתחברות של Vercel.
5. **משתני סביבה, בסביבת Preview בלבד:**
   - Config (לא סודי): `APP_ENV=preview`, `CONFIG_PROFILE`, `SHEETS_MODE=google`, `GOOGLE_SHEETS_SPREADSHEET_ID`, `GOOGLE_SERVICE_ACCOUNT_EMAIL`.
   - Secret: `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY`, `PORTAL_PASSWORD` (רק כשיש פורטל — לא ב-`portalEnabled: false`), `SESSION_SECRET`. **ערכים חדשים לכל לקוח**: לא מעתיקים מהפיילוט או מלקוח אחר. במפתח Google אפשר להדביק את כל תוכן קובץ ה-JSON.
   - **מלכודת:** בטופס ההוספה ברירת המחדל היא **Production**. מבטלים אותה ומסמנים רק Preview. אחר כך בודקים ברשימה שבעמודת הסביבה מופיע Preview בכל השורות.
   - שינוי סביבה של משתנה Secret קיים: Edit → Environments, בלי לגעת בשדה הערך. הערך נשמר.
6. **פריסת Preview:** דוחפים commit לענף `preview`. **לא** לוחצים "Redeploy" בהודעה שקופצת אחרי שינוי משתנים, כי הוא פורס Production.
7. **בדיקה:** הרשמה אמיתית ב-Preview, ווידוא שהשורה הגיעה ללשונית המחזור. אחר כך דף תודה, פורטל, ובדיקה מבחוץ שהגישה חסומה ללא התחברות.

## Production (רק באישור מפעיל מפורש)
1. מגדירים את המשתנים בסביבת **Production**, עם `APP_ENV=production`.
2. `npm run check:readiness` עם אותם ערכים מחזיר 0 BLOCKERS.
3. משנים את Deployment Protection ל-Standard, כדי שכתובת ה-Production תהיה ציבורית, ומפרסמים מענף הייצור או עם `vercel deploy --prod`.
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

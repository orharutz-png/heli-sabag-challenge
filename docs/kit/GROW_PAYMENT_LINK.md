# Grow — לינק תשלום קבוע + דיווח שרת (v1.5)

## מה Grow מתעדת (developers.grow.business, נבדק 02.11.2026)
- **הפעלה:** "Contact our support team to enable Webhooks for your account". אחת האפשרויות ברשימה שלהם: "Specific paymentLinks (new system)".
- **כתובת:** ב-API זו `notifyUrl`, "A fixed server address can be set via GROW". בממשק זה השדה "קישור לעדכון מערכות מידע (שרת)" בהגדרות עמוד התודה של הלינק.
- **מבנה ההודעה ב-Payment Links:** `{"err":"","status":"1","data":{…}}`. בתוך `data` מגיעים השדות `statusCode` (2 = שולם), `sum`, `transactionId`, `transactionToken`, `asmachta`, `paymentLinkProcessId`, `processId`, `fullName`, `payerPhone`, `payerEmail`, `productData`, `customFields`/`dynamicFields`.
- **חתימה:** אין. אין סוד משותף ואין HMAC. Grow מפרסמת רשימת כתובות IP שמהן היא שולחת.
- **ניסיונות חוזרים:** כשאין תגובה, Grow שולחת שוב אחרי 10, 20 ו-30 דקות.
- **ApproveTransaction:** אישור קבלה מצד העסק. העסקה מעובדת גם בלי הקריאה הזאת. הקריאה דורשת `pageCode`, כלומר הרשאת API.
- **בדיקה בלי תשלום:** `https://sandbox.meshulam.co.il/api/light/server/1.0/updateMyUrl/?url=<כתובת>` שולח הודעת דמה לכתובת שתבחרו.

## מה התבנית עושה (מקור: `src/server/payments/grow-notify.ts`)
מכיוון שההודעה לא חתומה, אי אפשר לדעת בוודאות שהיא באה מ-Grow. לכן היא **לא** פותחת גישה ולא מסמנת `paid`. מה שהיא כן עושה:
1. **רישום:** כל הודעה נרשמת בלשונית `<מחזור> · Grow`. השורה כוללת:
   - `verdict`: linked / linked_unverified_source / unmatched / ambiguous / already_linked / not_paid / amount_mismatch / other_payment_link / malformed.
   - פרטי המשלם והסכום.
   - כתובת המקור, וסימון אם היא ברשימה הרשמית של Grow.
2. **קישור:** אם ההודעה תקינה, הסכום תקין, הלינק נכון, ההתאמה חד-משמעית והבקשה הגיעה מכתובת IP של Grow, מזהה העסקה נכתב בשורת ההרשמה (`grow:<transactionId>`). מכתובת אחרת: המועמדת מצוינת ביומן בלבד.
3. **עבודה ידנית:** בעלת העסק רואה בגיליון לאיזו הרשמה שייך כל תשלום. היא מאשרת מול דוח העסקאות ב-Grow ושולחת גישה כמו היום. אין צורך לחפש לפי שם.

## הגדרה ללקוח
1. ב-`client.config.ts` → `registration.paid`:
   ```ts
   provider: "manual",
   manualCheckoutUrl: "<הלינק הקבוע>",
   growNotify: { enabled: true, paymentLinkProcessId: null },
   ```
   אחרי ההודעה האמיתית הראשונה מעתיקים את `payment_link_process_id` מהיומן לשדה `paymentLinkProcessId`.
2. ב-Vercel: `GROW_NOTIFY_TOKEN` עם 32 עד 128 אותיות וספרות. מזינים ערך חדש לכל לקוח, וחוזרים על ההגדרה בכל סביבה.
3. ב-Grow, בשדה "קישור לעדכון מערכות מידע (שרת)" של הלינק:
   `https://<הדומיין>/api/payments/grow/notify/<GROW_NOTIFY_TOKEN>`
4. הנתיב פעיל **רק** כשההרשמה המוקדמת כבויה. בזמן הרשמה מוקדמת הוא מחזיר 404, וההודעה של Grow לא תתקבל.

## מעבר לאוטומציה מלאה (גישה בלי בדיקה ידנית)
צריך דרך לוודא מול Grow שהעסקה אמיתית, ודרך לשייך אותה להרשמה בלי ניחוש:
1. **מ-Grow, דרך התמיכה:** הרשאת API, `userId` ו-`pageCode` של העסק, ו-`apiKey` אם הוא נדרש.
2. **לינק לכל הרשמה:** במקום הלינק הקבוע, השרת יוצר לכל הרשמה לינק משלה דרך `CreatePaymentLink`, עם:
   - `cField1 = registration_id`
   - `notifyUrl` לאתר
   - `successUrl` לדף התודה
   כך השיוך חד-משמעי.
3. **אימות מול Grow:** כשמגיעה הודעה, השרת שואל את Grow ישירות (`getPaymentLinkInfo` עם `paymentLinkProcessId`/`Token` ו-`pageCode`, server-to-server) ומשווה סטטוס, סכום ומזהה. רק אחרי שהכול תואם הוא מסמן `paid` וקורא ל-`ApproveTransaction`.
4. **בדיקה:** מימוש ובדיקה ב-sandbox של Grow, ואחר כך תשלום אמיתי אחד בסכום מלא שמוחזר.

**לא מאומת:** התיעוד לא מפרט את מבנה התשובה של `getPaymentLinkInfo`. צריך לבדוק אותו ב-sandbox לפני שמסתמכים עליו.

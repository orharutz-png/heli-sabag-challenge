import { expect, test, type Page } from "@playwright/test";
import { expectNoAccess, fillRegistration, NOW, PASSWORD } from "./helpers";

const TOKEN = "e2eGrowNotifyToken0123456789abcdefXYZ";
const GROW_IP = { "x-forwarded-for": "3.123.194.128" };

async function login(page: Page, name: string, password: string) {
  await page.goto("/admin");
  await page.getByLabel("שם משתמש").fill(name);
  await page.getByLabel("סיסמה").fill(password);
  await page.getByRole("button", { name: "כניסה" }).click();
}
async function logout(page: Page) {
  await page.getByRole("button", { name: "יציאה" }).click();
  await expect(page.getByRole("button", { name: "כניסה" })).toBeVisible();
}

test.describe("v1.6 purchase desk (manual + Grow notifications)", () => {
  test.beforeEach(async ({ page }) => {
    await page.context().setExtraHTTPHeaders({ "x-test-now": NOW });
    await page.route("https://example.com/**", (r) => r.fulfill({ status: 200, body: "external payment page (stub)" }));
  });

  test("full journey: register → notification → no access → admin approval → personal access → refund closes it", async ({ page, browser }) => {
    const email = `desk-${Date.now()}@example.com`;
    await page.goto("/");
    await fillRegistration(page, email);
    await page.getByRole("button", { name: "המשך לתשלום" }).click();
    await expect(page).toHaveURL("https://example.com/demo-payment-page");

    // Grow notification (from a Grow address) → linked, but nothing opens.
    const body = { err: "", status: "1", data: { statusCode: "2", status: "שולם", sum: "197", transactionId: "E2E900", paymentLinkProcessId: "12128", fullName: "משתתפת בדיקה", payerPhone: "0501234567" } };
    const n = await page.request.post(`/api/payments/grow/notify/${TOKEN}`, { data: body, headers: GROW_IP });
    expect(await n.json()).toMatchObject({ result: "linked" });
    expect(await (await page.request.post(`/api/payments/grow/notify/${TOKEN}`, { data: body, headers: GROW_IP })).json()).toMatchObject({ result: "duplicate" });
    await page.goto("/thank-you");
    await expect(page.getByRole("heading", { name: "קיבלנו את הפרטים" })).toBeVisible();
    await expectNoAccess(page);
    expect(await (await page.request.get("/api/registration/status")).json()).toMatchObject({ status: "pending_manual_verification" });
    // Leave the thank-you page: its poller reloads it once the approval lands, which would race later navigations.
    await page.goto("/privacy");

    // The admin desk is a separate browser (the buyer's cookies stay out of it).
    const adminCtx = await browser.newContext({ extraHTTPHeaders: { "x-test-now": NOW }, locale: "he-IL" });
    const admin = await adminCtx.newPage();
    await login(admin, "or", "wrong-password-1");
    await expect(admin.getByRole("alert")).toContainText("שם או סיסמה שגויים");

    // Manager: can see and link, cannot approve.
    await login(admin, "christina", "e2e-manager-password");
    await expect(admin.getByRole("heading", { name: "ניהול רוכשים" })).toBeVisible();
    await admin.getByRole("link", { name: "רוכשים" }).click();
    await admin.getByLabel("חיפוש").fill(email);
    await admin.getByRole("button", { name: "סינון" }).click();
    await admin.getByRole("link", { name: "משתתפת בדיקה" }).first().click();
    await expect(admin.locator("#detail")).toContainText("התקבלה הודעת תשלום");
    await expect(admin.getByRole("button", { name: /אישור תשלום/ })).toHaveCount(0);
    const exportAsManager = await admin.request.get("/api/admin/export", { maxRedirects: 0 });
    expect(exportAsManager.status()).toBe(303);
    expect(exportAsManager.headers().location).toContain("msg=forbidden");
    await logout(admin);

    // Owner approves after checking Grow.
    await login(admin, "or", "e2e-owner-password");
    await admin.goto(`/admin?view=buyers&q=${encodeURIComponent(email)}`);
    await admin.getByRole("link", { name: "משתתפת בדיקה" }).first().click();
    await admin.getByLabel("וידאתי בממשק Grow").first().check();
    await admin.getByRole("button", { name: /אישור תשלום/ }).click();
    await expect(admin.getByRole("status")).toContainText("התשלום אושר");
    await expect(admin.locator("#detail")).toContainText("שולם · מאושר");
    await expect(admin.locator("#detail")).not.toContainText("סומן בגיליון");
    await expect(admin.locator(".adm-kpi", { hasText: "עסקאות מאושרות" })).toContainText("1");

    // Double approval is refused (server-side, even when posted directly).
    const rid = new URL(admin.url()).searchParams.get("r")!;
    const dbl = await admin.request.post("/api/admin/action", { form: { action: "approve", rid, tx: "E2E900", confirm: "yes", back: "/admin" }, maxRedirects: 0, headers: { origin: new URL(admin.url()).origin } });
    expect(dbl.headers().location).toContain("msg=registration_already_paid");
    // Cross-site POST is refused.
    const csrf = await admin.request.post("/api/admin/action", { form: { action: "note", rid, back: "/admin" }, maxRedirects: 0, headers: { origin: "https://evil.example" } });
    expect(csrf.status()).toBe(403);

    // Welcome message + personal link.
    const msg = await admin.locator(".adm-msg").innerText();
    expect(msg).toContain("היי משתתפת");
    const link = /https?:\/\/\S+\/access\/\S+/.exec(msg)![0];
    await expect(admin.getByRole("link", { name: "פתיחה ב-WhatsApp עם ההודעה" })).toHaveAttribute("href", /^https:\/\/wa\.me\/972501234567\?text=/);
    await admin.getByRole("button", { name: "סימון: ההודעה נשלחה" }).click();
    await expect(admin.getByRole("status")).toContainText("סומן שהודעת ההצטרפות נשלחה");

    // Export (owner).
    const csv = await admin.request.get("/api/admin/export");
    expect(csv.headers()["content-type"]).toContain("text/csv");
    expect(await csv.text()).toContain(email);

    // Buyer: personal page shows access; the thank-you page in the original browser too.
    const accessPath = new URL(link).pathname;
    await page.goto(accessPath);
    await expect(page.getByTestId("access-details")).toBeVisible();
    await expect(page.getByTestId("portal-password")).toHaveText(PASSWORD);
    await page.getByRole("button", { name: "כניסה לפורטל" }).click();
    await expect(page).toHaveURL(/\/portal$/);
    await page.goto("/thank-you");
    await expect(page.getByTestId("access-details")).toBeVisible();

    // Another participant's link / a tampered token never works.
    const tampered = accessPath.slice(0, -3) + (accessPath.endsWith("AAA") ? "BBB" : "AAA");
    const anon = await browser.newPage();
    await anon.setExtraHTTPHeaders({ "x-test-now": NOW });
    await anon.goto(tampered);
    await expect(anon.getByRole("heading", { name: "הקישור עדיין לא פעיל" })).toBeVisible();
    expect(await anon.content()).not.toContain(PASSWORD);

    // Refund: requested (still access) → confirmed with a Grow reference → link closes.
    await admin.getByRole("textbox", { name: "" }).first().isVisible();
    await admin.getByPlaceholder("פרטי הבקשה").fill("ביקשה לבטל");
    await admin.getByRole("button", { name: "פתיחת בקשת ביטול / החזר" }).click();
    await expect(admin.locator("#detail")).toContainText("החזר בטיפול");
    await admin.getByPlaceholder("מספר ההחזר ב-Grow").fill("RF123");
    await admin.getByLabel("וידאתי בממשק Grow").check();
    await admin.getByRole("button", { name: "ההחזר בוצע ב-Grow" }).click();
    await expect(admin.locator("#detail")).toContainText("הוחזר");
    await anon.goto(accessPath);
    await expect(anon.getByRole("heading", { name: "הקישור עדיין לא פעיל" })).toBeVisible();

    // Audit log shows who did what.
    await admin.goto("/admin?view=log");
    await expect(admin.locator(".adm-table")).toContainText("התשלום אושר");
    await expect(admin.locator(".adm-table")).toContainText("or");
    await adminCtx.close();
  });

  test("admin is private: login required, no access details without a session, mobile layout", async ({ page }) => {
    const r = await page.request.post("/api/admin/action", { form: { action: "approve", rid: "x", tx: "y", confirm: "yes" }, maxRedirects: 0 });
    expect(r.status()).toBe(303);
    expect(r.headers().location).toContain("err=session");
    expect((await page.request.get("/api/admin/export", { maxRedirects: 0 })).headers().location).toContain("err=session");
    const res = await page.goto("/admin");
    expect(res?.headers()["x-robots-tag"]).toContain("noindex");
    expect(res?.headers()["referrer-policy"]).toBe("same-origin");
    await expect(page.getByRole("button", { name: "כניסה" })).toBeVisible();
    expect(await page.content()).not.toContain("adm-kpi");

    await page.setViewportSize({ width: 390, height: 844 });
    await login(page, "guest", "e2e-viewer-password");
    await expect(page.getByRole("heading", { name: "ניהול רוכשים" })).toBeVisible();
    // Viewer: read-only (no action forms, no export).
    await page.goto("/admin?view=buyers");
    await expect(page.locator("form[action='/api/admin/action']")).toHaveCount(0);
    await expect(page.getByRole("link", { name: "ייצוא CSV" })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    await page.screenshot({ path: "test-results/screens/admin-mobile.png", fullPage: true });
  });

  test("manual transaction entry (fallback when no notification arrives) is not an approval", async ({ browser }) => {
    const ctx = await browser.newContext({ extraHTTPHeaders: { "x-test-now": NOW } });
    const admin = await ctx.newPage();
    await login(admin, "christina", "e2e-manager-password");
    await admin.goto("/admin?view=manual");
    await admin.getByLabel("מספר עסקה ב-Grow").fill("MAN555");
    await admin.getByLabel("שם המשלם").fill("משלם ידני");
    await admin.getByRole("button", { name: "קליטת העסקה" }).click();
    await expect(admin.getByRole("status")).toContainText("העסקה נקלטה");
    await expect(admin.locator(".adm-table")).toContainText("MAN555");
    await expect(admin.locator(".adm-table")).toContainText("ללא שיוך");
    await ctx.close();
  });

  test("simulation (test tool) and email notifications: owner only, labeled, nothing sent without a mail service", async ({ page, browser }) => {
    const email = `sim-${Date.now()}@example.com`;
    await page.goto("/");
    await fillRegistration(page, email);
    await page.getByLabel("טלפון").fill("0531234599");
    await page.getByRole("button", { name: "המשך לתשלום" }).click();
    await expect(page).toHaveURL("https://example.com/demo-payment-page");

    const ctx = await browser.newContext({ extraHTTPHeaders: { "x-test-now": NOW } });
    const admin = await ctx.newPage();
    // Manager: no simulation tab, and the endpoint refuses.
    await login(admin, "christina", "e2e-manager-password");
    await expect(admin.getByRole("link", { name: "בדיקות (סימולציה)" })).toHaveCount(0);
    const denied = await admin.request.post("/api/admin/simulate", { form: { phone: "0531234599", back: "/admin" }, maxRedirects: 0, headers: { origin: new URL(admin.url()).origin } });
    expect(denied.headers().location).toContain("msg=forbidden");
    await logout(admin);

    await login(admin, "or", "e2e-owner-password");
    // Notification recorded once, waiting for a mail service (none configured in E2E).
    await admin.goto("/admin?view=notify");
    await expect(admin.locator(".adm-card")).toContainText("שירות המייל עדיין לא מוגדר");
    await expect(admin.locator(".adm-table tr", { hasText: "משתתפת בדיקה" }).first()).toContainText("ממתין להגדרה");

    await admin.goto("/admin?view=sim");
    await admin.getByLabel("טלפון המשלם").fill("0531234599");
    await admin.getByLabel("סכום (₪)").fill("197");
    await admin.getByLabel(/מספר עסקה/).fill("E2E77");
    await admin.getByRole("button", { name: "שליחת הודעה מדומה" }).click();
    await expect(admin.getByRole("status")).toContainText("SIM-E2E77");
    await expect(admin.getByRole("status")).toContainText("שויכה אוטומטית להרשמה");
    // Same simulated transaction again → duplicate, not a second payment.
    await admin.goto("/admin?view=sim");
    await admin.getByLabel("טלפון המשלם").fill("0531234599");
    await admin.getByLabel("סכום (₪)").fill("197");
    await admin.getByLabel(/מספר עסקה/).fill("E2E77");
    await admin.getByRole("button", { name: "שליחת הודעה מדומה" }).click();
    await expect(admin.getByRole("status")).toContainText("הודעה כפולה");

    await admin.goto(`/admin?view=buyers&q=${encodeURIComponent(email)}`);
    await admin.getByRole("link", { name: "משתתפת בדיקה" }).first().click();
    await expect(admin.locator("#detail")).toContainText("בדיקה מדומה");
    await admin.getByLabel("אני מאשר/ת שזו עסקת בדיקה מדומה — לא אומתה מול Grow").check();
    await admin.getByRole("button", { name: /אישור תשלום/ }).click();
    await expect(admin.getByRole("status")).toContainText("התשלום אושר");
    await admin.goto("/admin?view=log");
    await expect(admin.locator(".adm-table")).toContainText("(בדיקה מדומה)");
    await ctx.close();
  });
});

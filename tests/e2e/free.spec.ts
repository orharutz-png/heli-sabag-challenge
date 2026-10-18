import { expect, test } from "@playwright/test";
import { at, expectNoAccess, fillRegistration, NOW, PASSWORD, pinTime } from "./helpers";

test.describe("free challenge", () => {
  test.beforeEach(async ({ page }) => pinTime(page, NOW));

  test("landing page is RTL Hebrew and lists all days publicly", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(page.locator("html")).toHaveAttribute("lang", "he");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("5 ימים לבוקר מסודר יותר");
    await expect(page.locator(".schedule li")).toHaveCount(5);
    await expect(page.getByText("סביבת בדיקה · לא אתר חי")).toBeVisible();
    const html = await page.content();
    expect(html).not.toContain("SECRET-DAY3-TASK");
    expect(html).not.toContain("youtube-nocookie");
    // no horizontal scroll on mobile
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    await page.screenshot({ path: "test-results/screens/free-landing-mobile.png", fullPage: true });
  });

  test("form shows server validation errors and does not fake success", async ({ page }) => {
    await page.goto("/");
    await page.getByLabel("שם מלא").fill("א");
    await page.getByLabel("טלפון").fill("12");
    await page.getByLabel("אימייל").fill("not-an-email");
    await page.getByRole("button", { name: "הרשמה לאתגר" }).click();
    await expect(page.getByText("נא להזין מספר טלפון תקין")).toBeVisible();
    await expect(page.getByText("נא להזין כתובת אימייל תקינה")).toBeVisible();
    await expect(page).toHaveURL(/\/$/);
  });

  test("register → thank-you shows WhatsApp, portal link and password → portal works", async ({ page }) => {
    await page.goto("/");
    await fillRegistration(page, "free-e2e@example.com");
    await page.getByRole("button", { name: "הרשמה לאתגר" }).click();
    await expect(page).toHaveURL(/\/thank-you$/);
    await expect(page.getByRole("heading", { name: "נרשמת בהצלחה!" })).toBeVisible();
    await expect(page.getByTestId("portal-password")).toHaveText(PASSWORD);
    await expect(page.getByRole("link", { name: "הצטרפות לקבוצת ה-WhatsApp" })).toHaveAttribute("href", "https://chat.whatsapp.com/DemoInviteCode123");
    await page.screenshot({ path: "test-results/screens/free-thank-you-mobile.png", fullPage: true });

    await page.getByRole("link", { name: "כניסה לפורטל האתגר" }).click();
    await page.getByLabel("סיסמה").fill("wrong-password");
    await page.getByRole("button", { name: "כניסה" }).click();
    await expect(page.getByText("הסיסמה שגויה")).toBeVisible();

    await page.getByLabel("סיסמה").fill(PASSWORD);
    await page.getByRole("button", { name: "כניסה" }).click();
    await expect(page.getByTestId("day-day-1")).toHaveAttribute("data-status", "open");
    await expect(page.getByTestId("day-day-2")).toHaveAttribute("data-status", "open");
    for (const d of ["day-3", "day-4", "day-5"]) await expect(page.getByTestId(`day-${d}`)).toHaveAttribute("data-status", "locked");
    await expect(page.locator("iframe")).toHaveCount(2);
    await expect(page.getByTestId("day-day-3")).toContainText("עשר הדקות הראשונות");
    const html = await page.content();
    for (const secret of ["SECRET-DAY3-TASK", "secret-day-3-checklist", "תוכן נעול של יום"]) expect(html).not.toContain(secret);
    await page.screenshot({ path: "test-results/screens/free-portal-mobile.png", fullPage: true });

    // locked content is also absent from the API
    const api = await page.request.get("/api/portal/days", { headers: { "x-test-now": NOW } });
    const text = await api.text();
    expect(text).not.toContain("SECRET-DAY3-TASK");

    // protected file: downloads with a session, refused without one
    const file = await page.request.get("/api/portal/files/day-1/workbook", { headers: { "x-test-now": NOW } });
    expect(file.status()).toBe(200);
    expect(await file.text()).toContain("דף עבודה");
  });

  test("direct visit to /thank-you without registering reveals nothing", async ({ page }) => {
    await page.goto("/thank-you?success=true&paid=1");
    await expect(page.getByText("לא נמצאה הרשמה בדפדפן הזה")).toBeVisible();
    await expectNoAccess(page);
  });

  test("protected endpoints refuse requests without a session", async ({ request }) => {
    expect((await request.get("/api/portal/days")).status()).toBe(401);
    expect((await request.get("/api/portal/files/day-1/workbook")).status()).toBe(401);
    expect((await request.get("/private-files/demo/workbook.txt")).status()).toBe(404);
  });

  test("day 3 unlocks exactly at 20:00 Jerusalem time (server-side)", async ({ page, request }) => {
    const login = await request.post("/api/portal/login", { data: { password: PASSWORD }, headers: { "x-test-now": NOW } });
    expect(login.ok()).toBeTruthy();
    const status = async (iso: string) => {
      const r = await request.get("/api/portal/days", { headers: { "x-test-now": iso } });
      const j = (await r.json()) as { days: { id: string; status: string }[] };
      return j.days.find((d) => d.id === "day-3")!.status;
    };
    expect(await status(at("2026-10-19T19:59:00+03:00"))).toBe("locked");
    expect(await status(at("2026-10-19T19:59:59.999+03:00"))).toBe("locked");
    expect(await status(at("2026-10-19T20:00:00+03:00"))).toBe("open");
    expect(await status(at("2026-10-19T20:01:00+03:00"))).toBe("open");
    // after DST ends (UTC+2): day 5 at 20:00 local = 18:00Z
    const d5 = async (iso: string) => ((await (await request.get("/api/portal/days", { headers: { "x-test-now": iso } })).json()) as { days: { id: string; status: string }[] }).days[4]!.status;
    expect(await d5("2026-10-27T17:59:00Z")).toBe("locked");
    expect(await d5("2026-10-27T18:00:00Z")).toBe("open");
    void page;
  });

  test("registration closes on time — UI and direct API", async ({ page, request }) => {
    const closed = at("2026-10-20T23:59:00+03:00");
    await pinTime(page, closed);
    await page.goto("/");
    await expect(page.getByTestId("registration-closed")).toContainText("ההרשמה למחזור הזה נסגרה");
    await expect(page.getByLabel("אימייל")).toHaveCount(0);
    const r = await request.post("/api/register", {
      headers: { "x-test-now": closed },
      data: { fullName: "מאחרת", phone: "0501234567", email: "late@example.com", consents: { terms: true } },
    });
    expect(r.status()).toBe(403);
    expect((await r.json()).code).toBe("registration_closed");
  });

  test("portal closes on time — page, API and files", async ({ page, request }) => {
    await request.post("/api/portal/login", { data: { password: PASSWORD }, headers: { "x-test-now": NOW } });
    const closed = at("2026-11-30T23:59:00+02:00");
    expect((await request.get("/api/portal/days", { headers: { "x-test-now": closed } })).status()).toBe(403);
    expect((await request.get("/api/portal/files/day-1/workbook", { headers: { "x-test-now": closed } })).status()).toBe(403);
    await pinTime(page, closed);
    await page.goto("/portal");
    await expect(page.getByTestId("portal-closed")).toContainText("הפורטל נסגר");
  });

  test("cross-site POSTs are rejected (CSRF)", async ({ request }) => {
    const r = await request.post("/api/portal/login", { data: { password: PASSWORD }, headers: { origin: "https://evil.example" } });
    expect(r.status()).toBe(403);
  });

  test("security headers are set", async ({ request }) => {
    const r = await request.get("/");
    expect(r.headers()["content-security-policy"]).toContain("frame-src https://www.youtube-nocookie.com https://player.vimeo.com");
    expect(r.headers()["x-frame-options"]).toBe("DENY");
    expect(r.headers()["x-powered-by"]).toBeUndefined();
  });

  test("repeated wrong passwords are rate limited", async ({ request }) => {
    const ip = { "x-forwarded-for": "203.0.113.77" };
    const codes: number[] = [];
    for (let i = 0; i < 7; i++) codes.push((await request.post("/api/portal/login", { data: { password: "nope" }, headers: ip })).status());
    expect(codes.slice(0, 5)).toEqual([401, 401, 401, 401, 401]);
    expect(codes.at(-1)).toBe(429);
  });

  test("correct logins are never rate limited (many participants behind one network)", async ({ request }) => {
    const ip = { "x-forwarded-for": "203.0.113.88" };
    for (let i = 0; i < 12; i++) expect((await request.post("/api/portal/login", { data: { password: PASSWORD }, headers: ip })).status()).toBe(200);
  });
});

test.describe("locked content — direct access", () => {
  test("files, API and portal HTML reveal day content only from the unlock minute", async ({ page, request }) => {
    await request.post("/api/portal/login", { data: { password: PASSWORD }, headers: { "x-test-now": NOW } });
    const file = (iso: string) => request.get("/api/portal/files/day-1/workbook", { headers: { "x-test-now": iso } });
    expect((await file(at("2026-10-14T19:59:00+03:00"))).status()).toBe(404);
    expect((await file(at("2026-10-14T20:00:00+03:00"))).status()).toBe(200);

    // guessed / unknown ids and external files are never served by the file route
    expect((await request.get("/api/portal/files/day-3/checklist", { headers: { "x-test-now": NOW } })).status()).toBe(404);
    expect((await request.get("/api/portal/files/day-9/x", { headers: { "x-test-now": NOW } })).status()).toBe(404);
    expect((await request.get("/api/portal/files/day-1/..%2F..%2F.env", { headers: { "x-test-now": NOW } })).status()).toBe(404);

    // portal page HTML (what the browser actually receives)
    await page.context().addCookies(await request.storageState().then((s) => s.cookies));
    await pinTime(page, at("2026-10-19T19:59:00+03:00"));
    await page.goto("/portal");
    await expect(page.getByTestId("day-day-3")).toHaveAttribute("data-status", "locked");
    expect(await page.content()).not.toContain("SECRET-DAY3-TASK");
    await pinTime(page, at("2026-10-19T20:00:00+03:00"));
    await page.reload();
    await expect(page.getByTestId("day-day-3")).toHaveAttribute("data-status", "open");
    expect(await page.content()).toContain("SECRET-DAY3-TASK");
  });

  test("parallel registrations through the real server all succeed", async ({ request }) => {
    const res = await Promise.all(
      Array.from({ length: 12 }, (_, i) =>
        request.post("/api/register", {
          headers: { "x-test-now": NOW, "x-forwarded-for": `192.0.2.${i + 1}` },
          data: { fullName: "מקביל", phone: "0501234567", email: i < 6 ? "dup-e2e@example.com" : `uniq${i}@example.com`, consents: { terms: true } },
        }),
      ),
    );
    expect(res.map((r) => r.status())).toEqual(Array(12).fill(200));
  });
});

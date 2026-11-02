import { expect, test } from "@playwright/test";
import { NOW, PASSWORD, fillRegistration, pinTime } from "./helpers";

/**
 * v1.4 — pre-registration (demo-prelaunch: paid config + registration.preRegistration.enabled).
 * The server HAS a portal password, a mock webhook secret and a WhatsApp link configured; none of them
 * may reach a visitor. A lead is saved and nothing else happens.
 */
const WA_CODE = "DemoPaidOnly999";
const h = { "x-test-now": NOW };
const ORIGIN = "http://localhost:3108";

test.describe("pre-registration", () => {
  test("landing: price shown, form in pre-registration mode, no WhatsApp link in the page", async ({ page }) => {
    await pinTime(page, NOW);
    await page.goto("/");
    const reg = page.locator("#register");
    await expect(reg).toHaveAttribute("data-mode", "pre-registration");
    await expect(reg.locator(".price")).toContainText("197");
    await expect(reg.getByRole("button", { name: "עדכנו אותי כשההרשמה נפתחת" })).toBeVisible();
    expect(await page.content()).not.toContain(WA_CODE);
  });

  test("UI: lead → thank-you with the pre-registration message only (no access of any kind)", async ({ page }) => {
    await pinTime(page, NOW);
    await page.goto("/");
    await fillRegistration(page, "pre-ui@example.com");
    await page.locator("#register").getByRole("button").last().click();
    await page.waitForURL("**/thank-you");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("הפרטים נשמרו");
    await expect(page.getByTestId("access-details")).toHaveCount(0);
    await expect(page.getByTestId("portal-password")).toHaveCount(0);
    const html = await page.content();
    for (const s of [WA_CODE, "chat.whatsapp.com", PASSWORD, "/portal", "mock-checkout", "סיסמ"]) expect(html, `thank-you contains ${s}`).not.toContain(s);
    const status = await page.request.get("/api/registration/status", { headers: h });
    expect(await status.json()).toEqual({ ok: true, status: "pre_registered" });
  });

  test("API: new and repeat leads get the identical response; no checkout URL", async ({ request }) => {
    const payload = { fullName: "ליד כפול", phone: "0501234567", email: "pre-dup@example.com", consents: { terms: true } };
    const headers = { ...h, origin: ORIGIN };
    const a = await request.post("/api/register", { headers, data: payload });
    const b = await request.post("/api/register", { headers, data: { ...payload, email: "PRE-DUP@example.com" } });
    expect(a.status()).toBe(200);
    expect(await a.json()).toEqual({ ok: true, redirectUrl: "/thank-you" });
    expect(await b.json()).toEqual({ ok: true, redirectUrl: "/thank-you" });
  });

  test("no deadline: still open a year after registrationClosesAt", async ({ request }) => {
    const later = { "x-test-now": "2027-12-01T12:00:00+02:00", origin: ORIGIN };
    const r = await request.post("/api/register", { headers: later, data: { fullName: "ליד מאוחר", phone: "0501234567", email: "pre-late@example.com", consents: { terms: true } } });
    expect(r.status()).toBe(200);
  });

  test("payments are closed: mock checkout, simulate and webhooks are 404", async ({ request }) => {
    expect((await request.get("/mock-checkout?rid=x", { headers: h })).status()).toBe(404);
    const sim = await request.post("/api/payments/mock/simulate", { headers: { ...h, origin: ORIGIN }, form: { rid: "x", outcome: "success" } });
    expect(sim.status()).toBe(404);
    const wh = await request.post("/api/payments/webhook/mock", { headers: h, data: "{}" });
    expect(wh.status()).toBe(404);
    // v1.5: the Grow notification endpoint is closed too, even with the right token in the environment.
    const grow = await request.post("/api/payments/grow/notify/e2eGrowNotifyToken0123456789abcdefXYZ", { headers: h, data: "{}" });
    expect(grow.status()).toBe(404);
  });

  test("portal is closed: every portal URL is 404, even with the password", async ({ request }) => {
    for (const url of ["/api/portal/login", "/api/portal/days", "/api/portal/logout"]) {
      const res = await request.post(url, { headers: { ...h, origin: ORIGIN }, data: { password: PASSWORD } });
      expect(res.status(), url).toBe(404);
    }
    expect((await request.get("/portal", { headers: h })).status()).toBe(404);
  });

  test("public pages never contain the WhatsApp invite", async ({ request }) => {
    for (const url of ["/", "/privacy", "/terms", "/thank-you"]) {
      const body = await (await request.get(url, { headers: h })).text();
      expect(body, url).not.toContain(WA_CODE);
    }
  });
});

import { expect, test } from "@playwright/test";
import { NOW, PASSWORD, fillRegistration, pinTime } from "./helpers";

/**
 * v1.6 — free pre-registration with registration.preRegistration.showWhatsapp = true (demo-prelaunch-wa).
 * The thank-you page shows the WhatsApp group button; portal, password and payments stay closed, and the
 * invite never appears on a public page.
 */
const WA_URL = "https://chat.whatsapp.com/DemoPreWaGroup777?s=cl&p=i";
const WA_CODE = "DemoPreWaGroup777";
const h = { "x-test-now": NOW };
const ORIGIN = "http://localhost:3111";

test.describe("pre-registration + WhatsApp button", () => {
  test("landing: pre-registration form, no WhatsApp invite in the page", async ({ page }) => {
    await pinTime(page, NOW);
    await page.goto("/");
    await expect(page.locator("#register")).toHaveAttribute("data-mode", "pre-registration");
    expect(await page.content()).not.toContain(WA_CODE);
  });

  test("UI: lead → thank-you with the WhatsApp button only (no portal, no password)", async ({ page }) => {
    await pinTime(page, NOW);
    await page.goto("/");
    await fillRegistration(page, "pre-wa-ui@example.com");
    await page.locator("#register").getByRole("button").last().click();
    await page.waitForURL("**/thank-you");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("את בפנים!");
    const wa = page.getByTestId("pre-whatsapp").locator("a");
    await expect(wa).toHaveAttribute("href", WA_URL);
    await expect(wa).toHaveAttribute("target", "_blank");
    await expect(wa).toHaveAttribute("rel", "noopener noreferrer");
    await expect(page.getByTestId("access-details")).toHaveCount(0);
    await expect(page.getByTestId("portal-password")).toHaveCount(0);
    const html = await page.content();
    for (const s of [PASSWORD, "/portal", "mock-checkout", "סיסמ"]) expect(html, `thank-you contains ${s}`).not.toContain(s);
    const status = await page.request.get("/api/registration/status", { headers: h });
    expect(await status.json()).toEqual({ ok: true, status: "pre_registered" });
  });

  test("portal and payments stay closed (404), even with the password", async ({ request }) => {
    for (const url of ["/api/portal/login", "/api/portal/days", "/api/portal/logout"]) {
      const res = await request.post(url, { headers: { ...h, origin: ORIGIN }, data: { password: PASSWORD } });
      expect(res.status(), url).toBe(404);
    }
    expect((await request.get("/portal", { headers: h })).status()).toBe(404);
    expect((await request.get("/mock-checkout?rid=x", { headers: h })).status()).toBe(404);
  });

  test("a thank-you without a receipt never shows the invite; neither do other public pages", async ({ request }) => {
    for (const url of ["/", "/privacy", "/terms", "/thank-you"]) {
      const body = await (await request.get(url, { headers: h })).text();
      expect(body, url).not.toContain(WA_CODE);
    }
  });
});

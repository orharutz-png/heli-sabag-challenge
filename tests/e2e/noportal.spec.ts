import { expect, test } from "@playwright/test";
import { NOW, pinTime } from "./helpers";

/**
 * v1.3 — a challenge WITHOUT a portal (demo-noportal: portalEnabled: false, no PORTAL_PASSWORD on the server).
 * Registration still works end to end; the thank-you page leads to WhatsApp only; every portal URL is a 404.
 */
const WHATSAPP = "https://chat.whatsapp.com/DemoNoPortal123?s=cl&p=i&mlu=4&ilr=4&iam=2";
const PORTAL_URLS = ["/portal", "/portal/anything", "/api/portal/login", "/api/portal/logout", "/api/portal/days", "/api/portal/files/day-1/checklist"];
const h = { "x-test-now": NOW };

async function register(page: import("@playwright/test").Page, email: string) {
  await pinTime(page, NOW);
  await page.goto("/");
  await page.getByLabel("שם מלא").fill("משתתפת בלי פורטל");
  await page.getByLabel("טלפון").fill("050-1234567");
  await page.getByLabel("אימייל").fill(email);
  await page.getByText("קראתי ואני מסכים/ה").click();
  await page.locator("#register").getByRole("button").last().click();
  await page.waitForURL("**/thank-you");
}

test.describe("portal disabled", () => {
  test("register → thank-you: WhatsApp is the action, no portal link, no password anywhere", async ({ page }) => {
    await register(page, "noportal-1@example.com");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("ההרשמה הושלמה!");
    const cta = page.getByRole("link", { name: "הצטרפות לקבוצת ה-WhatsApp" });
    await expect(cta).toBeVisible();
    await expect(cta).toHaveAttribute("href", WHATSAPP);
    await expect(cta).toHaveAttribute("target", "_blank");
    await expect(cta).toHaveAttribute("rel", "noopener noreferrer");
    await expect(page.getByTestId("access-details").locator(".ty-step")).toHaveCount(2); // WhatsApp + next step
    await expect(page.getByTestId("portal-password")).toHaveCount(0);
    await expect(page.locator('a[href="/portal"], a[href^="/portal/"]')).toHaveCount(0);
    const html = await page.content();
    for (const s of ["סיסמ", "/portal", "e2e-portal-password", "כניסה לפורטל"]) expect(html, `thank-you contains "${s}"`).not.toContain(s);
  });

  test("thank-you HTML (incl. RSC payload) from the server never mentions the portal", async ({ page }) => {
    await register(page, "noportal-2@example.com");
    const res = await page.request.get("/thank-you", { headers: h });
    expect(res.status()).toBe(200);
    const body = await res.text();
    expect(body).toContain(WHATSAPP.replace(/&/g, "&amp;"));
    expect(body).not.toContain("/portal");
    expect(body).not.toContain("portal-password");
  });

  test("every portal URL answers 404 for every method, also without a session", async ({ request }) => {
    for (const url of PORTAL_URLS) {
      for (const method of ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"] as const) {
        const res = await request.fetch(url, { method, headers: { ...h, origin: "http://localhost:3107", "content-type": "application/json" }, data: method === "GET" || method === "HEAD" ? undefined : '{"password":"x"}', maxRedirects: 0 });
        expect(res.status(), `${method} ${url}`).toBe(404);
        if (method !== "HEAD") {
          const text = await res.text();
          expect(text, `${method} ${url} body`).not.toMatch(/portal_closed|wrong_password|login_required|day-1|נעול/);
        }
      }
    }
  });

  test("GET /portal renders the site's 404 page, with no login form", async ({ page }) => {
    await pinTime(page, NOW);
    const res = await page.goto("/portal");
    expect(res?.status()).toBe(404);
    await expect(page.locator('input[type="password"]')).toHaveCount(0);
  });

  test("landing and legal pages link nowhere into a portal", async ({ request }) => {
    for (const url of ["/", "/privacy", "/terms"]) {
      const body = await (await request.get(url, { headers: h })).text();
      expect(body, url).not.toMatch(/href="\/portal/);
    }
  });

  test("registration API and duplicate handling are unchanged", async ({ request }) => {
    const payload = { fullName: "כפולה בלי פורטל", phone: "0501234567", email: "noportal-dup@example.com", consents: { terms: true } };
    const headers = { ...h, origin: "http://localhost:3107" };
    const a = await request.post("/api/register", { headers, data: payload });
    const b = await request.post("/api/register", { headers, data: payload });
    expect(a.status()).toBe(200);
    expect(b.status()).toBe(200);
    const [ja, jb] = [await a.json(), await b.json()];
    expect(Object.keys(ja).sort()).toEqual(Object.keys(jb).sort()); // same shape: no "already registered" disclosure
    expect(ja).toEqual({ ok: true, redirectUrl: "/thank-you" });
    expect(jb).toEqual(ja);
  });
});

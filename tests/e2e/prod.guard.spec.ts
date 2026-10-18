import { expect, test } from "@playwright/test";

/** Server started with APP_ENV=production but still pointing at mocks: everything risky must refuse. */
test.describe("production guards", () => {
  test("no test banner, mock sheet refused, nothing pretends to work", async ({ page, request }) => {
    await page.goto("/");
    await expect(page.getByText("לא אתר חי")).toHaveCount(0);
    const r = await request.post("/api/register", { data: { fullName: "בדיקה", phone: "0501234567", email: "p@example.com", consents: { terms: true } } });
    expect(r.status()).toBe(503);
    expect((await r.json()).code).toBe("setup_blocked");
  });

  test("mock checkout and mock payment simulator do not exist", async ({ page, request }) => {
    expect((await page.goto("/mock-checkout?rid=x"))?.status()).toBe(404);
    expect((await request.post("/api/payments/mock/simulate", { form: { rid: "x", outcome: "success" } })).status()).toBe(404);
    expect((await request.post("/api/payments/webhook/mock", { data: {} })).status()).toBe(404);
  });

  test("the x-test-now clock override is ignored", async ({ request }) => {
    expect((await request.post("/api/portal/login", { data: { password: "prod-guard-password" } })).ok()).toBeTruthy();
    // If the header were honoured, 2026-01-01 would lock every day. Real time is after day 1 opened.
    const j = await (await request.get("/api/portal/days", { headers: { "x-test-now": "2026-01-01T00:00:00Z" } })).json();
    expect(j.days[0].status).toBe("open");
    expect(Date.parse(j.serverNow)).toBeGreaterThan(Date.parse("2026-10-01T00:00:00Z"));
  });

  test("search engines are allowed only in production (no noindex here)", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator('meta[name="robots"]')).toHaveCount(0);
  });
});

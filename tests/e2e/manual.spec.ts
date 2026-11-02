import { expect, test } from "@playwright/test";
import { expectNoAccess, fillRegistration, NOW, pinTime } from "./helpers";

test.describe("paid challenge, manual verification", () => {
  test.beforeEach(async ({ page }) => pinTime(page, NOW));

  test("lead saved → external payment page → waiting message only", async ({ page }) => {
    // Don't actually leave to the external site in tests.
    await page.route("https://example.com/**", (r) => r.fulfill({ status: 200, body: "external payment page (stub)" }));
    await page.goto("/");
    await fillRegistration(page, "manual@example.com");
    await page.getByRole("button", { name: "המשך לתשלום" }).click();
    await expect(page).toHaveURL("https://example.com/demo-payment-page");

    await page.goto("/thank-you");
    await expect(page.getByRole("heading", { name: "קיבלנו את הפרטים" })).toBeVisible();
    await expectNoAccess(page);
    await expect(page.getByRole("link", { name: /WhatsApp/ })).toHaveCount(0);
    await page.screenshot({ path: "test-results/screens/manual-pending-desktop.png", fullPage: true });
  });

  test("the mock checkout does not exist for this provider", async ({ page }) => {
    const r = await page.goto("/mock-checkout?rid=x");
    expect(r?.status()).toBe(404);
  });

  test("v1.5 Grow notification: wrong token/method → 404; real one links the lead but grants no access", async ({ page, request }) => {
    const TOKEN = "e2eGrowNotifyToken0123456789abcdefXYZ";
    expect((await request.post("/api/payments/grow/notify/wrongtoken0123456789abcdefXYZabcd", { data: {} })).status()).toBe(404);
    expect((await request.get(`/api/payments/grow/notify/${TOKEN}`)).status()).toBe(404);

    await page.route("https://example.com/**", (r) => r.fulfill({ status: 200, body: "external payment page (stub)" }));
    await page.goto("/");
    await fillRegistration(page, "grow-e2e@example.com");
    await page.getByRole("button", { name: "המשך לתשלום" }).click();
    await expect(page).toHaveURL("https://example.com/demo-payment-page");

    const price = 197;
    const body = {
      err: "",
      status: "1",
      data: { status: "שולם", statusCode: "2", sum: String(price), transactionId: "e2e-1", paymentLinkProcessId: "12128", fullName: "משתתפת בדיקה", payerPhone: "0501234567", payerEmail: "grow-e2e@example.com" },
    };
    // Locally the request comes from 127.0.0.1, not a Grow address → recorded, registration untouched.
    const r = await request.post(`/api/payments/grow/notify/${TOKEN}`, { data: body });
    expect(r.status()).toBe(200);
    expect(await r.json()).toMatchObject({ ok: true, result: "linked_unverified_source" });
    const again = await request.post(`/api/payments/grow/notify/${TOKEN}`, { data: body });
    expect(await again.json()).toMatchObject({ result: "duplicate" });

    await page.goto("/thank-you");
    await expect(page.getByRole("heading", { name: "קיבלנו את הפרטים" })).toBeVisible();
    await expectNoAccess(page);
    await expect(page.getByRole("link", { name: /WhatsApp/ })).toHaveCount(0);
    const st = await page.request.get("/api/registration/status");
    expect(await st.json()).toMatchObject({ status: "pending_manual_verification" });
  });
});

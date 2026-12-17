import { expect, test } from "@playwright/test";
import { expectNoAccess, fillRegistration, NOW, PASSWORD, pinTime } from "./helpers";

test.describe("paid challenge (mock provider, signed webhook)", () => {
  test.beforeEach(async ({ page }) => pinTime(page, NOW));

  test("successful payment → access only after server verification", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator(".price")).toContainText("197");
    await page.screenshot({ path: "test-results/screens/paid-landing-desktop.png", fullPage: true });
    await fillRegistration(page, "paid-ok@example.com");
    await page.getByRole("button", { name: "המשך לתשלום" }).click();
    await expect(page).toHaveURL(/\/mock-checkout\?rid=/);

    // Before paying: thank-you shows a pending state only.
    await page.goto("/thank-you");
    await expect(page.getByRole("heading", { name: "התשלום בבדיקה" })).toBeVisible();
    await expectNoAccess(page);
    await page.goBack();

    await page.getByRole("button", { name: "תשלום מוצלח" }).click();
    await expect(page).toHaveURL(/\/thank-you$/);
    await expect(page.getByTestId("portal-password")).toHaveText(PASSWORD);
    // Regression (fix v1.9.0, 17.12.2026): a real customer on a client site missed her access code
    // entirely because the WhatsApp button rendered first and was the only thing she noticed. Access
    // code + portal entry must render BEFORE the WhatsApp link, not after it — this is the actual fix,
    // so pin the DOM order directly (see AccessDetails.tsx for the full story).
    const order = await page.locator(".access > *").evaluateAll((els) => els.map((el) => el.className));
    const codeIdx = order.findIndex((c) => c.includes("secret"));
    const portalIdx = order.findIndex((c) => c.includes("btn-primary"));
    const whatsappIdx = order.findIndex((c) => c.includes("btn-whatsapp"));
    expect(codeIdx).toBeGreaterThanOrEqual(0);
    expect(portalIdx).toBeGreaterThan(codeIdx);
    expect(whatsappIdx).toBeGreaterThan(portalIdx);
    await page.screenshot({ path: "test-results/screens/paid-thank-you-desktop.png", fullPage: true });
  });

  test("failed payment → failure message, no access", async ({ page }) => {
    await page.goto("/");
    await fillRegistration(page, "paid-fail@example.com");
    await page.getByRole("button", { name: "המשך לתשלום" }).click();
    await page.getByRole("button", { name: "תשלום נכשל" }).click();
    await expect(page.getByRole("heading", { name: "התשלום לא הושלם" })).toBeVisible();
    await expectNoAccess(page);
  });

  test("abandoned checkout and fake success URLs never unlock access", async ({ page }) => {
    await page.goto("/");
    await fillRegistration(page, "paid-abandon@example.com");
    await page.getByRole("button", { name: "המשך לתשלום" }).click();
    await page.getByRole("link", { name: "נטישת קופה" }).click();
    await expectNoAccess(page);
    await page.goto("/thank-you?success=true&status=paid&transaction=fake");
    await expectNoAccess(page);
  });

  test("forged webhook is rejected", async ({ request }) => {
    const r = await request.post("/api/payments/webhook/mock", {
      headers: { "x-mock-signature": `t=${Math.floor(Date.parse(NOW) / 1000)},v1=${"0".repeat(64)}`, "x-test-now": NOW },
      data: { eventId: "e", type: "payment.succeeded", registrationId: "x", amount: 197, currency: "ILS", transactionId: "t" },
    });
    expect(r.status()).toBe(401);
  });

  test("unknown providers have no webhook endpoint", async ({ request }) => {
    expect((await request.post("/api/payments/webhook/stripe", { data: {} })).status()).toBe(404);
  });

  test("v1.5: the Grow notification endpoint does not exist for an automatic provider", async ({ request }) => {
    const r = await request.post("/api/payments/grow/notify/e2eGrowNotifyToken0123456789abcdefXYZ", { data: "{}" });
    expect(r.status()).toBe(404);
  });

  test("v1.6: no admin desk without a purchase-desk config (404 even with ADMIN_ACCOUNTS set)", async ({ request }) => {
    expect((await request.get("/admin")).status()).toBe(404);
    expect((await request.post("/api/admin/login", { form: { name: "or", password: "e2e-owner-password" } })).status()).toBe(404);
    expect((await request.post("/api/admin/simulate", { form: { phone: "0500000000" } })).status()).toBe(404);
    expect((await request.post("/api/admin/notify-retry")).status()).toBe(404);
    expect((await request.get("/access/11111111-2222-3333-4444-555555555555.AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA")).status()).toBe(200);
  });
});

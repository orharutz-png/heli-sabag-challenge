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
});

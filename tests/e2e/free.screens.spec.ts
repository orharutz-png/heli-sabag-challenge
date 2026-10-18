import { devices, test } from "@playwright/test";
import { fillRegistration, NOW, pinTime } from "./helpers";

// Visual review screenshots of the three main pages — desktop and mobile. Not assertions.
for (const [label, device] of [["desktop", { viewport: { width: 1280, height: 900 } }], ["mobile", devices["iPhone 13"]]] as const) {
  test(`screenshots ${label}`, async ({ browser }) => {
    const ctx = await browser.newContext({ ...device, locale: "he-IL", baseURL: "http://localhost:3100" });
    const page = await ctx.newPage();
    await pinTime(page, NOW);
    await page.goto("/");
    await page.screenshot({ path: `test-results/preview/1-landing-${label}.png`, fullPage: true });
    await fillRegistration(page, `preview-${label}@example.com`);
    await page.getByRole("button", { name: "הרשמה לאתגר" }).click();
    await page.waitForURL(/thank-you/);
    await page.screenshot({ path: `test-results/preview/2-thank-you-${label}.png`, fullPage: true });
    await page.getByRole("link", { name: "כניסה לפורטל האתגר" }).click();
    await page.getByLabel("סיסמה").fill("e2e-portal-password");
    await page.getByRole("button", { name: "כניסה" }).click();
    await page.getByTestId("day-day-1").waitFor();
    await page.screenshot({ path: `test-results/preview/3-portal-${label}.png`, fullPage: true });
    await ctx.close();
  });
}

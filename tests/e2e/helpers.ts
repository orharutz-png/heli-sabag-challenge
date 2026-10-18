import { expect, type Page } from "@playwright/test";

export const PASSWORD = "e2e-portal-password";
/** Jerusalem local → ISO (UTC). Summer (UTC+3) until Oct 25 2026, then UTC+2. */
export const at = (iso: string) => new Date(iso).toISOString();
export const NOW = at("2026-10-18T12:00:00+03:00");

export async function pinTime(page: Page, iso: string) {
  await page.setExtraHTTPHeaders({ "x-test-now": iso });
}

export async function fillRegistration(page: Page, email: string) {
  await page.getByLabel("שם מלא").fill("משתתפת בדיקה");
  await page.getByLabel("טלפון").fill("050-1234567");
  await page.getByLabel("אימייל").fill(email);
  await page.getByText("קראתי ואני מסכים/ה").click();
}

export async function expectNoAccess(page: Page) {
  await expect(page.getByTestId("access-details")).toHaveCount(0);
  expect(await page.content()).not.toContain(PASSWORD);
}

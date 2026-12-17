import { expect, test } from "@playwright/test";
import { at, PASSWORD, pinTime } from "./helpers";

/** v1.1 platform features against the demo-blocks profile (dates unconfirmed, WhatsApp pending). */
const NOW = at("2026-10-20T12:00:00+03:00");

async function register(page: import("@playwright/test").Page, email: string) {
  await page.goto("/");
  await page.locator("#fullName").fill("משתתפת בדיקה");
  await page.locator("#phone").fill("050-1234567");
  await page.locator("#email").fill(email);
  await page.getByText("קראתי ואני מסכים/ה").click();
  await page.locator("#register button[type=submit]").click();
}

test.describe("v1.1 platform features", () => {
  test.beforeEach(async ({ page }) => pinTime(page, NOW));

  test("landing: no dates published, field placeholders and custom messages", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator(".hero-meta")).not.toContainText("מתחילים");
    await expect(page.locator(".hero-meta")).not.toContainText("ההרשמה נסגרת");
    await expect(page.locator(".schedule .when").first()).toHaveText("יום פתוח עם תרגילים.");
    await expect(page.locator("#fullName")).toHaveAttribute("placeholder", "איך קוראים לך?");
    await page.locator("#fullName").fill("א");
    await page.locator("#phone").fill("12");
    await page.locator("#email").fill("nope");
    await page.locator("#register button[type=submit]").click();
    await expect(page.getByText("PHONE-MSG: המספר לא תקין")).toBeVisible();
    await expect(page.getByText("EMAIL-MSG: המייל לא תקין")).toBeVisible();
    await expect(page).toHaveURL(/\/$/);
  });

  test("thank-you: success shown only after save, steps, neutral WhatsApp pending; a repeat looks identical", async ({ page, context }) => {
    await register(page, "blocks-e2e@example.com");
    await expect(page.getByTestId("registration-success")).toHaveText("SUCCESS-MSG: את בפנים!");
    await expect(page).toHaveURL(/\/thank-you$/);
    await expect(page.getByTestId("whatsapp-pending")).toHaveText("הקבוצה תיפתח בקרוב.");
    await expect(page.getByRole("link", { name: "הצטרפות לקבוצת ה-WhatsApp" })).toHaveCount(0);
    await expect(page.locator(".ty-step")).toHaveCount(3);
    // Regression (fix v1.9.0, 17.12.2026): portal/access-code step must render before the WhatsApp step in
    // the step-list layout too — same ordering fix as the plain layout (see AccessDetails.tsx).
    const stepTexts = await page.locator(".ty-step").allInnerTexts();
    expect(stepTexts[0]).toContain("שלב פורטל.");
    expect(stepTexts[1]).toContain("שלב וואטסאפ.");
    expect(stepTexts[2]).toContain("מה עכשיו");
    await expect(page.getByText("נתראה בקרוב.")).toBeVisible();
    await expect(page.getByTestId("portal-password")).toHaveText(PASSWORD);
    const firstView = await page.locator("main").innerText();

    // Same email from a fresh browser: no new row, and the page is identical (no "already registered" signal)
    await context.clearCookies();
    await register(page, "BLOCKS-e2e@example.com");
    await expect(page).toHaveURL(/\/thank-you$/);
    expect(await page.locator("main").innerText()).toBe(firstView);
  });

  test("portal: ordered blocks, video placeholder, locked day hides date and exercise", async ({ page }) => {
    await page.goto("/portal");
    await page.getByLabel("סיסמה").fill(PASSWORD);
    await page.getByRole("button", { name: "כניסה" }).click();
    const d1 = page.getByTestId("day-day-1");
    await expect(d1).toHaveAttribute("data-status", "open");
    await expect(d1.getByTestId("video-placeholder")).toContainText("הסרטון יעלה כאן בקרוב");
    await expect(d1.locator("iframe")).toHaveCount(0);
    const order = await d1.locator(".day-body > *").evaluateAll((els) => els.map((e) => e.className || e.tagName));
    expect(order[0]).toContain("day-text");
    expect(order[1]).toContain("video-placeholder");
    expect(order[order.length - 1]).toContain("tone-teaser");
    await expect(page.getByTestId("day-day-2")).toHaveAttribute("data-status", "locked");
    await expect(page.getByTestId("day-day-2")).toContainText("מועד הפתיחה יעודכן");
    const html = await page.content();
    for (const s of ["SECRET-BLOCKS-DAY2-TEXT", "SECRET-BLOCKS-EXERCISE", "SECRET-BLOCKS-QUESTION"]) expect(html).not.toContain(s);
    const api = await (await page.request.get("/api/portal/days")).text();
    for (const s of ["SECRET-BLOCKS", "2026-12-30"]) expect(api).not.toContain(s);
  });

  test("exercises: answers persist in this browser only, script preview, checklist, download", async ({ page, browser }) => {
    await page.goto("/portal");
    await page.getByLabel("סיסמה").fill(PASSWORD);
    await page.getByRole("button", { name: "כניסה" }).click();

    const q = page.getByTestId("exercise-compass");
    await expect(q.getByTestId("local-save-notice")).toContainText("רק בדפדפן הזה");
    await q.getByLabel("שאלה ראשונה?").fill("תשובה פרטית 1");
    await expect(q.getByTestId("save-status")).toHaveText("נשמר בדפדפן הזה");

    const s = page.getByTestId("exercise-script");
    await s.getByLabel("הוק").fill("משפט פתיחה");
    await s.getByLabel("פתרון").fill("התובנה");
    await expect(s.getByTestId("script-preview")).toHaveText("משפט פתיחה\n\nהתובנה");

    const c = page.getByTestId("exercise-shoot");
    await c.getByLabel("אור").check();

    const [dl] = await Promise.all([page.waitForEvent("download"), s.getByRole("button", { name: "הורדת עותק" }).click()]);
    expect(dl.suggestedFilename()).toBe("day-1-script.txt");
    const body = (await import("node:fs")).readFileSync(await dl.path(), "utf8");
    expect(body).toContain("מחולל תסריט");
    expect(body).toContain("משפט פתיחה");

    // Nothing was sent to the server: answers are only in localStorage
    const stored = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("cf_ex:")));
    expect(stored.sort()).toEqual(["cf_ex:v1:demo-blocks:2026-11-blocks:day-1:compass", "cf_ex:v1:demo-blocks:2026-11-blocks:day-1:script", "cf_ex:v1:demo-blocks:2026-11-blocks:day-1:shoot"]);

    await page.reload();
    await expect(page.getByTestId("exercise-compass").getByLabel("שאלה ראשונה?")).toHaveValue("תשובה פרטית 1");
    await expect(page.getByTestId("exercise-shoot").getByLabel("אור")).toBeChecked();
    await page.screenshot({ path: "test-results/screens/blocks-portal-mobile.png", fullPage: true });

    // Another participant (separate browser profile) sees none of it
    const other = await browser.newContext();
    const p2 = await other.newPage();
    await p2.setExtraHTTPHeaders({ "x-test-now": NOW });
    await p2.goto(page.url());
    await p2.getByLabel("סיסמה").fill(PASSWORD);
    await p2.getByRole("button", { name: "כניסה" }).click();
    await expect(p2.getByTestId("exercise-compass").getByLabel("שאלה ראשונה?")).toHaveValue("");
    await other.close();
  });
});

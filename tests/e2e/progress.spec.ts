import { expect, test, type Page } from "@playwright/test";
import { at, NOW, PASSWORD, pinTime } from "./helpers";

/**
 * v1.2 portal features against demo-progress (accordion + done button + meter ON).
 * At NOW (2026-10-18 12:00): day-1 and day-2 are open, day-3..5 locked. Day 3 opens 2026-10-19 20:00.
 */
const SCOPE = "demo-progress:2026-10-progress";
const DAY3_OPEN = at("2026-10-19T20:00:00+03:00");

async function login(page: Page, now = NOW) {
  await pinTime(page, now);
  await page.goto("/portal");
  if (await page.getByLabel("סיסמה").count()) {
    await page.getByLabel("סיסמה").fill(PASSWORD);
    await page.getByRole("button", { name: "כניסה" }).click();
  }
  await expect(page.getByTestId("day-day-1")).toBeVisible();
}
const details = (page: Page, id: string) => page.locator(`details[data-day-id="${id}"]`);
const isOpen = (page: Page, id: string) => details(page, id).evaluate((d: HTMLDetailsElement) => d.open);

test.describe("v1.2 accordion", () => {
  test("latest unlocked day open by default; locked days stay closed cards without content", async ({ page }) => {
    await login(page);
    expect(await isOpen(page, "day-2")).toBe(true);
    expect(await isOpen(page, "day-1")).toBe(false);
    for (const id of ["day-3", "day-4", "day-5"]) {
      await expect(page.getByTestId(`day-${id}`)).toHaveAttribute("data-status", "locked");
      await expect(details(page, id)).toHaveCount(0);
      await expect(page.getByTestId(`day-done-${id}`)).toHaveCount(0);
    }
    expect(await page.content()).not.toContain("SECRET-DAY3-TASK");
  });

  test("any unlocked day opens and closes by click and keyboard; the choice survives reload and a server refresh", async ({ page }) => {
    // Browser clock = pinned server time, so the platform's unlock re-check (router.refresh) is due at day 3's unlock.
    await page.clock.install({ time: new Date(NOW) });
    await login(page);
    const s1 = details(page, "day-1").locator("summary");
    await s1.click();
    expect(await isOpen(page, "day-1")).toBe(true);
    await details(page, "day-2").locator("summary").focus();
    await page.keyboard.press("Enter");
    expect(await isOpen(page, "day-2")).toBe(false);
    await page.keyboard.press(" ");
    expect(await isOpen(page, "day-2")).toBe(true);
    await page.keyboard.press(" ");
    expect(await isOpen(page, "day-2")).toBe(false);

    // the platform re-asks the server (router.refresh) when the next unlock is due — the user's choice must survive it
    const refreshed = page.waitForRequest((r) => r.headers()["rsc"] === "1", { timeout: 15_000 });
    await page.clock.fastForward("34:00:00");
    await refreshed;
    await page.waitForTimeout(500);
    expect(await isOpen(page, "day-1")).toBe(true);
    expect(await isOpen(page, "day-2")).toBe(false);

    await page.reload();
    await expect(page.getByTestId("day-day-1")).toBeVisible();
    await expect.poll(() => isOpen(page, "day-1")).toBe(true);
    expect(await isOpen(page, "day-2")).toBe(false);
  });

  test("when a NEW day unlocks, it becomes the relevant default again (server-enforced unlock unchanged)", async ({ page }) => {
    await login(page);
    await details(page, "day-1").locator("summary").click(); // user choice: day-1 + day-2 open
    await login(page, DAY3_OPEN);
    await expect(page.getByTestId("day-day-3")).toHaveAttribute("data-status", "open");
    await expect.poll(() => isOpen(page, "day-3")).toBe(true);
    expect(await isOpen(page, "day-1")).toBe(false);
    expect(await isOpen(page, "day-2")).toBe(false);
    await expect(page.getByTestId("day-day-4")).toHaveAttribute("data-status", "locked");
  });
});

test.describe("v1.2 progress", () => {
  test("done button at the END of each open day; meter counts only manual marks; undo and reset", async ({ page }) => {
    await login(page);
    const meter = page.getByTestId("progress-meter");
    await expect(meter.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "0");
    await expect(meter).toContainText("0 מתוך 5 ימים הושלמו");
    await expect(page.locator("[data-testid^=day-done-day-]")).toHaveCount(2); // only open days

    // last element of the day body
    const lastIsDone = await details(page, "day-2").locator(".day-body > *").last().getAttribute("data-testid");
    expect(lastIsDone).toBe("day-done-day-2");

    // opening a day / watching does not count
    await details(page, "day-1").locator("summary").click();
    await expect(meter).toContainText("0 מתוך 5");

    const b2 = page.getByTestId("day-done-day-2").getByRole("button");
    await expect(b2).toHaveAttribute("aria-pressed", "false");
    await b2.click();
    await expect(b2).toHaveAttribute("aria-pressed", "true");
    await expect(meter).toContainText("1 מתוך 5");
    await expect(meter.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "1");
    // mark visible in the header even when collapsed
    await details(page, "day-2").locator("summary").click();
    expect(await isOpen(page, "day-2")).toBe(false);
    await expect(page.getByTestId("day-done-mark-day-2")).toBeVisible();

    // persists after reload
    await page.reload();
    await expect(meter).toContainText("1 מתוך 5");

    // undo
    await details(page, "day-2").locator("summary").click();
    await page.getByTestId("day-done-day-2").getByRole("button").click();
    await expect(meter).toContainText("0 מתוך 5");

    // reset is two-step and clears only this client+cohort key
    await page.getByTestId("day-done-day-1").getByRole("button").click();
    await expect(meter).toContainText("1 מתוך 5");
    await meter.getByRole("button", { name: "איפוס ההתקדמות" }).click();
    await meter.getByRole("button", { name: "ביטול" }).click();
    await expect(meter).toContainText("1 מתוך 5");
    await meter.getByRole("button", { name: "איפוס ההתקדמות" }).click();
    await meter.getByRole("button", { name: "כן, לאפס" }).click();
    await expect(meter).toContainText("0 מתוך 5");
  });

  test("browser only: namespaced keys, nothing sent to the server, other browsers see nothing", async ({ page, browser }) => {
    await login(page);
    const posts: string[] = [];
    page.on("request", (r) => r.method() !== "GET" && posts.push(r.url()));
    await details(page, "day-1").locator("summary").click();
    await page.getByTestId("day-done-day-1").getByRole("button").click();
    await page.waitForTimeout(300);
    expect(posts).toEqual([]);
    const keys = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("cf_")).sort());
    expect(keys).toEqual([`cf_accordion:v1:${SCOPE}`, `cf_progress:v1:${SCOPE}`]);
    const stored = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)!), `cf_progress:v1:${SCOPE}`);
    expect(stored.done).toEqual(["day-1"]);
    // the same key format for another client/cohort is a different key
    await page.evaluate(() => localStorage.setItem("cf_progress:v1:other-client:2026-10:x", JSON.stringify({ v: 1, done: ["day-2"] })));
    await page.reload();
    await expect(page.getByTestId("progress-meter")).toContainText("1 מתוך 5");

    const other = await browser.newContext();
    const p2 = await other.newPage();
    await login(p2);
    await expect(p2.getByTestId("progress-meter")).toContainText("0 מתוך 5");
    await other.close();
  });

  test("mobile 360: no horizontal scroll, tap targets ≥ 44px", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await login(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    for (const loc of [details(page, "day-1").locator("summary"), page.getByTestId("day-done-day-2").getByRole("button")]) {
      const box = await loc.boundingBox();
      expect(box!.height).toBeGreaterThanOrEqual(44);
    }
    await page.screenshot({ path: "test-results/screens/progress-portal-mobile.png", fullPage: true });
  });
});

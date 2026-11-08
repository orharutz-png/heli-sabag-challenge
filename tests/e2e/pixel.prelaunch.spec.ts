import { expect, test } from "@playwright/test";
import { NOW, pinTime } from "./helpers";
import { acceptConsent, expectNoPersonalData, fbCalls, stubPixel, tracks } from "./pixel.helpers";

const NAME = "משתתפת פיקסל";
const PHONE_DIGITS = "0507654321";

async function preRegister(page: import("@playwright/test").Page, email: string) {
  await page.getByLabel("שם מלא").fill(NAME);
  await page.getByLabel("טלפון").fill("050-7654321");
  await page.getByLabel("אימייל").fill(email);
  await page.getByText("קראתי ואני מסכים/ה").click();
  await page.getByRole("button", { name: "עדכנו אותי כשההרשמה נפתחת" }).click();
  await expect(page).toHaveURL(/\/thank-you$/);
}

test.describe("v1.5.1 Meta Pixel — pre-registration", () => {
  test.beforeEach(async ({ page }) => pinTime(page, NOW));

  test("nothing loads before consent; declining keeps it off", async ({ page }) => {
    const { loads } = await stubPixel(page);
    await page.goto("/");
    await expect(page.getByRole("dialog", { name: "הסכמה לכלי מדידה" })).toBeVisible();
    await page.waitForTimeout(500);
    expect(loads).toHaveLength(0);
    expect(await page.evaluate(() => typeof (window as unknown as { fbq?: unknown }).fbq)).toBe("undefined");
    await page.getByRole("button", { name: "דחייה" }).click();
    await page.reload();
    await page.waitForTimeout(500);
    expect(loads).toHaveLength(0);
    await expect(page.getByRole("dialog", { name: "הסכמה לכלי מדידה" })).toHaveCount(0);
  });

  test("after consent: autoConfig off, init, one PageView; Lead once after the server saved; never InitiateCheckout", async ({ page, context }) => {
    await stubPixel(page);
    await page.goto("/?utm_source=meta&utm_campaign=launch&fbclid=abc");
    await acceptConsent(page);
    await expect.poll(async () => tracks(await fbCalls(page), "PageView").length).toBe(1);
    let calls = await fbCalls(page);
    expect(calls[0]!.args).toEqual(["set", "autoConfig", false, "100000000000002"]);
    expect(calls[1]!.args).toEqual(["init", "100000000000002"]);
    expect(calls[1]!.url).toContain("utm_source=meta");

    const email = `pixel-pre-${Date.now()}@example.com`;
    await preRegister(page, email);
    await expect.poll(async () => tracks(await fbCalls(page), "Lead").length).toBe(1);
    calls = await fbCalls(page);
    const lead = tracks(calls, "Lead")[0]!;
    expect(lead.args[2]).toEqual({});
    expect((lead.args[3] as { eventID: string }).eventID).toMatch(/^[0-9a-f-]{36}$/);
    expect(tracks(calls, "InitiateCheckout")).toHaveLength(0);
    expect(tracks(calls, "CompleteRegistration")).toHaveLength(0);

    // Refresh, back + forward, a new tab: no second Lead.
    await page.reload();
    await page.goBack();
    await page.goForward();
    const tab = await context.newPage();
    await stubPixel(tab);
    await pinTime(tab, NOW);
    await tab.goto("/thank-you");
    await tab.waitForTimeout(800);
    expect(tracks(await fbCalls(tab), "Lead")).toHaveLength(1);
    await page.waitForTimeout(800);
    calls = await fbCalls(page);
    expect(tracks(calls, "Lead")).toHaveLength(1);

    // A DIFFERENT person registering from the same browser is a new registration → a second, separate Lead.
    const firstLeadId = (lead.args[3] as { eventID: string }).eventID;
    await page.goto("/");
    await preRegister(page, `pixel-second-${Date.now()}@example.com`);
    await expect.poll(async () => tracks(await fbCalls(page), "Lead").length).toBe(2);
    const ids = tracks(await fbCalls(page), "Lead").map((c) => (c.args[3] as { eventID: string }).eventID);
    expect(new Set(ids).size).toBe(2);
    expect(ids[0]).toBe(firstLeadId);
    await page.reload();
    await page.waitForTimeout(800);
    expect(tracks(await fbCalls(page), "Lead")).toHaveLength(2);

    // Registering again with the FIRST email returns that same registration → no new Lead.
    await page.goto("/");
    await preRegister(page, email);
    await page.waitForTimeout(800);
    calls = await fbCalls(page);
    expect(tracks(calls, "Lead")).toHaveLength(2);
    expectNoPersonalData(calls, [email, NAME, PHONE_DIGITS, "050-7654321"]);
  });

  test("Lead waits for consent and is sent once after it; foreign query parameters never reach Meta", async ({ page }) => {
    await stubPixel(page);
    await page.goto("/");
    const email = `pixel-late-${Date.now()}@example.com`;
    await preRegister(page, email);
    await page.waitForTimeout(500);
    expect(await fbCalls(page)).toHaveLength(0);

    // Back from a (hypothetical) external page with personal data in the URL.
    await page.goto(`/thank-you?email=${encodeURIComponent(email)}&phone=${PHONE_DIGITS}&utm_source=meta`);
    await acceptConsent(page);
    await expect.poll(async () => tracks(await fbCalls(page), "Lead").length).toBe(1);
    expect(new URL(page.url()).search).toBe("?utm_source=meta");
    const calls = await fbCalls(page);
    for (const c of calls) expect(c.url).not.toMatch(/email=|phone=/);
    expectNoPersonalData(calls, [email, NAME, PHONE_DIGITS]);
  });

  test("the banner links to the privacy policy; consent can be withdrawn there and tags stop", async ({ page }) => {
    const { loads } = await stubPixel(page);
    await page.goto("/");
    await expect(page.getByRole("dialog", { name: "הסכמה לכלי מדידה" }).getByRole("link", { name: "מדיניות הפרטיות" })).toHaveAttribute("href", "/privacy");
    await acceptConsent(page);
    await expect.poll(() => loads.length).toBe(1);
    await page.goto("/privacy");
    await expect(page.getByTestId("consent-settings")).toContainText("אישרת");
    await page.getByRole("button", { name: "ביטול ההסכמה לכלי מדידה" }).click();
    await expect(page.getByTestId("consent-settings")).toContainText("דחית");
    const before = loads.length;
    await page.goto("/");
    await page.waitForTimeout(600);
    expect(loads.length).toBe(before);
  });

  test("v1.6.1: browser blocks storage → 'אישור' still closes the banner and starts the Pixel; Lead is sent once", async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(window, "localStorage", { get() { throw new DOMException("blocked", "SecurityError"); } });
      Object.defineProperty(window, "sessionStorage", { get() { throw new DOMException("blocked", "SecurityError"); } });
    });
    // fbevents.js stub that records into window (storage is unavailable here).
    const stub = `(() => { const f = window.fbq; window.__calls = []; f.callMethod = function () { window.__calls.push(Array.from(arguments)); }; (f.queue || []).forEach((a) => window.__calls.push(a)); f.queue = []; })();`;
    await page.route("https://connect.facebook.net/**", (r) => r.fulfill({ status: 200, contentType: "application/javascript", body: stub }));
    await page.route("https://www.facebook.com/**", (r) => r.abort());
    await page.goto("/");
    await page.getByRole("button", { name: "אישור" }).click();
    await expect(page.getByRole("dialog", { name: "הסכמה לכלי מדידה" })).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => ((window as unknown as { __calls?: unknown[][] }).__calls ?? []).filter((c) => c[0] === "track" && c[1] === "PageView").length)).toBe(1);
  });

  test("v1.6.1: empty submit marks every field and the consent at once; one correct submit then succeeds (no retries)", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "עדכנו אותי כשההרשמה נפתחת" }).click();
    await expect(page.locator("#fullName-err")).toBeVisible();
    await expect(page.locator("#phone-err")).toBeVisible();
    await expect(page.locator("#email-err")).toBeVisible();
    const requiredConsents = await page.locator("form input[type=checkbox][required]").count();
    await expect(page.locator("form .err")).toHaveCount(3 + requiredConsents);
    await expect(page.locator("#fullName")).toBeFocused();
    await expect(page).not.toHaveURL(/thank-you/);
    await preRegister(page, `one-shot-${Date.now()}@example.com`);
  });
});

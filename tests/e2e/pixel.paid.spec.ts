import { expect, test } from "@playwright/test";
import { fillRegistration, NOW, pinTime } from "./helpers";
import { acceptConsent, expectNoPersonalData, fbCalls, stubPixel, tracks } from "./pixel.helpers";

test.describe("v1.5.1 Meta Pixel — paid (mock provider)", () => {
  test.beforeEach(async ({ page }) => pinTime(page, NOW));

  test("InitiateCheckout before the payment page; no tags on checkout; Purchase only after verified payment, once", async ({ page }) => {
    const { loads } = await stubPixel(page);
    await page.goto("/");
    await acceptConsent(page);
    await expect.poll(async () => tracks(await fbCalls(page), "PageView").length).toBe(1);

    const email = `pixel-paid-${Date.now()}@example.com`;
    await fillRegistration(page, email);
    await page.getByRole("button", { name: "המשך לתשלום" }).click();
    await expect(page).toHaveURL(/\/mock-checkout\?rid=/);
    const loadsBeforeCheckout = loads.length;

    let calls = await fbCalls(page);
    const ic = tracks(calls, "InitiateCheckout");
    expect(ic).toHaveLength(1);
    expect(ic[0]!.args[2]).toEqual({ value: 197, currency: "ILS" });
    expect((ic[0]!.args[3] as { eventID: string }).eventID).toMatch(/^ic_[0-9a-f]{32}$/);
    expect(tracks(calls, "Lead")).toHaveLength(0);
    expect(tracks(calls, "Purchase")).toHaveLength(0);

    // The checkout page (registration id in its URL) loads no tag at all.
    await page.waitForTimeout(500);
    expect(loads.length).toBe(loadsBeforeCheckout);
    expect(calls.some((c) => c.url.includes("mock-checkout"))).toBe(false);

    // Pending payment: Lead only, no Purchase.
    await page.goto("/thank-you");
    await expect.poll(async () => tracks(await fbCalls(page), "Lead").length).toBe(1);
    expect(tracks(await fbCalls(page), "Purchase")).toHaveLength(0);

    // Verified (signed webhook in the mock flow) → Purchase once.
    await page.goBack();
    await page.getByRole("button", { name: "תשלום מוצלח" }).click();
    await expect(page).toHaveURL(/\/thank-you$/);
    await expect.poll(async () => tracks(await fbCalls(page), "Purchase").length).toBe(1);
    calls = await fbCalls(page);
    const p = tracks(calls, "Purchase")[0]!;
    expect(p.args[2]).toEqual({ value: 197, currency: "ILS" });
    await page.reload();
    await page.waitForTimeout(800);
    calls = await fbCalls(page);
    expect(tracks(calls, "Purchase")).toHaveLength(1);
    expect(tracks(calls, "Lead")).toHaveLength(1);
    expectNoPersonalData(calls, [email, "משתתפת בדיקה", "0501234567", "050-1234567"]);
  });

  test("a visitor who declined: no InitiateCheckout, no request, checkout still works", async ({ page }) => {
    const { loads } = await stubPixel(page);
    await page.goto("/");
    await page.getByRole("button", { name: "דחייה" }).click();
    await fillRegistration(page, `pixel-declined-${Date.now()}@example.com`);
    await page.getByRole("button", { name: "המשך לתשלום" }).click();
    await expect(page).toHaveURL(/\/mock-checkout\?rid=/);
    expect(loads).toHaveLength(0);
    expect(await fbCalls(page)).toHaveLength(0);
  });
});

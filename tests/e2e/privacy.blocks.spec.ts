import { expect, test, type APIRequestContext, type BrowserContext } from "@playwright/test";
import { at, PASSWORD } from "./helpers";

/**
 * v1.1 privacy regressions (demo-blocks: schedule.datesConfirmed = false).
 *  1. Placeholder dates never reach the browser: no page, no RSC payload, no API.
 *  2. Registration responses never reveal whether an email is already registered.
 */
const BEFORE_DAY2 = at("2026-10-20T12:00:00+03:00");
const AFTER_DAY2 = at("2026-12-30T09:00:00+02:00"); // day-2 opensAt (winter time)

// Every placeholder date in demo-blocks, as ISO (local + UTC) and as Hebrew display text.
const FORBIDDEN = [
  "2026-10-14", "2026-12-30", "2026-12-20", "2026-12-21", "2027-01-15",
  "14 באוקטובר", "30 בדצמבר", "20 בדצמבר", "15 בינואר",
  "הגישה לפורטל פתוחה עד",
];
const expectNoDates = (where: string, text: string) => {
  for (const s of FORBIDDEN) expect(text, `${where} leaks "${s}"`).not.toContain(s);
  // the template's own unlock label is "ייפתח <date>"; client copy may legitimately say "ייפתח" without a date
  expect(text, `${where} leaks an unlock date`).not.toMatch(/ייפתח (יום|\d)/);
};

async function login(ctx: BrowserContext, now: string) {
  const page = await ctx.newPage();
  await page.setExtraHTTPHeaders({ "x-test-now": now });
  await page.goto("/portal");
  await page.getByLabel("סיסמה").fill(PASSWORD);
  await page.getByRole("button", { name: "כניסה" }).click();
  await expect(page.getByTestId("day-day-1")).toBeVisible();
  return page;
}

test.describe("dates unconfirmed: nothing date-like is published", () => {
  test("landing, thank-you, portal (HTML incl. RSC payload) and APIs", async ({ browser, baseURL }) => {
    const ctx = await browser.newContext();
    const req = ctx.request;
    const h = { "x-test-now": BEFORE_DAY2 };

    expectNoDates("landing HTML", await (await req.get("/", { headers: h })).text());

    const reg = await req.post("/api/register", {
      headers: { ...h, origin: baseURL! },
      data: { fullName: "בדיקת תאריכים", phone: "0501234567", email: "dates@example.com", consents: { terms: true }, website: "" },
    });
    expect(reg.ok()).toBe(true);
    expectNoDates("register API", await reg.text());
    expectNoDates("thank-you HTML", await (await req.get("/thank-you", { headers: h })).text());

    const page = await login(ctx, BEFORE_DAY2);
    await expect(page.getByTestId("day-day-2")).toHaveAttribute("data-status", "locked");
    expectNoDates("portal HTML", await page.content());
    expectNoDates("portal raw HTML", await (await req.get("/portal", { headers: h })).text());
    expectNoDates("portal RSC payload", await (await req.get("/portal", { headers: { ...h, RSC: "1" } })).text());
    expectNoDates("days API", await (await req.get("/api/portal/days", { headers: h })).text());
    await ctx.close();
  });

  test("unlocks are still enforced by the server at the real opensAt", async ({ browser }) => {
    const ctx = await browser.newContext();
    const before = await login(ctx, BEFORE_DAY2);
    await expect(before.getByTestId("day-day-2")).toHaveAttribute("data-status", "locked");
    expect(await before.content()).not.toContain("SECRET-BLOCKS-DAY2-TEXT");

    const minuteEarly = await ctx.request.get("/api/portal/days", { headers: { "x-test-now": new Date(Date.parse(AFTER_DAY2) - 60_000).toISOString() } });
    expect(await minuteEarly.text()).not.toContain("SECRET-BLOCKS-DAY2-TEXT");

    // fresh login at the unlock moment (an October session has expired by December)
    const after = await login(await browser.newContext(), AFTER_DAY2);
    await expect(after.getByTestId("day-day-2")).toHaveAttribute("data-status", "open");
    await expect(after.getByTestId("day-day-2")).toContainText("SECRET-BLOCKS-DAY2-TEXT");
    await ctx.close();
  });
});

test.describe("no registration-status enumeration", () => {
  async function signup(req: APIRequestContext, baseURL: string, email: string) {
    const t0 = Date.now();
    const res = await req.post("/api/register", {
      headers: { "x-test-now": BEFORE_DAY2, origin: baseURL },
      data: { fullName: "בדיקת פרטיות", phone: "0501234567", email, consents: { terms: true }, website: "" },
    });
    const elapsed = Date.now() - t0;
    const cookie = res.headers()["set-cookie"] ?? "";
    const token = /cf_reg=([^;]+)/.exec(cookie)?.[1] ?? /=([^;]+)/.exec(cookie)?.[1] ?? "";
    const payload = JSON.parse(Buffer.from(decodeURIComponent(token).split(".")[0]!, "base64url").toString());
    const thankYou = await (await req.get("/thank-you", { headers: { "x-test-now": BEFORE_DAY2 } })).text();
    return { status: res.status(), body: await res.json(), payloadKeys: Object.keys(payload).sort(), mode: payload.m, elapsed, thankYou };
  }
  const visibleText = (html: string) => html.replace(/<script[\s\S]*?<\/script>/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

  test("a registered email and a new email are indistinguishable (status, body, cookie, page, timing floor)", async ({ playwright, baseURL }) => {
    const mk = () => playwright.request.newContext({ baseURL });
    const a = await mk();
    await signup(a, baseURL!, "victim@example.com"); // the "victim" registers first

    const probeKnown = await mk();
    const probeNew = await mk();
    const known = await signup(probeKnown, baseURL!, "VICTIM@example.com");
    const fresh = await signup(probeNew, baseURL!, `never-seen-${Date.now()}@example.com`);

    expect(known.status).toBe(fresh.status);
    expect(known.body).toEqual(fresh.body);
    expect(known.payloadKeys).toEqual(fresh.payloadKeys);
    expect(known.payloadKeys).toEqual(["c", "exp", "k", "m", "rid"]);
    expect(known.mode).toBe(fresh.mode);
    expect(visibleText(known.thankYou)).toBe(visibleText(fresh.thankYou));
    // both paths are padded to the configured minimum (400 ms in E2E)
    expect(known.elapsed).toBeGreaterThanOrEqual(400);
    expect(fresh.elapsed).toBeGreaterThanOrEqual(400);
    await Promise.all([a.dispose(), probeKnown.dispose(), probeNew.dispose()]);
  });

  test("UX: a validation error is not delayed by the timing floor", async ({ playwright, baseURL }) => {
    const req = await playwright.request.newContext({ baseURL });
    const t0 = Date.now();
    const res = await req.post("/api/register", {
      headers: { "x-test-now": BEFORE_DAY2, origin: baseURL! },
      data: { fullName: "בדיקה", phone: "12", email: "not-an-email", consents: { terms: true }, website: "" },
    });
    expect(res.status()).toBe(400);
    expect(Date.now() - t0).toBeLessThan(350); // floor in E2E is 400 ms
    await req.dispose();
  });
});

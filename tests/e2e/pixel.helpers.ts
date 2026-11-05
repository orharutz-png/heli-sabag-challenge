import { expect, type Page } from "@playwright/test";

/**
 * v1.5.1 — Meta Pixel test harness. fbevents.js is replaced by a stub that records every fbq call (and the page
 * URL at the moment of the call) in localStorage, so the calls survive navigations. No request reaches Meta.
 */
export type FbCall = { args: unknown[]; url: string };

const STUB = `(() => {
  const f = window.fbq;
  const rec = (args) => {
    try {
      const all = JSON.parse(localStorage.getItem("__fb_calls") || "[]");
      all.push({ args: Array.from(args), url: location.href });
      localStorage.setItem("__fb_calls", JSON.stringify(all));
    } catch (e) {}
  };
  f.callMethod = function () { rec(arguments); };
  (f.queue || []).forEach((a) => rec(a));
  f.queue = [];
})();`;

export async function stubPixel(page: Page) {
  const loads: string[] = [];
  await page.route("https://connect.facebook.net/**", (r) => {
    loads.push(page.url());
    return r.fulfill({ status: 200, contentType: "application/javascript", body: STUB });
  });
  // Any direct beacon would be a bug in the stubbed setup — fail loudly.
  await page.route("https://www.facebook.com/**", (r) => r.abort());
  return { loads };
}

export async function fbCalls(page: Page): Promise<FbCall[]> {
  return page.evaluate(() => JSON.parse(localStorage.getItem("__fb_calls") || "[]"));
}
export const tracks = (calls: FbCall[], event: string) => calls.filter((c) => c.args[0] === "track" && c.args[1] === event);

export async function acceptConsent(page: Page) {
  await page.getByRole("button", { name: "אישור" }).click();
  await expect(page.getByRole("dialog", { name: "הסכמה לכלי מדידה" })).toHaveCount(0);
}

/** Nothing personal may appear in any argument or in the page URL Meta reads. */
export function expectNoPersonalData(calls: FbCall[], secrets: string[]) {
  const blob = JSON.stringify(calls);
  for (const s of secrets) expect(blob).not.toContain(s);
}

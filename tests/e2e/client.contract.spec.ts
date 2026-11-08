import { expect, test } from "@playwright/test";
import clientConfig from "../../client.config";
import { resolveConfig } from "../../src/config/resolve";
import { formatHebrewDate, formatHebrewDateTime } from "../../src/lib/time";

/**
 * CLIENT LAYER CONTRACT — runs against THIS repo's client/landing with CONFIG_PROFILE=client.
 * Every client landing must pass it unchanged. Uses real server time (no time pinning).
 */
const cfg = resolveConfig(clientConfig);
const now = new Date();
const lockedDays = cfg.days.filter((d) => d.opensAtDate.getTime() > now.getTime());
const registrationOpen = now.getTime() < cfg.resolvedSchedule.registrationClosesAt.getTime();

/** Private strings of locked days (>= 12 chars to avoid matching ordinary words). */
const privateStrings = lockedDays.flatMap((d) => {
  const c = d.content;
  const ex = (c.blocks ?? []).flatMap((b) =>
    b.kind === "text" ? b.paragraphs : b.kind === "exercise" ? [b.exercise.title, ...("questions" in b.exercise ? b.exercise.questions.map((q) => q.label) : []), ...("fields" in b.exercise ? b.exercise.fields.map((f) => f.label) : [])] : [],
  );
  return [...c.intro, ...c.tasks, ...ex, ...c.videos.map((v) => v.url), ...c.files.map((f) => (f.source.type === "external" ? f.source.url : f.source.path))].filter((s) => s.length >= 12);
});

test.describe("client landing contract", () => {
  test("structure: Hebrew RTL, one h1, one registration slot, all CTAs → #register", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(page.locator("html")).toHaveAttribute("lang", "he");
    await expect(page.locator("h1")).toHaveCount(1);
    await expect(page.locator("#register")).toHaveCount(1);
    if (registrationOpen) {
      await expect(page.locator("#register form")).toHaveCount(1);
      for (const id of ["fullName", "phone", "email"]) await expect(page.locator(`#register #${id}`)).toBeVisible();
    }
    const ctas = await page.locator("[data-cta]").evaluateAll((els) => els.map((e) => e.getAttribute("href")));
    for (const href of ctas) expect(href).toBe("#register");
    const formsOutside = await page.locator("form").evaluateAll((els) => els.filter((f) => !f.closest("#register")).length);
    expect(formsOutside).toBe(0);
  });

  test("mobile: no horizontal scroll; every image has alt text", async ({ page }) => {
    await page.goto("/");
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    const noAlt = await page.locator("img:not([alt])").count();
    expect(noAlt).toBe(0);
    await page.screenshot({ path: "test-results/screens/client-landing-mobile.png", fullPage: true });
  });

  test("keyboard: the first CTA is reachable and moves focus toward the form", async ({ page }) => {
    await page.goto("/");
    const first = page.locator("[data-cta]").first();
    if ((await first.count()) === 0 || !registrationOpen) return;
    await first.focus();
    await expect(first).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/#register$/);
  });

  test("no locked content and no unconfirmed dates in the landing HTML", async ({ page }) => {
    await page.goto("/");
    const html = await page.content();
    for (const s of privateStrings) expect(html, `locked content leaked: ${s.slice(0, 40)}`).not.toContain(s);
    expect(html).not.toContain("youtube-nocookie");
    if (!cfg.schedule.datesConfirmed) {
      const dates = [
        ...cfg.days.flatMap((d) => [formatHebrewDate(d.opensAtDate), formatHebrewDateTime(d.opensAtDate)]),
        formatHebrewDateTime(cfg.resolvedSchedule.registrationClosesAt),
      ];
      for (const d of dates) expect(html, `unconfirmed date shown: ${d}`).not.toContain(d);
    }
  });

  test("registration end-to-end: saved before thank-you (free) or checkout (paid)", async ({ page }) => {
    test.skip(!registrationOpen, "registration closed for this config");
    await page.goto("/");
    await page.locator("#register #fullName").fill("בדיקת חוזה");
    await page.locator("#register #phone").fill("050-7654321");
    await page.locator("#register #email").fill(`contract-${Date.now()}@example.com`);
    for (const c of cfg.registration.consents.filter((x) => x.required)) {
      await page.locator(`#register input[name="consent_${c.id}"]`).check();
    }
    await page.locator("#register button[type=submit]").click();
    if (cfg.registration.preRegistration?.enabled) {
      // v1.4/v1.6: pre-registration (free or paid) saves a lead only — thank-you without any access details.
      await expect(page).toHaveURL(/\/thank-you$/, { timeout: 15_000 });
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(cfg.registration.preRegistration.thankYouTitle);
      await expect(page.getByTestId("access-details")).toHaveCount(0);
      await expect(page.getByTestId("pre-whatsapp")).toHaveCount(cfg.registration.preRegistration.showWhatsapp && cfg.whatsapp.groupUrl ? 1 : 0);
    } else if (cfg.registration.mode === "free") {
      await expect(page).toHaveURL(/\/thank-you$/, { timeout: 15_000 });
      await expect(page.getByTestId("access-details")).toBeVisible();
    } else {
      // Paid: the lead is saved first, then the visitor leaves for checkout; no access is granted yet.
      await expect(page).not.toHaveURL(/\/(#register)?$/, { timeout: 15_000 });
      await expect(page.getByTestId("access-details")).toHaveCount(0);
    }
  });

  test("desktop screenshot", async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 900 });
    await page.goto("/");
    await page.screenshot({ path: "test-results/screens/client-landing-desktop.png", fullPage: true });
  });
});

import { test } from "@playwright/test";
import { NOW, PASSWORD, pinTime } from "./helpers";

// Visual review screenshots (desktop) — not assertions.
test("desktop screenshots", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: "he-IL", baseURL: "http://localhost:3100" });
  const page = await ctx.newPage();
  await pinTime(page, NOW);
  await page.goto("/");
  await page.screenshot({ path: "test-results/screens/free-landing-desktop.png", fullPage: true });
  await page.request.post("/api/portal/login", { data: { password: PASSWORD }, headers: { "x-test-now": NOW } });
  await page.goto("/portal");
  await page.screenshot({ path: "test-results/screens/free-portal-desktop.png", fullPage: true });
  await ctx.close();
});

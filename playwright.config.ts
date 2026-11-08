import { defineConfig, devices } from "@playwright/test";

/**
 * E2E runs against the PRODUCTION BUILD (`next start`) — three instances, one per demo profile.
 * APP_ENV=test enables the x-test-now header so tests can pin server time. Never set APP_ENV=test in a real deployment.
 */
const common = {
  // Short but non-zero, so the anti-enumeration timing floor is exercised in E2E.
  REGISTRATION_MIN_RESPONSE_MS: "400",
  APP_ENV: "test",
  SHEETS_MODE: "mock",
  PORTAL_PASSWORD: "e2e-portal-password",
  SESSION_SECRET: "e2e-session-secret-0123456789-abcdefghijklmnop",
  MOCK_PAYMENT_WEBHOOK_SECRET: "e2e-mock-webhook-secret",
  // v1.5: set on EVERY profile, to prove the Grow endpoint stays 404 wherever growNotify is off or payments are closed.
  GROW_NOTIFY_TOKEN: "e2eGrowNotifyToken0123456789abcdefXYZ",
  // v1.6: set on EVERY profile, to prove /admin stays 404 wherever the purchase desk is off.
  ADMIN_ACCOUNTS: "or:owner:e2e-owner-password;christina:manager:e2e-manager-password;guest:viewer:e2e-viewer-password",
};
const server = (profile: string, port: number) => ({
  command: `npx next start -p ${port}`,
  url: `http://localhost:${port}/privacy`,
  reuseExistingServer: false,
  timeout: 120_000,
  env: { ...common, CONFIG_PROFILE: profile },
});

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  use: { trace: "retain-on-failure", locale: "he-IL", timezoneId: "Asia/Jerusalem" },
  projects: [
    { name: "free", testMatch: /free\..*spec\.ts/, use: { ...devices["Pixel 7"], baseURL: "http://localhost:3100" } },
    { name: "paid", testMatch: /(^|\/)paid\..*spec\.ts$/, use: { ...devices["Desktop Chrome"], baseURL: "http://localhost:3101" } },
    { name: "manual", testMatch: /manual\..*spec\.ts/, use: { ...devices["Desktop Chrome"], baseURL: "http://localhost:3102" } },
    { name: "prod-guard", testMatch: /prod\.guard\.spec\.ts/, use: { ...devices["Desktop Chrome"], baseURL: "http://localhost:3103" } },
    { name: "blocks", testMatch: /blocks\.spec\.ts/, use: { ...devices["Pixel 7"], baseURL: "http://localhost:3104" } },
    /** The client layer contract: this repo's own landing + client.config.ts. */
    { name: "client-contract", testMatch: /client\.contract\.spec\.ts/, use: { ...devices["Pixel 7"], baseURL: "http://localhost:3105" } },
    { name: "progress", testMatch: /progress\.spec\.ts/, use: { ...devices["Pixel 7"], baseURL: "http://localhost:3106" } },
    { name: "noportal", testMatch: /noportal\.spec\.ts/, use: { ...devices["Pixel 7"], baseURL: "http://localhost:3107" } },
    { name: "prelaunch", testMatch: /(^|\/)prelaunch\.spec\.ts$/, use: { ...devices["Pixel 7"], baseURL: "http://localhost:3108" } },
    // v1.5.1: Meta Pixel behaviour (fbevents.js is stubbed — no request leaves the test machine).
    { name: "pixel", testMatch: /pixel\.paid\.spec\.ts/, use: { ...devices["Desktop Chrome"], baseURL: "http://localhost:3109" } },
    { name: "pixel-prelaunch", testMatch: /pixel\.prelaunch\.spec\.ts/, use: { ...devices["Pixel 7"], baseURL: "http://localhost:3110" } },
    // v1.6: free pre-registration with the optional WhatsApp button on the thank-you page.
    { name: "prelaunch-wa", testMatch: /prelaunch\.whatsapp\.spec\.ts/, use: { ...devices["Pixel 7"], baseURL: "http://localhost:3111" } },
  ],
  webServer: [
    server("demo-free", 3100),
    server("demo-paid", 3101),
    server("demo-manual", 3102),
    {
      ...server("demo-paid", 3103),
      env: { ...common, APP_ENV: "production", CONFIG_PROFILE: "demo-paid", PORTAL_PASSWORD: "prod-guard-password" },
    },
    server("demo-blocks", 3104),
    server("demo-progress", 3106),
    // v1.3: portal off. Real time (no x-test-now needed) and NO PORTAL_PASSWORD, as in a portal-less deployment.
    { ...server("demo-noportal", 3107), env: { ...common, CONFIG_PROFILE: "demo-noportal", PORTAL_PASSWORD: "" } },
    // v1.4: pre-registration. PORTAL_PASSWORD and the mock secret ARE set, to prove neither is reachable.
    server("demo-prelaunch", 3108),
    server("demo-pixel", 3109),
    server("demo-prelaunch-pixel", 3110),
    server("demo-prelaunch-wa", 3111),
    // Contract runs on real time (APP_ENV=preview disables x-test-now) against the client profile.
    { ...server("client", 3105), env: { ...common, APP_ENV: "preview", CONFIG_PROFILE: "client" } },
  ],
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resolveConfig, type ResolvedConfig } from "@/config/resolve";
import { MockSheet } from "@/server/sheets/mock";
import { setSheetForTests } from "@/server/sheets";
import { getPaymentAdapter } from "@/server/payments";
import { SetupBlockedError } from "@/server/env";
import { createPortalSession, createRegistrationReceipt, hasPortalSession, readRegistrationReceipt } from "@/server/session";
import { resetRateLimits } from "@/server/rate-limit";
import { raw, withChanges } from "../helpers/config";

// The real /api/register route handler, with the active config swappable per test.
let active: ResolvedConfig;
vi.mock("@/server/config", () => ({ getConfig: () => active }));
const { POST: registerRoute } = await import("@/app/api/register/route");

const oct = resolveConfig(raw.free);
const nov = resolveConfig(
  withChanges(raw.free, (x) => {
    x.challenge.cohortId = "2026-11-demo";
    x.challenge.sheetTabName = "מחזור 2026-11";
    x.schedule.registrationClosesAt = "2026-11-20T23:59";
    x.schedule.portalClosesAt = "2026-12-31T23:59";
    x.days = x.days.map((d, i) => ({ ...d, opensAt: `2026-11-${String(21 + i).padStart(2, "0")}T20:00` }));
  }),
);

const post = (body: unknown, now: string) =>
  registerRoute(
    new Request("http://localhost/api/register", {
      method: "POST",
      headers: { "content-type": "application/json", "x-test-now": now, "x-forwarded-for": `198.51.100.${Math.floor(Math.random() * 250)}` },
      body: JSON.stringify(body),
    }),
  );
const person = (email: string) => ({ fullName: "משתתף מחזור", phone: "0501234567", email, consents: { terms: true } });

let sheet: MockSheet;
beforeEach(() => {
  Object.assign(process.env, { APP_ENV: "test", SHEETS_MODE: "mock", PORTAL_PASSWORD: "cohort-pass-1", SESSION_SECRET: "s".repeat(40) });
  sheet = new MockSheet(null);
  setSheetForTests(sheet);
  resetRateLimits();
});
afterEach(() => setSheetForTests(null));

describe("new cohort on the same site (through the real API route)", () => {
  it("keeps every previous cohort's rows untouched and opens a fresh tab", async () => {
    active = oct;
    for (const e of ["a@example.com", "b@example.com", "c@example.com"]) expect((await post(person(e), "2026-10-18T09:00:00Z")).status).toBe(200);
    const octBefore = structuredClone(sheet.snapshot()["מחזור 2026-10"]);

    active = nov; // operator switches client.config.ts to the next cohort and redeploys
    const r = await post(person("a@example.com"), "2026-11-10T09:00:00Z"); // same person may join again
    expect(r.status).toBe(200);
    const book = sheet.snapshot();
    expect(Object.keys(book)).toEqual(["מחזור 2026-10", "מחזור 2026-11"]);
    expect(book["מחזור 2026-10"]).toEqual(octBefore);
    expect(book["מחזור 2026-11"]!.rows).toHaveLength(1);
    expect(book["מחזור 2026-11"]!.rows[0]!.cohort_id).toBe("2026-11-demo");
  });

  it("old portal sessions and thank-you receipts stop working in the new cohort", () => {
    const now = Date.parse("2026-11-10T09:00:00Z");
    const oldSession = createPortalSession(oct.challenge.cohortId, now);
    const oldReceipt = createRegistrationReceipt("rid-old", oct.challenge.cohortId, "free", now);
    expect(hasPortalSession(oldSession.value, nov.challenge.cohortId, now)).toBe(false);
    expect(readRegistrationReceipt(oldReceipt.value, nov.challenge.cohortId, now)).toBeNull();
  });

  it("the new cohort's registration window is enforced by its own dates", async () => {
    active = nov;
    const closed = await post(person("late@example.com"), "2026-11-20T21:59:00Z"); // 23:59 Jerusalem (UTC+2)
    expect(closed.status).toBe(403);
    expect(sheet.snapshot()).toEqual({});
  });

  it("a sheet failure returns 503 with a safe message and no receipt cookie", async () => {
    active = oct;
    process.env.MOCK_SHEETS_FAIL = "1";
    try {
      const r = await post(person("x@example.com"), "2026-10-18T09:00:00Z");
      expect(r.status).toBe(503);
      expect(r.headers.get("set-cookie")).toBeNull();
      expect(((await r.json()) as { message: string }).message).toMatch(/לא נשמרו/);
    } finally {
      delete process.env.MOCK_SHEETS_FAIL;
    }
  });
});

describe("payment providers", () => {
  const unsupported = ["cardcom", "grow", "meshulam", "payplus", "tranzila", "icount", "hyp", "stripe", "paypal", "bit"];

  it.each(unsupported)("real provider \"%s\" is NOT supported — setup blocker, never silently automatic", (provider) => {
    const cfg = resolveConfig(withChanges(raw.paid, (x) => (x.registration.paid!.provider = provider)));
    expect(() => getPaymentAdapter(cfg)).toThrow(SetupBlockedError);
  });

  it("registration with an unsupported provider is refused before anything is saved", async () => {
    active = resolveConfig(withChanges(raw.paid, (x) => (x.registration.paid!.provider = "cardcom")));
    const r = await post(person("p@example.com"), "2026-10-18T09:00:00Z");
    expect(r.status).toBe(503);
    expect(((await r.json()) as { code: string }).code).toBe("setup_blocked");
    expect(sheet.snapshot()).toEqual({});
  });

  it("mock is refused in production; manual is allowed but never automatic", () => {
    process.env.APP_ENV = "production";
    expect(() => getPaymentAdapter(resolveConfig(raw.paid))).toThrow(/not allowed in production/);
    const manual = getPaymentAdapter(resolveConfig(raw.manual));
    expect(manual.automatic).toBe(false);
    expect(manual.verifyWebhook).toBeUndefined();
  });
});

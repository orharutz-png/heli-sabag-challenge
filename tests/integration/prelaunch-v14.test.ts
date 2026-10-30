import { beforeEach, describe, expect, it, vi } from "vitest";
import { register } from "@/server/registration";
import { MockSheet } from "@/server/sheets/mock";
import { mockProvider } from "@/server/payments/mock";
import { getPaymentAdapter, getWebhookAdapter } from "@/server/payments";
import { isPreRegistration, resolveConfig } from "@/config/resolve";
import { isRegistrationOpen } from "@/lib/schedule";
import { prelaunchCfg, raw, withChanges, jlm } from "../helpers/config";

const NOW = jlm("2026-10-18T12:00");
const valid = { fullName: "מתעניינת מוקדמת", phone: "050-123-4567", email: " Early@Example.COM ", consents: { terms: true, marketing: true } };

let sheet: MockSheet;
beforeEach(() => {
  sheet = new MockSheet(null);
  process.env.MOCK_PAYMENT_WEBHOOK_SECRET = "unit-mock-secret";
});

/** An adapter that fails the test if anything tries to start a checkout. */
const trap = () => {
  const a = mockProvider("unit-mock-secret");
  return { ...a, createCheckout: vi.fn(async () => { throw new Error("checkout must not run in pre-registration"); }) };
};

describe("v1.4 pre-registration: off by default", () => {
  it("every existing config resolves with preRegistration null and unchanged portal", () => {
    for (const c of [raw.free, raw.paid, raw.manual, raw.blocks, raw.progress, raw.noPortal]) {
      const r = resolveConfig(c);
      expect(r.registration.preRegistration).toBeNull();
      expect(isPreRegistration(r)).toBe(false);
    }
    expect(resolveConfig(raw.paid).portalEnabled).toBe(true);
  });
  it("enabled: false behaves exactly like no pre-registration", () => {
    const r = resolveConfig(withChanges(raw.prelaunch, (c) => { c.registration.preRegistration!.enabled = false; }));
    expect(isPreRegistration(r)).toBe(false);
    expect(r.portalEnabled).toBe(true);
  });
});

describe("v1.4 pre-registration: enabled", () => {
  it("closes the portal (resolved portalEnabled=false) even though the raw config leaves it on", () => {
    expect(raw.prelaunch.portalEnabled).toBeUndefined();
    expect(prelaunchCfg().portalEnabled).toBe(false);
  });

  it("saves a pre_registered lead, never starts a checkout, redirects to thank-you", async () => {
    const cfg = prelaunchCfg();
    const adapter = trap();
    const r = await register(cfg, valid, { sheet, adapter, now: NOW, origin: "http://x" });
    expect(r).toMatchObject({ ok: true, mode: "pre", redirectUrl: "/thank-you", duplicate: false });
    expect(adapter.createCheckout).not.toHaveBeenCalled();
    const rows = sheet.snapshot()[cfg.challenge.sheetTabName]!.rows;
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ email: "early@example.com", challenge_type: "paid", payment_status: "pre_registered", payment_provider: "", transaction_id: "", payment_verified_at: "" });
    expect(rows[0]!.consent_record).toMatch(/^terms=yes;marketing=yes@/);
  });

  it("one row per email: a repeat returns the same registration with the same response", async () => {
    const cfg = prelaunchCfg();
    const a = await register(cfg, valid, { sheet, adapter: null, now: NOW, origin: "http://x" });
    const b = await register(cfg, { ...valid, email: "EARLY@example.com", phone: "0529999999" }, { sheet, adapter: null, now: NOW, origin: "http://x" });
    expect(a.ok && b.ok).toBe(true);
    if (a.ok && b.ok) {
      expect(b.registrationId).toBe(a.registrationId);
      expect(b.redirectUrl).toBe(a.redirectUrl);
      expect(b.duplicate).toBe(true);
    }
    expect(sheet.snapshot()[cfg.challenge.sheetTabName]!.rows).toHaveLength(1);
  });

  it("has no deadline: open after registrationClosesAt, also for a direct API call", async () => {
    const cfg = prelaunchCfg();
    const late = new Date(cfg.resolvedSchedule.registrationClosesAt.getTime() + 365 * 86_400_000);
    expect(isRegistrationOpen(cfg, late)).toBe(true);
    const r = await register(cfg, valid, { sheet, adapter: null, now: late, origin: "http://x" });
    expect(r.ok).toBe(true);
  });

  it("payments are closed: no adapter, no webhook adapter, mock included", () => {
    const cfg = prelaunchCfg();
    expect(() => getPaymentAdapter(cfg)).toThrow(/Pre-registration only/);
    expect(getWebhookAdapter(cfg, "mock")).toBeNull();
  });

  it("requires thank-you copy when configured", () => {
    const bad = withChanges(raw.prelaunch, (c) => { (c.registration.preRegistration as { thankYouTitle: string }).thankYouTitle = ""; });
    expect(() => resolveConfig(bad)).toThrow(/preRegistration\.thankYouTitle/);
  });
});

describe("v1.4 after pre-registration is turned off", () => {
  it("paid: a pre-registered email starts a normal checkout; the pre_registered row is kept unchanged", async () => {
    const pre = prelaunchCfg();
    await register(pre, valid, { sheet, adapter: null, now: NOW, origin: "http://x" });
    const open = resolveConfig(withChanges(raw.prelaunch, (c) => { c.registration.preRegistration = null; }));
    const r = await register(open, valid, { sheet, adapter: mockProvider("unit-mock-secret"), now: NOW, origin: "http://x" });
    expect(r).toMatchObject({ ok: true, mode: "paid" });
    const rows = sheet.snapshot()[open.challenge.sheetTabName]!.rows;
    expect(rows.map((x) => x.payment_status)).toEqual(["pre_registered", "pending_payment"]);
  });

  it("free: a pre-registered email gets its own free registration (not merged into the lead)", async () => {
    const preFree = resolveConfig(withChanges(raw.free, (c) => {
      c.registration.preRegistration = { enabled: true, thankYouTitle: "נשמר", thankYouText: "" };
    }));
    const a = await register(preFree, valid, { sheet, adapter: null, now: NOW, origin: "http://x" });
    const open = resolveConfig(raw.free);
    const b = await register(open, valid, { sheet, adapter: null, now: NOW, origin: "http://x" });
    expect(a.ok && b.ok && a.registrationId !== b.registrationId).toBe(true);
    expect(b).toMatchObject({ mode: "free", duplicate: false });
    const rows = sheet.snapshot()[open.challenge.sheetTabName]!.rows;
    expect(rows.map((x) => x.payment_status)).toEqual(["pre_registered", "free"]);
  });
});

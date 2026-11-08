import { beforeEach, describe, expect, it } from "vitest";
import { register } from "@/server/registration";
import { MockSheet } from "@/server/sheets/mock";
import { mockProvider } from "@/server/payments/mock";
import { manualProvider } from "@/server/payments/manual";
import { resolveConfig } from "@/config/resolve";
import { freeCfg, paidCfg, manualCfg, raw, withChanges, jlm } from "../helpers/config";

const NOW = jlm("2026-10-18T12:00");
const valid = { fullName: "  ישראל   ישראלי ", phone: "050-123-4567", email: " Israel@Example.COM ", consents: { terms: true, marketing: false } };
const deps = (sheet: MockSheet, adapter: ReturnType<typeof mockProvider> | null = null, now = NOW) => ({ sheet, adapter, now, origin: "http://localhost" });

let sheet: MockSheet;
beforeEach(() => {
  sheet = new MockSheet(null);
  delete process.env.MOCK_SHEETS_FAIL;
});

describe("free registration", () => {
  it("saves a validated row in the cohort tab and redirects to thank-you", async () => {
    const cfg = freeCfg();
    const r = await register(cfg, valid, deps(sheet));
    expect(r).toMatchObject({ ok: true, mode: "free", redirectUrl: "/thank-you", duplicate: false });
    const rows = sheet.snapshot()[cfg.challenge.sheetTabName]!.rows;
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      cohort_id: "2026-10-demo",
      full_name: "ישראל ישראלי",
      phone: "0501234567",
      email: "israel@example.com",
      challenge_type: "free",
      payment_status: "free",
    });
    expect(rows[0]!.consent_record).toMatch(/^terms=yes;marketing=no@2026-10-18T09:00:00.000Z$/);
    expect(sheet.snapshot()[cfg.challenge.sheetTabName]!.headers).toEqual([
      "registration_id", "cohort_id", "created_at", "full_name", "phone", "email", "challenge_type",
      "payment_status", "payment_provider", "transaction_id", "payment_verified_at", "consent_record",
    ]);
  });

  it("does not add a duplicate row for the same email in the same cohort", async () => {
    const cfg = freeCfg();
    const a = await register(cfg, valid, deps(sheet));
    const b = await register(cfg, { ...valid, email: "ISRAEL@example.com", phone: "0529999999" }, deps(sheet));
    expect(b).toMatchObject({ ok: true, duplicate: true });
    if (a.ok && b.ok) expect(b.registrationId).toBe(a.registrationId);
    expect(sheet.snapshot()[cfg.challenge.sheetTabName]!.rows).toHaveLength(1);
  });

  it("the same requestKey (double click) returns the first result", async () => {
    const cfg = freeCfg();
    const a = await register(cfg, { ...valid, requestKey: "dbl-click-key-1" }, deps(sheet));
    const b = await register(cfg, { ...valid, email: "other@example.com", requestKey: "dbl-click-key-1" }, deps(sheet));
    expect(b.ok && a.ok && b.registrationId === a.registrationId).toBe(true);
  });

  it("is closed at registrationClosesAt even for direct API calls", async () => {
    const r = await register(freeCfg(), valid, deps(sheet, null, jlm("2026-10-20T23:59")));
    expect(r).toMatchObject({ ok: false, status: 403, code: "registration_closed" });
    expect(sheet.snapshot()).toEqual({});
  });

  it("validates required fields server-side", async () => {
    const r = await register(freeCfg(), { fullName: "a", phone: "abc", email: "nope", consents: { terms: true } }, deps(sheet));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.fieldErrors ?? {}).sort()).toEqual(["email", "fullName", "phone"]);
    const missing = await register(freeCfg(), {}, deps(sheet));
    expect(missing).toMatchObject({ ok: false, status: 400 });
  });

  it("requires mandatory consents", async () => {
    const r = await register(freeCfg(), { ...valid, consents: { terms: false } }, deps(sheet));
    expect(r).toMatchObject({ ok: false, code: "consent_required" });
  });

  it("v1.6.1: reports bad fields AND missing consents in ONE response (no second attempt to discover the next error)", async () => {
    const r = await register(freeCfg(), { fullName: "a", phone: "abc", email: "nope", consents: { terms: false } }, deps(sheet));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.fieldErrors ?? {}).sort()).toEqual(["consent_terms", "email", "fullName", "phone"]);
    expect(sheet.snapshot()).toEqual({});
  });

  it("rejects bots that fill the honeypot", async () => {
    const r = await register(freeCfg(), { ...valid, website: "spam.example" }, deps(sheet));
    expect(r).toMatchObject({ ok: false, code: "rejected" });
  });

  it("a sheet failure surfaces as an error (never a fake success)", async () => {
    process.env.MOCK_SHEETS_FAIL = "1";
    await expect(register(freeCfg(), valid, deps(sheet))).rejects.toThrow(/Simulated sheet failure/);
  });
});

describe("cohorts", () => {
  it("a new cohort writes to a new tab and leaves previous cohorts untouched", async () => {
    const oct = freeCfg();
    await register(oct, valid, deps(sheet));
    const nov = resolveConfig(
      withChanges(raw.free, (x) => {
        x.challenge.cohortId = "2026-11";
        x.challenge.sheetTabName = "מחזור 2026-11";
      }),
    );
    await register(nov, valid, deps(sheet));
    const book = sheet.snapshot();
    expect(Object.keys(book)).toEqual(["מחזור 2026-10", "מחזור 2026-11"]);
    expect(book["מחזור 2026-10"]!.rows).toHaveLength(1);
    expect(book["מחזור 2026-11"]!.rows[0]!.cohort_id).toBe("2026-11");
  });
});

describe("paid registration", () => {
  it("saves the lead as pending BEFORE checkout, then redirects to the provider", async () => {
    const cfg = paidCfg();
    const r = await register(cfg, valid, deps(sheet, mockProvider("s")));
    expect(r).toMatchObject({ ok: true, mode: "paid" });
    if (!r.ok) return;
    expect(r.redirectUrl).toBe(`/mock-checkout?rid=${r.registrationId}`);
    expect(sheet.snapshot()[cfg.challenge.sheetTabName]!.rows[0]).toMatchObject({
      registration_id: r.registrationId,
      challenge_type: "paid",
      payment_status: "pending_payment",
      payment_provider: "mock",
    });
  });

  it("every paid attempt gets its own unique registration id", async () => {
    const cfg = paidCfg();
    const a = await register(cfg, valid, deps(sheet, mockProvider("s")));
    const b = await register(cfg, valid, deps(sheet, mockProvider("s")));
    expect(a.ok && b.ok && a.registrationId !== b.registrationId).toBe(true);
  });

  it("manual provider: pending manual verification, external payment page, no automatic access", async () => {
    const cfg = manualCfg();
    const r = await register(cfg, valid, deps(sheet, manualProvider(cfg.registration.paid!.manualCheckoutUrl!)));
    expect(r).toMatchObject({ ok: true, mode: "manual", redirectUrl: "https://example.com/demo-payment-page" });
    expect(sheet.snapshot()[cfg.challenge.sheetTabName]!.rows[0]!.payment_status).toBe("pending_manual_verification");
  });
});

describe("v1.1 privacy: no registration-status signal", () => {
  // Everything except `duplicate` (server logs only) and the random id reaches the browser.
  const visible = (r: Awaited<ReturnType<typeof register>>) => {
    if (!r.ok) return r;
    const { registrationId: _id, duplicate: _d, ...rest } = r;
    return rest;
  };

  it("a known email and a new email produce the same visible result (free)", async () => {
    const cfg = freeCfg();
    await register(cfg, { ...valid, requestKey: "k-first-0001" }, deps(sheet));
    const known = await register(cfg, { ...valid, requestKey: "k-second-0002" }, deps(sheet));
    const fresh = await register(cfg, { ...valid, email: "someone-new@example.com", requestKey: "k-third-0003" }, deps(sheet));
    expect(visible(known)).toEqual(visible(fresh));
    expect(known).not.toHaveProperty("existing");
    expect(sheet.snapshot()[cfg.challenge.sheetTabName]!.rows.filter((r) => r.email === "israel@example.com")).toHaveLength(1);
  });

  it("an email that already PAID gets the same visible result as a new email (paid)", async () => {
    const cfg = paidCfg();
    const tab = cfg.challenge.sheetTabName;
    const first = await register(cfg, valid, deps(sheet, mockProvider("s")));
    if (!first.ok) throw new Error("setup");
    await sheet.updatePayment(tab, first.registrationId, { payment_status: "paid", transaction_id: "tx", payment_verified_at: NOW.toISOString() });
    const paidAgain = await register(cfg, valid, deps(sheet, mockProvider("s")));
    const fresh = await register(cfg, { ...valid, email: "brand-new@example.com" }, deps(sheet, mockProvider("s")));
    expect(paidAgain.ok && fresh.ok).toBe(true);
    expect(Object.keys(paidAgain).sort()).toEqual(Object.keys(fresh).sort());
    expect(paidAgain.ok && paidAgain.mode).toBe(fresh.ok && fresh.mode);
    // the earlier paid row is untouched; the repeat attempt is visible to the business in the sheet
    expect(sheet.snapshot()[tab]!.rows.find((r) => r.registration_id === first.registrationId)!.payment_status).toBe("paid");
  });
});

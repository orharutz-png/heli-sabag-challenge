import { beforeEach, describe, expect, it } from "vitest";
import { register } from "@/server/registration";
import { MockSheet } from "@/server/sheets/mock";
import { mockProvider } from "@/server/payments/mock";
import { freeCfg, paidCfg, jlm } from "../helpers/config";

const NOW = jlm("2026-10-18T12:00");
const person = (email: string) => ({ fullName: "בודק מקביליות", phone: "0501234567", email, consents: { terms: true } });

/** A sheet with real async latency, so parallel requests genuinely interleave (like a network API). */
class SlowSheet extends MockSheet {
  calls = 0;
  private delay = () => new Promise((r) => setTimeout(r, 5 + Math.random() * 20));
  async ensureTab(tab: string) { this.calls++; await this.delay(); return super.ensureTab(tab); }
  async findAllByEmail(tab: string, email: string) { await this.delay(); return super.findAllByEmail(tab, email); }
  async updatePayment(tab: string, id: string, u: Parameters<MockSheet["updatePayment"]>[2]) { await this.delay(); return super.updatePayment(tab, id, u); }
  async append(tab: string, row: Parameters<MockSheet["append"]>[1]) { await this.delay(); return super.append(tab, row); }
}

let sheet: SlowSheet;
beforeEach(() => {
  sheet = new SlowSheet(null);
});
const deps = (adapter: ReturnType<typeof mockProvider> | null = null) => ({ sheet, adapter, now: NOW, origin: "http://localhost" });
/** Each call behaves like a different serverless instance: no shared in-memory lock at all. */
const separateInstance = () => ({ ...deps(), lock: <T,>(_k: string, fn: () => Promise<T>) => fn() });

describe("concurrent registrations", () => {
  it("10 parallel free registrations with the SAME email produce exactly one row", async () => {
    const cfg = freeCfg();
    const results = await Promise.all(Array.from({ length: 10 }, () => register(cfg, person("same@example.com"), deps())));
    expect(results.every((r) => r.ok)).toBe(true);
    const rows = sheet.snapshot()[cfg.challenge.sheetTabName]!.rows;
    expect(rows).toHaveLength(1);
    const ids = new Set(results.map((r) => (r.ok ? r.registrationId : "")));
    expect(ids.size).toBe(1); // everyone gets the same registration
  });

  it("25 parallel free registrations with DIFFERENT emails all land, none lost", async () => {
    const cfg = freeCfg();
    const results = await Promise.all(Array.from({ length: 25 }, (_, i) => register(cfg, person(`p${i}@example.com`), deps())));
    expect(results.every((r) => r.ok)).toBe(true);
    const rows = sheet.snapshot()[cfg.challenge.sheetTabName]!.rows;
    expect(rows).toHaveLength(25);
    expect(new Set(rows.map((r) => r.registration_id)).size).toBe(25);
  });

  it("a duplicate after existing data never modifies or removes the earlier rows", async () => {
    const cfg = freeCfg();
    await register(cfg, person("first@example.com"), deps());
    await register(cfg, person("second@example.com"), deps());
    const before = structuredClone(sheet.snapshot());
    await Promise.all([register(cfg, person("first@example.com"), deps()), register(cfg, person("FIRST@example.com"), deps())]);
    expect(sheet.snapshot()).toEqual(before);
  });

  it("parallel paid attempts each get their own pending row (no merging, no loss)", async () => {
    const cfg = paidCfg();
    const results = await Promise.all(Array.from({ length: 5 }, () => register(cfg, person("payer@example.com"), deps(mockProvider("s")))));
    const rows = sheet.snapshot()[cfg.challenge.sheetTabName]!.rows;
    expect(rows).toHaveLength(5);
    expect(rows.every((r) => r.payment_status === "pending_payment")).toBe(true);
    expect(new Set(results.map((r) => (r.ok ? r.registrationId : ""))).size).toBe(5);
  });

  it("SEPARATE serverless instances (no shared lock): one registration per email, nothing deleted", async () => {
    const cfg = freeCfg();
    for (let round = 0; round < 20; round++) {
      sheet = new SlowSheet(null);
      const results = await Promise.all(Array.from({ length: 8 }, () => register(cfg, person("multi@example.com"), separateInstance())));
      const rows = sheet.snapshot()[cfg.challenge.sheetTabName]!.rows;
      const real = rows.filter((r) => r.payment_status !== "duplicate");
      expect(real).toHaveLength(1); // exactly one registration
      expect(rows[0]!.payment_status).toBe("free"); // the winner is the first row
      // every participant got the same registration id — the winner's
      expect(new Set(results.map((r) => (r.ok ? r.registrationId : "x")))).toEqual(new Set([real[0]!.registration_id]));
      // no row was removed: every row written is still there, extras only marked
      expect(rows.length).toBeGreaterThanOrEqual(1);
      expect(rows.every((r) => r.payment_status === "free" || r.payment_status === "duplicate")).toBe(true);
    }
  });

  it("a repeat attempt for an email that already PAID never touches the paid row (and reveals nothing)", async () => {
    const cfg = paidCfg();
    const first = await register(cfg, person("paid-once@example.com"), deps(mockProvider("s")));
    if (!first.ok) throw new Error();
    await sheet.updatePayment(cfg.challenge.sheetTabName, first.registrationId, { payment_status: "paid", transaction_id: "tx", payment_verified_at: NOW.toISOString() });
    const again = await register(cfg, person("PAID-once@example.com"), deps(mockProvider("s")));
    expect(again).toMatchObject({ ok: true, mode: "paid" });
    expect(again.ok && again.registrationId).not.toBe(first.registrationId);
    const rows = sheet.snapshot()[cfg.challenge.sheetTabName]!.rows;
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ registration_id: first.registrationId, payment_status: "paid", transaction_id: "tx" });
    expect(rows[1]!.payment_status).toBe("pending_payment");
  });
});

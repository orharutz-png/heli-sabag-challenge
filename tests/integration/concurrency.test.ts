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
  async findByEmail(tab: string, email: string) { await this.delay(); return super.findByEmail(tab, email); }
  async append(tab: string, row: Parameters<MockSheet["append"]>[1]) { await this.delay(); return super.append(tab, row); }
}

let sheet: SlowSheet;
beforeEach(() => {
  sheet = new SlowSheet(null);
});
const deps = (adapter: ReturnType<typeof mockProvider> | null = null) => ({ sheet, adapter, now: NOW, origin: "http://localhost" });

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
});

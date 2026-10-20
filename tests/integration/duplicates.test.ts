import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mockProvider, signMockWebhook } from "@/server/payments/mock";
import { handleWebhook } from "@/server/payments/webhook";
import { register } from "@/server/registration";
import { MockSheet } from "@/server/sheets/mock";
import { findDuplicates, maskEmail } from "@/server/duplicates";
import { paidCfg, jlm } from "../helpers/config";

/**
 * v1.1.2: uniform responses to the visitor, but SAFE server-side detection of repeat attempts and
 * double payments. The payment mechanism (webhook + applyPaymentEvent) is used as-is, unchanged.
 */
const SECRET = "dup-webhook-secret";
const NOW = jlm("2026-10-18T12:00");
const adapter = mockProvider(SECRET);
const cfg = paidCfg();
const tab = cfg.challenge.sheetTabName;
const person = (email: string) => ({ fullName: "בודקת כפילות", phone: "0501112222", email, consents: { terms: true } });
const deps = (sheet: MockSheet) => ({ sheet, adapter, now: NOW, origin: "http://localhost" });
const pay = (sheet: MockSheet, rid: string, tx: string) => {
  const body = JSON.stringify({ eventId: `ev_${tx}`, type: "payment.succeeded", registrationId: rid, amount: 197, currency: "ILS", transactionId: tx });
  const headers = new Headers({ "x-mock-signature": signMockWebhook(body, SECRET, Math.floor(NOW.getTime() / 1000)) });
  return handleWebhook(cfg, sheet, adapter, body, headers, NOW);
};

let sheet: MockSheet;
let logs: string[];
beforeEach(() => {
  sheet = new MockSheet(null);
  logs = [];
  vi.spyOn(console, "info").mockImplementation((s: unknown) => void logs.push(String(s)));
});
afterEach(() => vi.restoreAllMocks());

describe("paid repeat attempts: detected on the server, invisible to the visitor", () => {
  it("logs a repeat after a paid row with registration ids only (no email, name or phone)", async () => {
    const first = await register(cfg, person("Dana@Example.com"), deps(sheet));
    if (!first.ok) throw new Error("setup");
    await pay(sheet, first.registrationId, "tx_first");
    const again = await register(cfg, person("dana@example.com"), deps(sheet));
    if (!again.ok) throw new Error("repeat");

    const line = logs.find((l) => l.includes('"paid_repeat_attempt"'));
    expect(line).toBeDefined();
    expect(JSON.parse(line!)).toMatchObject({ registrationId: again.registrationId, priorPaidRegistrationId: first.registrationId });
    for (const pii of ["dana", "example.com", "0501112222", "בודקת"]) expect(logs.join("\n").toLowerCase()).not.toContain(pii);

    expect(findDuplicates(await sheet.listAll(tab))).toEqual([
      { kind: "attempt_after_paid", maskedEmail: "d***@example.com", paidIds: [first.registrationId], otherIds: [again.registrationId] },
    ]);
  });

  it("a double payment through the existing (unchanged) webhook is flagged for refund review", async () => {
    const first = await register(cfg, person("twice@example.com"), deps(sheet));
    if (!first.ok) throw new Error("setup");
    await pay(sheet, first.registrationId, "tx_1");
    const second = await register(cfg, person("twice@example.com"), deps(sheet));
    if (!second.ok) throw new Error("repeat");
    await pay(sheet, second.registrationId, "tx_2");

    const rows = await sheet.listAll(tab);
    expect(rows.filter((r) => r.payment_status === "paid")).toHaveLength(2); // nothing is hidden or deleted
    expect(findDuplicates(rows)).toEqual([{ kind: "double_paid", maskedEmail: "t***@example.com", paidIds: [first.registrationId, second.registrationId], otherIds: [] }]);
  });

  it("normal retries (failed then paid) and different emails are not flagged", async () => {
    const a = await register(cfg, person("retry@example.com"), deps(sheet));
    const b = await register(cfg, person("retry@example.com"), deps(sheet));
    if (!a.ok || !b.ok) throw new Error("setup");
    await sheet.updatePayment(tab, a.registrationId, { payment_status: "failed", transaction_id: "tx_f", payment_verified_at: "" });
    await pay(sheet, b.registrationId, "tx_ok");
    await register(cfg, person("other@example.com"), deps(sheet));
    expect(findDuplicates(await sheet.listAll(tab))).toEqual([]);
  });
});

describe("maskEmail", () => {
  it("keeps only the first letter and the domain", () => expect(maskEmail("Israel@Example.COM")).toBe("i***@example.com"));
});

import { beforeEach, describe, expect, it } from "vitest";
import { mockProvider, signMockWebhook } from "@/server/payments/mock";
import { manualProvider } from "@/server/payments/manual";
import { handleWebhook } from "@/server/payments/webhook";
import { register } from "@/server/registration";
import { MockSheet } from "@/server/sheets/mock";
import { manualCfg, paidCfg, jlm } from "../helpers/config";

const SECRET = "test-webhook-secret";
const NOW = jlm("2026-10-18T12:00");
const adapter = mockProvider(SECRET);
const cfg = paidCfg();
const tab = cfg.challenge.sheetTabName;
const person = { fullName: "בודקת תשלום", phone: "0501112222", email: "pay@example.com", consents: { terms: true } };

let sheet: MockSheet;
let rid: string;

beforeEach(async () => {
  sheet = new MockSheet(null);
  const r = await register(cfg, person, { sheet, adapter, now: NOW, origin: "http://localhost" });
  if (!r.ok) throw new Error("setup failed");
  rid = r.registrationId;
});

function event(over: Record<string, unknown> = {}) {
  return JSON.stringify({ eventId: "ev_1", type: "payment.succeeded", registrationId: rid, amount: 197, currency: "ILS", transactionId: "tx_1", ...over });
}
const signed = (body: string, at = NOW, secret = SECRET) => new Headers({ "x-mock-signature": signMockWebhook(body, secret, Math.floor(at.getTime() / 1000)) });
const send = (body: string, headers: Headers, now = NOW) => handleWebhook(cfg, sheet, adapter, body, headers, now);
const row = async () => (await sheet.findById(tab, rid))!;

describe("verified payment webhook", () => {
  it("marks the registration paid with transaction id and verification time", async () => {
    const body = event();
    const r = await send(body, signed(body));
    expect(r).toEqual({ status: 200, body: { ok: true, result: "applied" } });
    expect(await row()).toMatchObject({ payment_status: "paid", transaction_id: "tx_1", payment_verified_at: NOW.toISOString() });
  });

  it("duplicate webhook is idempotent", async () => {
    const body = event();
    await send(body, signed(body));
    const again = await send(body, signed(body));
    expect(again.body).toMatchObject({ result: "duplicate" });
    expect((await row()).payment_status).toBe("paid");
  });

  it("rejects a forged signature", async () => {
    const body = event();
    const r = await send(body, signed(body, NOW, "wrong-secret"));
    expect(r.status).toBe(401);
    expect((await row()).payment_status).toBe("pending_payment");
  });

  it("rejects a tampered body (signature over different payload)", async () => {
    const original = event({ amount: 1 });
    const tampered = event();
    const r = await send(tampered, signed(original));
    expect(r.status).toBe(401);
  });

  it("rejects a missing signature", async () => {
    expect((await send(event(), new Headers())).status).toBe(401);
  });

  it("rejects a replayed (stale) webhook", async () => {
    const body = event();
    const old = new Date(NOW.getTime() - 10 * 60_000);
    const r = await send(body, signed(body, old));
    expect(r.status).toBe(401);
  });

  it("rejects amount or currency mismatch", async () => {
    for (const over of [{ amount: 1 }, { currency: "USD" }]) {
      const body = event(over);
      const r = await send(body, signed(body));
      expect(r).toEqual({ status: 422, body: { ok: false, code: "amount_mismatch" } });
    }
    expect((await row()).payment_status).toBe("pending_payment");
  });

  it("rejects unknown registration ids", async () => {
    const body = event({ registrationId: "00000000-0000-0000-0000-000000000000" });
    expect((await send(body, signed(body))).body).toMatchObject({ code: "unknown_registration" });
  });

  it("a second, different transaction for an already-paid registration is a conflict", async () => {
    const a = event();
    await send(a, signed(a));
    const b = event({ eventId: "ev_2", transactionId: "tx_2" });
    expect((await send(b, signed(b))).body).toMatchObject({ code: "transaction_conflict" });
    expect((await row()).transaction_id).toBe("tx_1");
  });

  it("a failed payment marks failed; a failure after success never revokes paid", async () => {
    const f = event({ type: "payment.failed", transactionId: "tx_f" });
    await send(f, signed(f));
    expect((await row()).payment_status).toBe("failed");
    const ok = event({ eventId: "ev_ok", transactionId: "tx_ok" });
    await send(ok, signed(ok));
    expect((await row()).payment_status).toBe("paid");
    const lateFail = event({ eventId: "ev_late", type: "payment.failed", transactionId: "tx_ok" });
    await send(lateFail, signed(lateFail));
    expect((await row()).payment_status).toBe("paid");
  });

  it("an event cannot mark a manual-verification registration as paid", async () => {
    const mcfg = manualCfg();
    const r = await register(mcfg, person, { sheet, adapter: manualProvider("https://example.com/p"), now: NOW, origin: "http://x" });
    if (!r.ok) throw new Error();
    const body = event({ registrationId: r.registrationId });
    const res = await handleWebhook(mcfg, sheet, adapter, body, signed(body), NOW);
    expect(res.body).toMatchObject({ code: "provider_mismatch" });
  });

  it("returns 503 (provider retries) when the sheet is unavailable", async () => {
    const body = event();
    process.env.MOCK_SHEETS_FAIL = "1";
    try {
      expect((await send(body, signed(body))).status).toBe(503);
    } finally {
      delete process.env.MOCK_SHEETS_FAIL;
    }
  });
});

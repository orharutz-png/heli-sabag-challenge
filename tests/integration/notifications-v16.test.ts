import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resolveConfig } from "@/config/resolve";
import { MockSheet } from "@/server/sheets/mock";
import { deliver, outboxSummary, outboxTab, paymentApprovedEmail, registrationEmail, retryPending, OUTBOX_HEADERS } from "@/server/notify/notifications";
import { handleGrowNotification, GROW_LOG_HEADERS } from "@/server/payments/grow-notify";
import type { RegistrationRow } from "@/server/sheets/types";
import { raw, withChanges } from "../helpers/config";

const cfg = resolveConfig(
  withChanges(raw.manual, (c) => {
    c.notifications = { registrationEmail: { enabled: true, to: ["office@example.com"], subject: null }, paymentApprovedEmail: { enabled: false, to: ["office@example.com"], subject: null } };
  }),
);
const row = (over: Partial<RegistrationRow> = {}): RegistrationRow => ({
  registration_id: "11111111-2222-3333-4444-555555555555", cohort_id: cfg.challenge.cohortId, created_at: "2026-11-03T18:30:00.000Z", full_name: "דנה <b>כהן</b>", phone: "0501112222", email: "dana@example.com",
  challenge_type: "paid", payment_status: "pending_manual_verification", payment_provider: "manual", transaction_id: "", payment_verified_at: "", consent_record: "", ...over,
});
const send = () => ({ to: ["office@example.com"], ...registrationEmail(cfg, row(), { utm_source: "facebook", utm_campaign: "nov" }, "https://site/admin", "preview") });
let sheet: MockSheet;
let calls: { headers: Record<string, string>; body: Record<string, unknown> }[];
const ok = () => vi.fn(async (_u: unknown, init: RequestInit) => {
  calls.push({ headers: init.headers as Record<string, string>, body: JSON.parse(String(init.body)) });
  return new Response(JSON.stringify({ id: `email_${calls.length}` }), { status: 200 });
});

beforeEach(() => {
  sheet = new MockSheet(null);
  calls = [];
  process.env.RESEND_API_KEY = "re_test_0123456789abcdef";
  process.env.NOTIFY_FROM = "התראות האתר <notify@example.com>";
});
afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.RESEND_API_KEY;
  delete process.env.NOTIFY_FROM;
  delete process.env.APP_ENV;
});
const NOW = new Date("2026-11-03T18:31:00.000Z");
const statuses = async () => (await sheet.listLog(outboxTab(cfg))).map((r) => r[OUTBOX_HEADERS.indexOf("status")]);

describe("v1.6 registration emails", () => {
  it("one email per registration, with an idempotency key; a second attempt is skipped", async () => {
    vi.stubGlobal("fetch", ok());
    expect(await deliver(cfg, sheet, row().registration_id, "registration", send, NOW)).toBe("sent");
    expect(await deliver(cfg, sheet, row().registration_id, "registration", send, NOW)).toBe("skipped_already_sent");
    expect(calls).toHaveLength(1);
    expect(calls[0]!.headers["idempotency-key"]).toBe(`registration/${cfg.challenge.cohortId}/${row().registration_id}`);
    expect(calls[0]!.body).toMatchObject({ from: "התראות האתר <notify@example.com>", to: ["office@example.com"] });
    expect(await statuses()).toEqual(["sent"]);
  });

  it("a failure never throws, is recorded, and a controlled retry sends exactly once", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ name: "internal_server_error" }), { status: 500 })));
    await sheet.ensureTab(cfg.challenge.sheetTabName);
    await sheet.append(cfg.challenge.sheetTabName, row());
    expect(await deliver(cfg, sheet, row().registration_id, "registration", send, NOW)).toBe("failed");
    expect((await outboxSummary(cfg, sheet))[0]).toMatchObject({ sent: false, attempts: 1, lastError: "http_500_internal_server_error" });
    vi.stubGlobal("fetch", ok());
    expect(await retryPending(cfg, sheet, { sourceOf: async () => undefined, adminUrl: null, appEnv: "preview", now: NOW })).toBe(1);
    expect(await retryPending(cfg, sheet, { sourceOf: async () => undefined, adminUrl: null, appEnv: "preview", now: NOW })).toBe(0);
    expect(calls).toHaveLength(1);
  });

  it("gives up after 5 failed attempts", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("down"); }));
    for (let i = 0; i < 5; i++) expect(await deliver(cfg, sheet, "r1", "registration", send, NOW)).toBe("failed");
    expect(await deliver(cfg, sheet, "r1", "registration", send, NOW)).toBe("gave_up");
  });

  it("without a configured service: recorded once as not_configured, nothing sent", async () => {
    delete process.env.RESEND_API_KEY;
    const f = ok();
    vi.stubGlobal("fetch", f);
    expect(await deliver(cfg, sheet, "r1", "registration", send, NOW)).toBe("not_configured");
    expect(await deliver(cfg, sheet, "r1", "registration", send, NOW)).toBe("not_configured");
    expect(f).not.toHaveBeenCalled();
    expect(await statuses()).toEqual(["not_configured"]);
  });

  it("content: escaped, Israel time, status wording, source, admin link — no tokens, access links or passwords", () => {
    const m = registrationEmail(cfg, row(), { utm_source: "facebook", utm_campaign: "nov", click_id: "fbclid" }, "https://site/admin", "production");
    expect(m.subject).toBe(`הרשמה חדשה - ${cfg.challenge.name}`);
    expect(m.html).toContain("דנה &lt;b&gt;כהן&lt;/b&gt;");
    expect(m.html).not.toContain("<b>כהן</b>");
    expect(m.text).toContain("20:30");
    expect(m.text).toContain("התשלום טרם אומת");
    expect(m.text).toContain("utm_campaign: nov");
    expect(m.html).toContain('href="https://site/admin"');
    expect(m.html + m.text).not.toMatch(/\/access\/|password|סיסמה|token/i);
    const pre = registrationEmail(cfg, row({ payment_status: "pre_registered", payment_provider: "" }), undefined, null, "production");
    expect(pre.text).toContain("הרשמה מוקדמת");
    expect(pre.text).toContain("לא בוצע תשלום");
    expect(pre.text).toContain("כניסה ישירה");
    expect(pre.html).not.toContain("לממשק ניהול");
    expect(registrationEmail(cfg, row(), undefined, null, "preview").subject).toMatch(/^\[בדיקה · Preview\] /);
    // Deterministic payload (Resend requires the identical payload for the same idempotency key).
    expect(registrationEmail(cfg, row(), undefined, null, "preview")).toEqual(registrationEmail(cfg, row(), undefined, null, "preview"));
  });

  it("payment-approved email is prepared and off by default", () => {
    expect(cfg.notifications!.paymentApprovedEmail!.enabled).toBe(false);
    const m = paymentApprovedEmail(cfg, row(), { id: "5001", sum: "97" }, "or", "2026-11-03T18:40:00.000Z", null, "production");
    expect(m.subject).toBe(`תשלום אושר - ${cfg.challenge.name}`);
    expect(m.text).toContain("5001");
    expect(m.html + m.text).not.toMatch(/\/access\/|cardSuffix|4580/);
  });
});

describe("v1.6 simulated Grow notification (test tool)", () => {
  it("links like a real one but is labeled simulation everywhere", async () => {
    await sheet.ensureTab(cfg.challenge.sheetTabName);
    await sheet.append(cfg.challenge.sheetTabName, row());
    const body = JSON.stringify({ err: "", status: "1", data: { statusCode: "2", sum: String(cfg.registration.paid!.price), transactionId: "SIM-1", payerPhone: "0501112222" } });
    const growCfg = resolveConfig(withChanges(raw.manual, (c) => { c.registration.paid = { ...c.registration.paid!, growNotify: { enabled: true, paymentLinkProcessId: null } }; }));
    const r = await handleGrowNotification(growCfg, sheet, { raw: body, contentType: "application/json", sourceIp: "simulation", simulatedBy: "or" }, NOW);
    expect(r.body).toMatchObject({ result: "linked" });
    const l = (await sheet.listLog(`${growCfg.challenge.sheetTabName} · Grow`))[0]!;
    expect(l[GROW_LOG_HEADERS.indexOf("source_ip_published")]).toBe("simulation");
    expect(l[GROW_LOG_HEADERS.indexOf("note")]).toMatch(/SIMULATION by or/);
    expect((await sheet.findById(cfg.challenge.sheetTabName, row().registration_id))!.payment_status).toBe("pending_manual_verification");
  });
});

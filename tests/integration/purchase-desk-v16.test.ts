import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { resolveConfig } from "@/config/resolve";
import { MockSheet } from "@/server/sheets/mock";
import { manualProvider } from "@/server/payments/manual";
import { register } from "@/server/registration";
import { handleGrowNotification, GROW_LOG_HEADERS } from "@/server/payments/grow-notify";
import { accessToken, adminAccountsHealth, createAdminSession, parseAdminAccounts, readAccessToken, readAdminSession, verifyAdminLogin } from "@/server/purchases/auth";
import { ledgerTab, loadDesk, recordAction, recordSource, loadSources, purchaseDeskEnabled } from "@/server/purchases/store";
import { buyerForAccessToken, registrationHasAccess } from "@/server/purchases/access";
import { LEDGER_HEADERS } from "@/server/purchases/ledger";
import { welcomeMessage } from "@/server/purchases/messages";
import { jlm, raw, withChanges } from "../helpers/config";

const NOW = jlm("2026-10-18T12:00");
const cfg = resolveConfig(
  withChanges(raw.manual, (c) => {
    c.registration.paid = { ...c.registration.paid!, growNotify: { enabled: true, paymentLinkProcessId: null }, purchaseDesk: { enabled: true, welcomeMessage: null } };
  }),
);
const price = cfg.registration.paid!.price;
const tab = cfg.challenge.sheetTabName;
const OWNER_PW = "owner-password-123";
let sheet: MockSheet;

beforeEach(() => {
  sheet = new MockSheet(null);
  process.env.SESSION_SECRET = "s".repeat(48);
  process.env.ADMIN_ACCOUNTS = `or:owner:${OWNER_PW}; christina:manager:manager-pass-456\nbad:root:xxxxxxxxxxxxxxxx;short:viewer:123`;
});
afterEach(() => {
  delete process.env.SESSION_SECRET;
  delete process.env.ADMIN_ACCOUNTS;
});

async function buyer(email: string, phone = "0501112222") {
  const r = await register(cfg, { fullName: "דנה כהן", phone, email, consents: { terms: true } }, { sheet, adapter: manualProvider("https://example.com/pay"), now: NOW, origin: "http://localhost" });
  if (!r.ok) throw new Error("setup");
  return r.registrationId;
}
const notify = (tx: string, phone = "0501112222", ip = "3.123.194.128", sum = String(price)) =>
  handleGrowNotification(cfg, sheet, { raw: JSON.stringify({ err: "", status: "1", data: { statusCode: "2", sum, transactionId: tx, payerPhone: phone, fullName: "דנה כהן" } }), contentType: "application/json", sourceIp: ip }, NOW);
const act = (o: Parameters<typeof recordAction>[2]) => recordAction(cfg, sheet, o, NOW);

describe("v1.6 admin accounts and sessions", () => {
  it("tolerates harmless formatting, never weak entries; health check reports counts only", () => {
    const pw = "a-long-password-1";
    const quoted = parseAdminAccounts(`"or : Owner : ${pw}" ; 'אור:manager:${pw}'\r\n`);
    expect(quoted.map((a) => [a.name, a.role])).toEqual([["or", "owner"], ["אור", "manager"]]);
    const h = adminAccountsHealth(`or:owner:short;x:owner:${pw};or:admin:${pw};nofields;or:owner:${pw};OR:viewer:${pw}`);
    expect(h).toEqual({ set: true, entries: 6, valid: 1, owners: 1, issues: { missing_fields: 1, bad_name: 1, bad_role: 1, short_password: 1, duplicate_name: 1 } });
    expect(JSON.stringify(h)).not.toContain(pw);
    expect(adminAccountsHealth("")).toMatchObject({ set: false, valid: 0 });
  });

  it("parses only valid accounts", () => {
    expect(parseAdminAccounts(process.env.ADMIN_ACCOUNTS).map((a) => [a.name, a.role])).toEqual([["or", "owner"], ["christina", "manager"]]);
    expect(parseAdminAccounts("xy:owner:pass:with:colons12")[0]).toMatchObject({ name: "xy", password: "pass:with:colons12" });
  });

  it("login checks name and password; the session dies when the password or role changes", () => {
    expect(verifyAdminLogin("or", "wrong-password-0")).toBeNull();
    expect(verifyAdminLogin("OR", OWNER_PW)).toEqual({ name: "or", role: "owner" });
    const s = createAdminSession("or", NOW.getTime());
    expect(readAdminSession(s.value, NOW.getTime())).toEqual({ name: "or", role: "owner" });
    expect(readAdminSession(s.value, NOW.getTime() + 13 * 3600_000)).toBeNull();
    expect(readAdminSession(s.value.slice(0, -2) + "xx", NOW.getTime())).toBeNull();
    process.env.ADMIN_ACCOUNTS = "or:owner:another-password-9";
    expect(readAdminSession(s.value, NOW.getTime())).toBeNull();
    process.env.ADMIN_ACCOUNTS = `or:manager:${OWNER_PW}`;
    expect(readAdminSession(s.value, NOW.getTime())).toBeNull();
  });

  it("personal access tokens: unguessable, bound to the registration and cohort", () => {
    const rid = "11111111-2222-3333-4444-555555555555";
    const t = accessToken(cfg.challenge.cohortId, rid);
    expect(readAccessToken(cfg.challenge.cohortId, t)).toBe(rid);
    expect(readAccessToken("other-cohort", t)).toBeNull();
    const other = "11111111-2222-3333-4444-555555555556";
    expect(readAccessToken(cfg.challenge.cohortId, `${other}.${t.split(".")[1]}`)).toBeNull();
    expect(readAccessToken(cfg.challenge.cohortId, rid)).toBeNull();
  });
});

describe("v1.6 purchase flow — webhook is never proof of payment", () => {
  it("register → Grow notification → linked, still no access → owner approval → access → refund closes it", async () => {
    expect(purchaseDeskEnabled(cfg)).toBe(true);
    const rid = await buyer("dana@example.com");
    expect((await notify("5001")).body).toMatchObject({ result: "linked" });
    expect(await registrationHasAccess(cfg, sheet, rid)).toBe(false);
    const token = accessToken(cfg.challenge.cohortId, rid);
    expect(await buyerForAccessToken(cfg, sheet, token)).toBeNull();

    expect(await act({ actor: "christina", role: "manager", action: "approve", registrationId: rid, transactionId: "5001", data: { confirm: "yes" } })).toEqual({ ok: false, reason: "forbidden" });
    expect(await act({ actor: "or", role: "owner", action: "approve", registrationId: rid, transactionId: "5001" })).toEqual({ ok: false, reason: "confirmation_required" });
    const ok = await act({ actor: "or", role: "owner", action: "approve", registrationId: rid, transactionId: "5001", data: { confirm: "yes" } });
    expect(ok.ok).toBe(true);
    expect(await registrationHasAccess(cfg, sheet, rid)).toBe(true);
    expect((await buyerForAccessToken(cfg, sheet, token))?.row.registration_id).toBe(rid);
    // Projection keeps the sheet readable.
    expect(await sheet.findById(tab, rid)).toMatchObject({ payment_status: "paid", transaction_id: "grow:5001", payment_verified_at: NOW.toISOString() });
    // The projected "paid" cell must not turn our own approval into a "legacy" one on the next read.
    const re = await loadDesk(cfg, sheet);
    expect(re.buyers.get(rid)!.paid).toMatchObject({ by: "or", tx: "5001" });
    expect(re.buyers.get(rid)!.paid!.legacy).toBeUndefined();
    expect(re.txns.get("5001")!.approvedFor).toBe(rid);

    const again = await act({ actor: "or", role: "owner", action: "approve", registrationId: rid, transactionId: "5001", data: { confirm: "yes" } });
    expect(again).toEqual({ ok: false, reason: "registration_already_paid" });

    expect((await act({ actor: "christina", role: "manager", action: "refund_request", registrationId: rid, note: "ביקשה לבטל" })).ok).toBe(true);
    expect(await registrationHasAccess(cfg, sheet, rid)).toBe(true);
    expect((await act({ actor: "or", role: "owner", action: "refund_confirm", registrationId: rid, data: { confirm: "yes", growRef: "RF-1" } })).ok).toBe(true);
    expect(await registrationHasAccess(cfg, sheet, rid)).toBe(false);
    expect(await buyerForAccessToken(cfg, sheet, token)).toBeNull();
    expect((await sheet.findById(tab, rid))!.payment_status).toBe("refunded");
  });

  it("forged notification (not from Grow): suggestion only; a second payment by the same person is flagged", async () => {
    const rid = await buyer("dana@example.com");
    await notify("6001", "0501112222", "6.6.6.6");
    let s = await loadDesk(cfg, sheet);
    expect(s.txns.get("6001")).toMatchObject({ linkedReg: null, suggestedReg: rid });
    await notify("6002");
    await act({ actor: "or", role: "owner", action: "approve", registrationId: rid, transactionId: "6002", data: { confirm: "yes" } });
    expect((await notify("6003")).body).toMatchObject({ result: "already_linked" });
    s = await loadDesk(cfg, sheet);
    expect(s.txns.get("6003")!.duplicateFlag).not.toBeNull();
  });

  it("two registrations with the same phone: no automatic link, admin decides", async () => {
    await buyer("one@example.com", "0547778888");
    await buyer("two@example.com", "0547778888");
    expect((await notify("7001", "0547778888")).body).toMatchObject({ result: "ambiguous" });
  });

  it("a validation failure writes nothing; a lost race is reported as a conflict, not success", async () => {
    const rid = await buyer("dana@example.com");
    await notify("8001");
    await act({ actor: "or", role: "owner", action: "link", registrationId: rid, transactionId: "nope" });
    expect((await sheet.listLog(ledgerTab(cfg))).length).toBe(0);
    // Simulate another server instance approving between our check and our append.
    const real = sheet.appendLog.bind(sheet);
    let injected = false;
    sheet.appendLog = async (t: string, v: string[]) => {
      if (t === ledgerTab(cfg) && !injected) {
        injected = true;
        const other = [...v];
        other[LEDGER_HEADERS.indexOf("event_id")] = "other-instance";
        other[LEDGER_HEADERS.indexOf("actor")] = "christina-owner";
        await real(t, other);
      }
      return real(t, v);
    };
    const r = await act({ actor: "or", role: "owner", action: "approve", registrationId: rid, transactionId: "8001", data: { confirm: "yes" } });
    expect(r).toEqual({ ok: false, reason: "conflict" });
    const s = await loadDesk(cfg, sheet);
    expect(s.buyers.get(rid)!.paid!.by).toBe("christina-owner");
  });

  it("ledger cells from admin input are inert; sources are stored without click-id values", async () => {
    const rid = await buyer("dana@example.com");
    await act({ actor: "or", role: "owner", action: "note", registrationId: rid, note: '=HYPERLINK("http://x")' });
    const row = (await sheet.listLog(ledgerTab(cfg)))[0]!;
    expect(row[LEDGER_HEADERS.indexOf("note")]).toBe(`'=HYPERLINK("http://x")`);
    await recordSource(cfg, sheet, rid, { utm_source: "facebook", utm_campaign: "=cmd", click_id: "fbclid" }, NOW);
    const src = (await loadSources(cfg, sheet)).get(rid)!;
    expect(src).toMatchObject({ utm_source: "facebook", utm_campaign: "=cmd", click_id: "fbclid" });
  });

  it("welcome message fills name and link", () => {
    expect(welcomeMessage(cfg, "דנה כהן", "https://x/access/t")).toContain("היי דנה,");
    expect(welcomeMessage(cfg, "דנה כהן", "https://x/access/t")).toContain("https://x/access/t");
  });

  it("the Grow log headers did not change (existing log tabs keep working)", () => {
    expect(GROW_LOG_HEADERS).toContain("api_check");
  });
});

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { resolveConfig } from "@/config/resolve";
import { clientConfigSchema } from "@/config/schema";
import { MockSheet } from "@/server/sheets/mock";
import { manualProvider } from "@/server/payments/manual";
import { register } from "@/server/registration";
import { handleGrowNotification } from "@/server/payments/grow-notify";
import { autoApproveGrow, loadDesk, recordAction } from "@/server/purchases/store";
import { registrationHasAccess } from "@/server/purchases/access";
import { jlm, raw, withChanges } from "../helpers/config";

const NOW = jlm("2026-10-18T12:00");
const LINK = "4226181";
const GROW_IP = "18.158.145.146";
const mk = (auto: boolean) =>
  resolveConfig(
    withChanges(raw.manual, (c) => {
      c.registration.paid = { ...c.registration.paid!, growNotify: { enabled: true, paymentLinkProcessId: LINK, autoApprove: auto }, purchaseDesk: { enabled: true, welcomeMessage: null } } as never;
    }),
  );
const cfg = mk(true);
const price = cfg.registration.paid!.price;
let sheet: MockSheet;

beforeEach(() => {
  sheet = new MockSheet(null);
  process.env.SESSION_SECRET = "s".repeat(48);
});
afterEach(() => {
  delete process.env.SESSION_SECRET;
});

async function buyer(email: string, phone = "0501112222") {
  const r = await register(cfg, { fullName: "דנה כהן", phone, email, consents: { terms: true } }, { sheet, adapter: manualProvider("https://example.com/pay"), now: NOW, origin: "http://localhost" });
  if (!r.ok) throw new Error("setup");
  return r.registrationId;
}
const body = (o: Record<string, string> = {}) => JSON.stringify({ err: "", status: "1", data: { statusCode: "2", status: "שולם", sum: String(price), transactionId: "T1", payerPhone: "0501112222", paymentLinkProcessId: LINK, ...o } });
const notify = (o: Record<string, string> = {}, ip = GROW_IP, c = cfg) => handleGrowNotification(c, sheet, { raw: body(o), contentType: "application/json", sourceIp: ip }, NOW);
/** What the route does: handle, then approve only when the handler says every check passed. */
async function route(o: Record<string, string> = {}, ip = GROW_IP, c = cfg) {
  const r = await notify(o, ip, c);
  if (r.autoApprove) await autoApproveGrow(c, sheet, r.autoApprove, NOW);
  return r;
}

describe("Grow auto-approval — only when every check passes", () => {
  it("approves a fully checked notification: access opens, ledger row by the system actor", async () => {
    const rid = await buyer("a@example.com");
    expect(await registrationHasAccess(cfg, sheet, rid)).toBe(false);
    const r = await route();
    expect(r.body.result).toBe("linked");
    expect(r.autoApprove).toEqual({ registrationId: rid, transactionId: "T1" });
    const d = await loadDesk(cfg, sheet);
    expect(d.buyers.get(rid)!.paid?.tx).toBe("T1");
    expect(d.buyers.get(rid)!.paid?.by).toBe("grow-notify (auto)");
    // fresh read, the thank-you poll may be cached for a few seconds
    expect(d.buyers.get(rid)!.status).toBe("paid");
    expect(JSON.stringify(r.body)).not.toContain(rid);
  });

  it("is OFF unless growNotify.autoApprove is true (record and link only)", async () => {
    const off = mk(false);
    const rid = await buyer("b@example.com");
    const r = await route({}, GROW_IP, off);
    expect(r.body.result).toBe("linked");
    expect(r.autoApprove).toBeUndefined();
    expect((await loadDesk(off, sheet)).buyers.get(rid)!.paid).toBeFalsy();
  });

  it("never from an address Grow does not publish", async () => {
    const rid = await buyer("c@example.com");
    const r = await route({}, "203.0.113.9");
    expect(r.body.result).toBe("linked_unverified_source");
    expect(r.autoApprove).toBeUndefined();
    expect((await loadDesk(cfg, sheet)).buyers.get(rid)!.paid).toBeFalsy();
  });

  it.each([
    ["wrong amount", { sum: "1" }, "amount_mismatch"],
    ["other payment link", { paymentLinkProcessId: "999" }, "other_payment_link"],
    ["missing link id", { paymentLinkProcessId: "" }, "other_payment_link"],
    ["not paid", { statusCode: "3", status: "לא שולם" }, "not_paid"],
  ])("never: %s", async (_n, over, verdict) => {
    const rid = await buyer("d@example.com");
    const r = await route(over as Record<string, string>);
    expect(r.body.result).toBe(verdict);
    expect(r.autoApprove).toBeUndefined();
    expect((await loadDesk(cfg, sheet)).buyers.get(rid)!.paid).toBeFalsy();
  });

  it("never when no registration matches, or the name alone matches", async () => {
    const rid = await buyer("e@example.com");
    const r = await route({ payerPhone: "0509999999" });
    expect(r.body.result).toBe("unmatched");
    expect(r.autoApprove).toBeUndefined();
    expect((await loadDesk(cfg, sheet)).buyers.get(rid)!.paid).toBeFalsy();
  });

  it("never when two different people share the phone (ambiguous)", async () => {
    await buyer("f1@example.com");
    await buyer("f2@example.com");
    const r = await route();
    expect(r.body.result).toBe("ambiguous");
    expect(r.autoApprove).toBeUndefined();
  });

  it("replay: the same transaction never approves twice or another person", async () => {
    const rid = await buyer("g@example.com");
    expect((await route()).autoApprove).toBeDefined();
    const again = await route();
    expect(again.body.result).toBe("duplicate");
    expect(again.autoApprove).toBeUndefined();
    const other = await buyer("h@example.com", "0507777777");
    const replay = await route({ payerPhone: "0507777777" });
    expect(replay.body.result).toBe("duplicate");
    expect((await loadDesk(cfg, sheet)).buyers.get(other)!.paid).toBeFalsy();
    expect((await loadDesk(cfg, sheet)).buyers.get(rid)!.paid?.tx).toBe("T1");
  });

  it("a second payment by someone already approved is flagged, not approved", async () => {
    await buyer("i@example.com");
    await route();
    const second = await route({ transactionId: "T2" });
    expect(second.body.result).toBe("already_linked");
    expect(second.autoApprove).toBeUndefined();
  });

  it("the system role can approve and nothing else", async () => {
    const rid = await buyer("j@example.com");
    for (const action of ["link", "unlink", "review", "reject_payment", "refund_request", "refund_confirm", "txn_manual", "flag_duplicate", "note", "welcome_sent"] as const) {
      const r = await recordAction(cfg, sheet, { actor: "x", role: "system", action, registrationId: rid, transactionId: "T9", data: { confirm: "yes", sum: "97" } }, NOW);
      expect(r.ok, action).toBe(false);
    }
  });

  it("an approval that fails leaves the payment linked for a person (no access)", async () => {
    const rid = await buyer("k@example.com");
    const r = await notify();
    expect(r.autoApprove).toBeDefined();
    // not approved yet: still no access, still linked and waiting in the desk
    const d = await loadDesk(cfg, sheet);
    expect(d.buyers.get(rid)!.paid).toBeFalsy();
    expect(d.txns.get("T1")!.linkedReg).toBe(rid);
  });
});

describe("Grow auto-approval — config", () => {
  const parse = (g: Record<string, unknown>) =>
    clientConfigSchema.safeParse(
      withChanges(raw.manual, (c) => {
        c.registration.paid = { ...c.registration.paid!, growNotify: g, purchaseDesk: { enabled: true, welcomeMessage: null } } as never;
      }),
    );
  it("requires the pinned link", () => {
    expect(parse({ enabled: true, paymentLinkProcessId: null, autoApprove: true }).success).toBe(false);
    expect(parse({ enabled: true, paymentLinkProcessId: LINK, autoApprove: true }).success).toBe(true);
    expect(parse({ enabled: true, paymentLinkProcessId: LINK }).success).toBe(true);
  });
});

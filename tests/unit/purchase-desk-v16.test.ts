import { describe, expect, it } from "vitest";
import { buyerStatus, check, fold, hasAccess, LEDGER_HEADERS, ledgerRowValues, txStatus, type LedgerEvent } from "@/server/purchases/ledger";
import { GROW_LOG_HEADERS } from "@/server/payments/grow-notify";
import type { RegistrationRow } from "@/server/sheets/types";
import { waLink, waNumber } from "@/server/purchases/messages";

const C = "c1";
const reg = (id: string, over: Partial<RegistrationRow> = {}): RegistrationRow => ({
  registration_id: id, cohort_id: C, created_at: "2026-11-03T10:00:00.000Z", full_name: `שם ${id}`, phone: "0501112222", email: `${id}@example.com`,
  challenge_type: "paid", payment_status: "pending_manual_verification", payment_provider: "manual", transaction_id: "", payment_verified_at: "", consent_record: "", ...over,
});
const grow = (tx: string, verdict: string, rid = "", over: Record<string, string> = {}) => {
  const rec: Record<string, string> = { received_at: "2026-11-03T10:05:00.000Z", transaction_id: tx, verdict, registration_id: rid, match_basis: "phone", sum: "97", status_code: "2", full_name: "דנה", phone: "0501112222", source_ip_published: verdict === "linked" ? "yes" : "no", ...over };
  return GROW_LOG_HEADERS.map((h) => rec[h] ?? "");
};
let n = 0;
const ev = (action: LedgerEvent["action"], o: Partial<LedgerEvent> = {}): LedgerEvent => ({ at: `2026-11-03T11:${String(n).padStart(2, "0")}:00.000Z`, eventId: `e${++n}`, actor: "or", role: "owner", action, registrationId: "", transactionId: "", data: {}, note: "", ...o });
const run = (rows: RegistrationRow[], growLog: string[][], events: LedgerEvent[]) =>
  fold({ rows, growHeaders: GROW_LOG_HEADERS, growLog, ledger: events.map(ledgerRowValues), cohortId: C, price: 97 });

describe("v1.6 purchase desk — fold", () => {
  it("registration without payment info → pending_payment; webhook link → payment_notification_received (no access)", () => {
    expect(run([reg("a")], [], []).buyers.get("a")!.status).toBe("pending_payment");
    const s = run([reg("a")], [grow("1", "linked", "a")], []);
    expect(s.buyers.get("a")!.status).toBe("payment_notification_received");
    expect(hasAccess(s.buyers.get("a"))).toBe(false);
  });

  it("a notification from an unknown address is only a suggestion, never a link", () => {
    const s = run([reg("a")], [grow("1", "linked_unverified_source", "a")], []);
    expect(s.txns.get("1")).toMatchObject({ linkedReg: null, suggestedReg: "a" });
    expect(txStatus(s, s.txns.get("1")!)).toBe("unmatched_payment");
  });

  it("approval needs an owner, an explicit Grow check, a linked transaction and the right amount", () => {
    const rows = [reg("a")];
    const g = [grow("1", "linked", "a")];
    const s0 = run(rows, g, []);
    expect(check(s0, ev("approve", { role: "manager", registrationId: "a", transactionId: "1", data: { confirm: "yes" } }), 97)).toBe("forbidden");
    expect(check(s0, ev("approve", { registrationId: "a", transactionId: "1" }), 97)).toBe("confirmation_required");
    expect(check(run(rows, [grow("1", "unmatched")], []), ev("approve", { registrationId: "a", transactionId: "1", data: { confirm: "yes" } }), 97)).toBe("transaction_not_linked_to_registration");
    const ok = run(rows, g, [ev("approve", { registrationId: "a", transactionId: "1", data: { confirm: "yes" } })]);
    expect(ok.buyers.get("a")!.status).toBe("paid");
    expect(hasAccess(ok.buyers.get("a"))).toBe(true);
  });

  it("double approval: the second is ignored and reported", () => {
    const e1 = ev("approve", { registrationId: "a", transactionId: "1", data: { confirm: "yes" } });
    const e2 = ev("approve", { actor: "christina", registrationId: "a", transactionId: "1", data: { confirm: "yes" } });
    const s = run([reg("a")], [grow("1", "linked", "a")], [e1, e2]);
    expect(s.results.get(e1.eventId)).toEqual({ applied: true });
    expect(s.results.get(e2.eventId)).toEqual({ applied: false, reason: "registration_already_paid" });
    expect(s.buyers.get("a")!.paid!.by).toBe("or");
  });

  it("one transaction can never belong to two registrations", () => {
    const s = run([reg("a"), reg("b", { phone: "0523334444" })], [grow("1", "linked", "a")], [ev("link", { registrationId: "b", transactionId: "1" })]);
    expect([...s.results.values()][0]).toEqual({ applied: false, reason: "transaction_linked_elsewhere" });
    const moved = run([reg("a"), reg("b")], [grow("1", "linked", "a")], [ev("unlink", { transactionId: "1" }), ev("link", { registrationId: "b", transactionId: "1" })]);
    expect(moved.txns.get("1")!.linkedReg).toBe("b");
    expect(moved.buyers.get("a")!.txIds).toEqual([]);
    // An approved transaction cannot be unlinked or re-linked.
    const appr = run([reg("a"), reg("b")], [grow("1", "linked", "a")], [ev("approve", { registrationId: "a", transactionId: "1", data: { confirm: "yes" } }), ev("unlink", { transactionId: "1" })]);
    expect([...appr.results.values()][1]).toEqual({ applied: false, reason: "transaction_approved" });
  });

  it("wrong amount is never approvable; a second payment is a possible duplicate", () => {
    const wrong = run([reg("a")], [grow("1", "amount_mismatch", "", { sum: "1" })], [ev("link", { registrationId: "a", transactionId: "1" }), ev("approve", { registrationId: "a", transactionId: "1", data: { confirm: "yes" } })]);
    expect(txStatus(wrong, wrong.txns.get("1")!)).toBe("wrong_amount");
    expect([...wrong.results.values()][1]).toEqual({ applied: false, reason: "wrong_amount" });
    const two = run([reg("a")], [grow("1", "linked", "a"), grow("2", "already_linked")], [ev("link", { registrationId: "a", transactionId: "2" })]);
    expect(two.buyers.get("a")!.status).toBe("possible_duplicate");
  });

  it("repeated notifications (same transaction) are one transaction", () => {
    const s = run([reg("a")], [grow("1", "linked", "a"), grow("1", "linked", "a")], []);
    expect(s.txns.size).toBe(1);
    expect(s.buyers.get("a")!.txIds).toEqual(["1"]);
  });

  it("payment without registration stays unmatched; manual entry works and is not approved by itself", () => {
    const s = run([reg("a")], [grow("9", "unmatched")], [ev("txn_manual", { role: "manager", transactionId: "77", data: { sum: "97", phone: "0501112222" } })]);
    expect(txStatus(s, s.txns.get("9")!)).toBe("unmatched_payment");
    expect(s.txns.get("77")).toMatchObject({ source: "manual_entry", enteredBy: "or", approvedFor: null });
    expect(check(s, ev("txn_manual", { transactionId: "77", data: { sum: "97" } }), 97)).toBe("transaction_exists");
    expect(check(s, ev("txn_manual", { transactionId: "=1+1", data: { sum: "97" } }), 97)).toBe("invalid_transaction_id");
  });

  it("refund: requested ≠ done; done needs an owner, a Grow reference and confirmation; access closes only then", () => {
    const base = [ev("approve", { registrationId: "a", transactionId: "1", data: { confirm: "yes" } }), ev("refund_request", { role: "manager", registrationId: "a" })];
    const pending = run([reg("a")], [grow("1", "linked", "a")], base);
    expect(pending.buyers.get("a")!.status).toBe("refund_pending");
    expect(hasAccess(pending.buyers.get("a"))).toBe(true);
    expect(check(pending, ev("refund_confirm", { registrationId: "a", data: { confirm: "yes", growRef: "R123" }, role: "manager" }), 97)).toBe("forbidden");
    expect(check(pending, ev("refund_confirm", { registrationId: "a", data: { confirm: "yes" } }), 97)).toBe("refund_reference_required");
    const done = run([reg("a")], [grow("1", "linked", "a")], [...base, ev("refund_confirm", { registrationId: "a", data: { confirm: "yes", growRef: "R123" } })]);
    expect(done.buyers.get("a")!.status).toBe("refunded");
    expect(hasAccess(done.buyers.get("a"))).toBe(false);
  });

  it("pre-registrations, free and duplicate rows are listed but can't take payments", () => {
    const s = run([reg("p", { payment_status: "pre_registered", payment_provider: "" })], [grow("1", "linked", "p")], [ev("link", { registrationId: "p", transactionId: "1" })]);
    expect(s.buyers.get("p")!.status).toBe("pre_registered");
    expect(s.txns.get("1")!.linkedReg).toBeNull();
    expect([...s.results.values()][0]!.reason).toBe("registration_not_purchasable");
  });

  it("legacy: a row marked paid in the sheet is respected; other cohorts are ignored", () => {
    const s = run([reg("a", { payment_status: "paid", transaction_id: "grow:5" }), reg("x", { cohort_id: "other" })], [], []);
    expect(s.buyers.get("a")!.paid).toMatchObject({ legacy: true, tx: "5" });
    expect(s.buyers.has("x")).toBe(false);
  });

  it("tampered ledger rows (unknown action/role) are skipped; role is enforced inside the fold too", () => {
    const bad = ledgerRowValues(ev("approve", { registrationId: "a", transactionId: "1", data: { confirm: "yes" } }));
    bad[LEDGER_HEADERS.indexOf("role")] = "superuser";
    const viewer = ev("approve", { role: "viewer", registrationId: "a", transactionId: "1", data: { confirm: "yes" } });
    const s = fold({ rows: [reg("a")], growHeaders: GROW_LOG_HEADERS, growLog: [grow("1", "linked", "a")], ledger: [bad, ledgerRowValues(viewer)], cohortId: C, price: 97 });
    expect(s.buyers.get("a")!.paid).toBeNull();
    expect(s.results.get(viewer.eventId)).toEqual({ applied: false, reason: "forbidden" });
  });

  it("status priority", () => {
    const s = run([reg("a")], [grow("1", "linked", "a")], [ev("review", { registrationId: "a" })]);
    expect(buyerStatus(s, s.buyers.get("a")!)).toBe("pending_manual_verification");
    const rej = run([reg("a")], [grow("1", "linked", "a")], [ev("reject_payment", { transactionId: "1" })]);
    expect(rej.buyers.get("a")!.status).toBe("payment_rejected");
  });
});

describe("v1.6 WhatsApp helpers", () => {
  it("builds wa.me links only for Israeli numbers", () => {
    expect(waNumber("050-111-2222")).toBe("972501112222");
    expect(waNumber("+972 50 111 2222")).toBe("972501112222");
    expect(waNumber("123")).toBeNull();
    expect(waLink("0501112222", "שלום\nקישור")).toBe("https://wa.me/972501112222?text=%D7%A9%D7%9C%D7%95%D7%9D%0A%D7%A7%D7%99%D7%A9%D7%95%D7%A8");
  });
});

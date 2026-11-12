/**
 * v1.6 — purchase desk: append-only ledger + deterministic fold.
 *
 * Why a ledger instead of editing rows: Google Sheets has no compare-and-set. Two admins (or two server
 * instances) editing the same row can silently overwrite each other. Appends, however, never overwrite:
 * every action is one new row, Google orders them, and the state is recomputed from the full history by
 * `fold()`. The fold validates each event against the state built so far, so the FIRST valid event wins
 * and a conflicting later one (a second approval, a transaction linked to two people) is ignored and
 * reported — no lost updates, no double approvals, a full audit trail (who, when, what).
 *
 * Inputs (all read from the client's spreadsheet):
 *  - the cohort tab (registrations),
 *  - the "<tab> · Grow" log written by the Grow notification endpoint (v1.5),
 *  - the "<tab> · ניהול" ledger (this file).
 * Pure module: no I/O, safe to unit-test.
 */
import type { RegistrationRow } from "../sheets/types";

export const LEDGER_HEADERS = ["at", "event_id", "actor", "role", "action", "registration_id", "transaction_id", "data", "note"] as const;

/** "system" = the Grow-notification auto-approval (never a login role; ADMIN_ACCOUNTS cannot create it). */
export type Role = "owner" | "manager" | "viewer" | "system";

export type LedgerAction =
  | "txn_manual"
  | "link"
  | "unlink"
  | "review"
  | "approve"
  | "reject_payment"
  | "flag_duplicate"
  | "refund_request"
  | "refund_confirm"
  | "welcome_sent"
  | "export"
  | "note";

/** Who may record each action. Enforced on the server when the action is requested AND again in the fold. */
export const ACTION_ROLES: Record<LedgerAction, readonly Role[]> = {
  txn_manual: ["owner", "manager"],
  link: ["owner", "manager"],
  unlink: ["owner", "manager"],
  review: ["owner", "manager"],
  approve: ["owner", "system"],
  reject_payment: ["owner"],
  flag_duplicate: ["owner", "manager"],
  refund_request: ["owner", "manager"],
  refund_confirm: ["owner"],
  welcome_sent: ["owner", "manager"],
  export: ["owner"],
  note: ["owner", "manager"],
};

export type LedgerEvent = {
  at: string;
  eventId: string;
  actor: string;
  role: Role;
  action: LedgerAction;
  registrationId: string;
  transactionId: string;
  data: Record<string, string>;
  note: string;
};

export type BuyerStatus =
  | "pre_registered"
  | "free"
  | "duplicate"
  | "pending_payment"
  | "payment_notification_received"
  | "pending_manual_verification"
  | "paid"
  | "possible_duplicate"
  | "payment_rejected"
  | "refund_pending"
  | "refunded";

export type TxStatus =
  | "unmatched_payment"
  | "wrong_amount"
  | "payment_notification_received"
  | "pending_manual_verification"
  | "possible_duplicate"
  | "payment_rejected"
  | "paid"
  | "refund_pending"
  | "refunded";

export type Stamp = { by: string; at: string };

export type Txn = {
  id: string;
  source: "grow_webhook" | "manual_entry";
  sum: number | null;
  sumRaw: string;
  fullName: string;
  phone: string;
  email: string;
  receivedAt: string;
  paymentDate: string;
  paymentMethod: string;
  /** Webhook only: request came from an IP address Grow publishes. */
  ipPublished: boolean;
  /** v1.6: test notification created in the admin desk outside Production — never a real payment. */
  simulated: boolean;
  webhookVerdict: string;
  enteredBy: string | null;
  /** The amount on the notification was not the price. Never approvable. */
  wrongAmount: boolean;
  linkedReg: string | null;
  link: (Stamp & { basis: string }) | null;
  /** Webhook candidate from an address that is not Grow's — shown to the admin, never linked automatically. */
  suggestedReg: string | null;
  duplicateFlag: Stamp | null;
  rejected: (Stamp & { reason: string }) | null;
  approvedFor: string | null;
};

export type Buyer = {
  row: RegistrationRow;
  status: BuyerStatus;
  /** Transactions currently linked to this registration (including rejected ones). */
  txIds: string[];
  paid: (Stamp & { tx: string; legacy?: boolean }) | null;
  review: Stamp | null;
  refund: { requested: Stamp; note: string; confirmed: (Stamp & { growRef: string }) | null } | null;
  welcomeSent: Stamp | null;
};

export type EventResult = { applied: boolean; reason?: string };

export type DeskState = {
  buyers: Map<string, Buyer>;
  txns: Map<string, Txn>;
  /** Grow notifications that are not payments we can use (not paid, other link, malformed…). */
  rejectedNotifications: { at: string; tx: string; verdict: string; sum: string; phone: string }[];
  events: LedgerEvent[];
  results: Map<string, EventResult>;
};

const TX_ID = /^[A-Za-z0-9_-]{1,64}$/;
const ROLES: readonly Role[] = ["owner", "manager", "viewer", "system"];
const ACTIONS = Object.keys(ACTION_ROLES) as LedgerAction[];

/** Grow log verdicts that describe a real paid notification for the right amount. */
const PAYMENT_VERDICTS = new Set(["linked", "linked_unverified_source", "unmatched", "ambiguous", "already_linked"]);

function col(headers: readonly string[], row: string[], name: string) {
  const i = headers.indexOf(name);
  return i < 0 ? "" : (row[i] ?? "");
}

/** Undo the apostrophe safeCell() puts before = + - @ so values read back as written. */
const unsafe = (v: string) => (/^'[=+\-@]/.test(v) ? v.slice(1) : v);

export function parseLedgerRow(row: string[]): LedgerEvent | null {
  const g = (n: (typeof LEDGER_HEADERS)[number]) => unsafe(col(LEDGER_HEADERS, row, n));
  const action = g("action") as LedgerAction;
  const role = g("role") as Role;
  if (!ACTIONS.includes(action) || !ROLES.includes(role) || !g("event_id")) return null;
  let data: Record<string, string> = {};
  try {
    const j = JSON.parse(g("data") || "{}") as unknown;
    if (j && typeof j === "object" && !Array.isArray(j)) {
      data = Object.fromEntries(Object.entries(j as Record<string, unknown>).filter(([, v]) => typeof v === "string")) as Record<string, string>;
    }
  } catch {
    /* data stays empty */
  }
  return { at: g("at"), eventId: g("event_id"), actor: g("actor"), role, action, registrationId: g("registration_id"), transactionId: g("transaction_id"), data, note: g("note") };
}

export function ledgerRowValues(e: LedgerEvent): string[] {
  const rec: Record<(typeof LEDGER_HEADERS)[number], string> = {
    at: e.at,
    event_id: e.eventId,
    actor: e.actor,
    role: e.role,
    action: e.action,
    registration_id: e.registrationId,
    transaction_id: e.transactionId,
    data: JSON.stringify(e.data),
    note: e.note,
  };
  return LEDGER_HEADERS.map((h) => rec[h]);
}

export type FoldInput = {
  rows: RegistrationRow[];
  growHeaders: readonly string[];
  growLog: string[][];
  ledger: string[][];
  cohortId: string;
  price: number;
};

export function emptyBuyer(row: RegistrationRow): Buyer {
  return { row, status: "pending_payment", txIds: [], paid: null, review: null, refund: null, welcomeSent: null };
}

/** Build the state, applying every ledger event in order. */
export function fold(input: FoldInput): DeskState {
  const state: DeskState = { buyers: new Map(), txns: new Map(), rejectedNotifications: [], events: [], results: new Map() };

  // Registrations that have an approval in the ledger: their "paid" cell is our own projection, not a legacy mark.
  const approvedInLedger = new Set(input.ledger.map(parseLedgerRow).filter((e) => e?.action === "approve").map((e) => e!.registrationId));
  for (const r of input.rows) {
    if (r.cohort_id !== input.cohortId || !r.registration_id || state.buyers.has(r.registration_id)) continue;
    const b = emptyBuyer(r);
    // A row marked paid directly in the sheet (pre-v1.6 manual procedure) is respected as a legacy approval.
    if (r.payment_status === "paid" && !approvedInLedger.has(r.registration_id)) b.paid = { tx: r.transaction_id.replace(/^grow:/, ""), by: "sheet", at: r.payment_verified_at, legacy: true };
    state.buyers.set(r.registration_id, b);
  }

  const G = input.growHeaders;
  for (const row of input.growLog) {
    const tx = unsafe(col(G, row, "transaction_id"));
    const verdict = col(G, row, "verdict");
    if (!TX_ID.test(tx) || state.txns.has(tx)) continue;
    const base = {
      sumRaw: col(G, row, "sum"),
      fullName: unsafe(col(G, row, "full_name")),
      phone: unsafe(col(G, row, "phone")),
      email: unsafe(col(G, row, "email")),
      receivedAt: col(G, row, "received_at"),
      paymentDate: col(G, row, "payment_date"),
      paymentMethod: col(G, row, "payment_method"),
    };
    const wrongAmount = verdict === "amount_mismatch";
    if (!PAYMENT_VERDICTS.has(verdict) && !wrongAmount) {
      state.rejectedNotifications.push({ at: base.receivedAt, tx, verdict, sum: base.sumRaw, phone: base.phone });
      continue;
    }
    const reg = col(G, row, "registration_id");
    const sum = /^\d+(\.\d+)?$/.test(base.sumRaw) ? Number(base.sumRaw) : null;
    const t: Txn = {
      id: tx,
      source: "grow_webhook",
      sum,
      ...base,
      ipPublished: col(G, row, "source_ip_published") === "yes",
      simulated: col(G, row, "source_ip_published") === "simulation",
      webhookVerdict: verdict,
      enteredBy: null,
      wrongAmount,
      linkedReg: null,
      link: null,
      suggestedReg: null,
      duplicateFlag: verdict === "already_linked" ? { by: "system", at: base.receivedAt } : null,
      rejected: null,
      approvedFor: null,
    };
    const b = reg ? state.buyers.get(reg) : undefined;
    if (verdict === "linked" && b && canHoldPayment(b)) {
      t.linkedReg = reg;
      t.link = { by: "system", at: base.receivedAt, basis: col(G, row, "match_basis") };
      b.txIds.push(tx);
    } else if (verdict === "linked_unverified_source" && b) {
      t.suggestedReg = reg;
    }
    state.txns.set(tx, t);
  }

  for (const raw of input.ledger) {
    const e = parseLedgerRow(raw);
    if (!e || state.results.has(e.eventId)) continue;
    state.events.push(e);
    const reason = check(state, e, input.price);
    state.results.set(e.eventId, reason ? { applied: false, reason } : { applied: true });
    if (!reason) apply(state, e, input.price);
  }

  for (const b of state.buyers.values()) b.status = buyerStatus(state, b);
  return state;
}

function canHoldPayment(b: Buyer) {
  return b.row.challenge_type === "paid" && !["pre_registered", "free", "duplicate"].includes(b.row.payment_status);
}

/** Why this event cannot be applied to this state (null = it can). Shared by the fold and the request handler. */
export function check(s: DeskState, e: LedgerEvent, price: number): string | null {
  if (!ACTION_ROLES[e.action].includes(e.role)) return "forbidden";
  const b = e.registrationId ? s.buyers.get(e.registrationId) : undefined;
  const t = e.transactionId ? s.txns.get(e.transactionId) : undefined;
  const needB = () => (!b ? "unknown_registration" : null);
  const needT = () => (!t ? "unknown_transaction" : null);
  switch (e.action) {
    case "txn_manual": {
      if (!TX_ID.test(e.transactionId)) return "invalid_transaction_id";
      if (t) return "transaction_exists";
      if (!/^\d+(\.\d{1,2})?$/.test(e.data.sum ?? "")) return "invalid_sum";
      return null;
    }
    case "link":
      if (needT() || needB()) return needT() ?? needB();
      if (t!.approvedFor) return "transaction_approved";
      if (t!.rejected) return "transaction_rejected";
      if (t!.linkedReg === e.registrationId) return "already_linked";
      if (t!.linkedReg) return "transaction_linked_elsewhere";
      if (!canHoldPayment(b!)) return "registration_not_purchasable";
      if (b!.paid || b!.refund) return "registration_already_paid";
      return null;
    case "unlink":
      if (needT()) return "unknown_transaction";
      if (!t!.linkedReg) return "not_linked";
      if (t!.approvedFor) return "transaction_approved";
      return null;
    case "review":
      if (needB()) return "unknown_registration";
      if (!canHoldPayment(b!)) return "registration_not_purchasable";
      if (b!.paid) return "registration_already_paid";
      if (b!.review) return "already_in_review";
      return null;
    case "approve":
      if (needB() || needT()) return needB() ?? needT();
      if (e.data.confirm !== "yes") return "confirmation_required";
      if (b!.paid) return "registration_already_paid";
      if (t!.linkedReg !== e.registrationId) return "transaction_not_linked_to_registration";
      if (t!.approvedFor) return "transaction_approved";
      if (t!.rejected) return "transaction_rejected";
      if (t!.wrongAmount || t!.sum === null || Math.round(t!.sum * 100) !== Math.round(price * 100)) return "wrong_amount";
      return null;
    case "reject_payment":
      if (needT()) return "unknown_transaction";
      if (t!.approvedFor) return "transaction_approved";
      if (t!.rejected) return "already_rejected";
      return null;
    case "flag_duplicate":
      if (needT()) return "unknown_transaction";
      if (t!.approvedFor) return "transaction_approved";
      if (t!.duplicateFlag) return "already_flagged";
      return null;
    case "refund_request":
      if (needB()) return "unknown_registration";
      if (!b!.paid) return "not_paid";
      if (b!.refund) return "refund_exists";
      return null;
    case "refund_confirm":
      if (needB()) return "unknown_registration";
      if (!b!.refund) return "no_refund_request";
      if (b!.refund.confirmed) return "already_refunded";
      if (e.data.confirm !== "yes") return "confirmation_required";
      if (!/^[A-Za-z0-9_-]{3,64}$/.test(e.data.growRef ?? "")) return "refund_reference_required";
      return null;
    case "welcome_sent":
      if (needB()) return "unknown_registration";
      if (!b!.paid || b!.refund?.confirmed) return "not_paid";
      if (b!.welcomeSent) return "already_marked";
      return null;
    case "export":
    case "note":
      return null;
  }
}

function apply(s: DeskState, e: LedgerEvent, price: number) {
  const stamp = { by: e.actor, at: e.at };
  const b = s.buyers.get(e.registrationId);
  const t = s.txns.get(e.transactionId);
  switch (e.action) {
    case "txn_manual": {
      const sum = Number(e.data.sum);
      s.txns.set(e.transactionId, {
        id: e.transactionId,
        source: "manual_entry",
        sum,
        sumRaw: e.data.sum ?? "",
        fullName: e.data.fullName ?? "",
        phone: e.data.phone ?? "",
        email: e.data.email ?? "",
        receivedAt: e.at,
        paymentDate: e.data.paymentDate ?? "",
        paymentMethod: e.data.paymentMethod ?? "",
        ipPublished: false,
        simulated: false,
        webhookVerdict: "",
        enteredBy: e.actor,
        wrongAmount: Math.round(sum * 100) !== Math.round(price * 100),
        linkedReg: null,
        link: null,
        suggestedReg: null,
        duplicateFlag: null,
        rejected: null,
        approvedFor: null,
      });
      return;
    }
    case "link":
      t!.linkedReg = e.registrationId;
      t!.link = { ...stamp, basis: "admin" };
      b!.txIds.push(t!.id);
      return;
    case "unlink": {
      const owner = s.buyers.get(t!.linkedReg!);
      if (owner) owner.txIds = owner.txIds.filter((x) => x !== t!.id);
      t!.linkedReg = null;
      t!.link = null;
      return;
    }
    case "review":
      b!.review = stamp;
      return;
    case "approve":
      b!.paid = { ...stamp, tx: t!.id };
      t!.approvedFor = b!.row.registration_id;
      return;
    case "reject_payment":
      t!.rejected = { ...stamp, reason: e.data.reason ?? "" };
      return;
    case "flag_duplicate":
      t!.duplicateFlag = stamp;
      return;
    case "refund_request":
      b!.refund = { requested: stamp, note: e.note, confirmed: null };
      return;
    case "refund_confirm":
      b!.refund!.confirmed = { ...stamp, growRef: e.data.growRef! };
      return;
    case "welcome_sent":
      b!.welcomeSent = stamp;
      return;
    default:
      return;
  }
}

export function buyerStatus(s: DeskState, b: Buyer): BuyerStatus {
  if (b.row.payment_status === "pre_registered" || b.row.payment_status === "free" || b.row.payment_status === "duplicate") return b.row.payment_status;
  if (b.refund?.confirmed) return "refunded";
  if (b.refund) return "refund_pending";
  if (b.paid) return "paid";
  const linked = b.txIds.map((id) => s.txns.get(id)!).filter(Boolean);
  const active = linked.filter((t) => !t.rejected);
  if (active.length >= 2 || active.some((t) => t.duplicateFlag)) return "possible_duplicate";
  if (b.review) return "pending_manual_verification";
  if (active.length === 1) return "payment_notification_received";
  if (linked.some((t) => t.rejected)) return "payment_rejected";
  return "pending_payment";
}

export function txStatus(s: DeskState, t: Txn): TxStatus {
  if (t.approvedFor) {
    const st = s.buyers.get(t.approvedFor)?.status;
    return st === "refunded" ? "refunded" : st === "refund_pending" ? "refund_pending" : "paid";
  }
  if (t.rejected) return "payment_rejected";
  if (t.wrongAmount) return "wrong_amount";
  if (t.duplicateFlag) return "possible_duplicate";
  if (!t.linkedReg) return "unmatched_payment";
  const st = s.buyers.get(t.linkedReg)?.status;
  return st === "pending_manual_verification" ? "pending_manual_verification" : st === "possible_duplicate" ? "possible_duplicate" : "payment_notification_received";
}

/** Access to the challenge (WhatsApp group, portal) — only after a manual approval, and not after a refund. */
export const hasAccess = (b: Buyer | undefined) => !!b && !!b.paid && !b.refund?.confirmed;

/** Transactions that need a person: unmatched, wrong amount, possible duplicate, waiting for approval. */
export function needsAttention(s: DeskState, t: Txn): boolean {
  const st = txStatus(s, t);
  return st === "unmatched_payment" || st === "wrong_amount" || st === "possible_duplicate" || st === "payment_notification_received" || st === "pending_manual_verification";
}

export const BUYER_STATUS_HE: Record<BuyerStatus, string> = {
  pre_registered: "הרשמה מוקדמת",
  free: "חינם",
  duplicate: "שורה כפולה",
  pending_payment: "ממתין לתשלום",
  payment_notification_received: "התקבלה הודעת תשלום",
  pending_manual_verification: "בבדיקת מנהל",
  paid: "שולם · מאושר",
  possible_duplicate: "חשד לכפילות",
  payment_rejected: "תשלום נדחה",
  refund_pending: "החזר בטיפול",
  refunded: "הוחזר",
};

export const TX_STATUS_HE: Record<TxStatus, string> = {
  unmatched_payment: "ללא שיוך",
  wrong_amount: "סכום שגוי",
  payment_notification_received: "משויכת · ממתינה לאישור",
  pending_manual_verification: "בבדיקת מנהל",
  possible_duplicate: "חשד לכפילות",
  payment_rejected: "נדחתה",
  paid: "מאושרת",
  refund_pending: "החזר בטיפול",
  refunded: "הוחזרה",
};

export const REASON_HE: Record<string, string> = {
  forbidden: "אין לך הרשאה לפעולה הזאת",
  unknown_registration: "ההרשמה לא נמצאה",
  unknown_transaction: "העסקה לא נמצאה",
  invalid_transaction_id: "מספר עסקה לא תקין (ספרות ואותיות בלבד)",
  transaction_exists: "עסקה עם המספר הזה כבר קיימת",
  invalid_sum: "סכום לא תקין",
  transaction_approved: "העסקה כבר אושרה",
  transaction_rejected: "העסקה נדחתה",
  already_linked: "העסקה כבר משויכת להרשמה הזאת",
  transaction_linked_elsewhere: "העסקה משויכת להרשמה אחרת. קודם יש לבטל את השיוך",
  registration_not_purchasable: "זו לא הרשמה לרכישה (הרשמה מוקדמת, חינם או שורה כפולה)",
  registration_already_paid: "ההרשמה כבר אושרה כשולמה",
  not_linked: "העסקה לא משויכת",
  already_in_review: "כבר בבדיקה",
  confirmation_required: "יש לסמן שבדקת את העסקה בממשק Grow",
  transaction_not_linked_to_registration: "העסקה לא משויכת להרשמה הזאת",
  wrong_amount: "הסכום אינו תואם את המחיר",
  already_rejected: "העסקה כבר נדחתה",
  already_flagged: "כבר מסומנת",
  not_paid: "ההרשמה לא אושרה כשולמה",
  refund_exists: "כבר קיימת בקשת החזר",
  no_refund_request: "אין בקשת החזר פתוחה",
  already_refunded: "ההחזר כבר אושר",
  refund_reference_required: "יש להזין את מספר ההחזר מ-Grow",
  already_marked: "כבר סומן",
  conflict: "פעולה אחרת נרשמה באותו רגע. הנתונים רועננו — בדקו ונסו שוב",
};

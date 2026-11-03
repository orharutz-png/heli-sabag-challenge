import "server-only";
import { randomUUID } from "node:crypto";
import type { ResolvedConfig } from "@/config/resolve";
import type { PaymentUpdate, RegistrationSheet } from "../sheets/types";
import { GROW_LOG_HEADERS, safeCell } from "../payments/grow-notify";
import { withLock } from "../lock";
import { logEvent } from "../http";
import { check, fold, LEDGER_HEADERS, ledgerRowValues, type DeskState, type LedgerAction, type LedgerEvent, type Role } from "./ledger";

export const ledgerTab = (cfg: ResolvedConfig) => `${cfg.challenge.sheetTabName} · ניהול`;
export const growTab = (cfg: ResolvedConfig) => `${cfg.challenge.sheetTabName} · Grow`;
export const sourcesTab = (cfg: ResolvedConfig) => `${cfg.challenge.sheetTabName} · מקורות`;

export const SOURCE_HEADERS = ["registration_id", "at", "utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "click_id", "landing_path", "referrer_host"] as const;

export const purchaseDeskEnabled = (cfg: ResolvedConfig) => {
  const p = cfg.registration.paid;
  return !!p && p.provider === "manual" && !!p.purchaseDesk?.enabled;
};

export async function loadDesk(cfg: ResolvedConfig, sheet: RegistrationSheet): Promise<DeskState> {
  await Promise.all([sheet.ensureLogTab(ledgerTab(cfg), LEDGER_HEADERS), sheet.ensureLogTab(growTab(cfg), GROW_LOG_HEADERS)]);
  const [rows, growLog, ledger] = await Promise.all([sheet.listAll(cfg.challenge.sheetTabName), sheet.listLog(growTab(cfg)), sheet.listLog(ledgerTab(cfg))]);
  return fold({ rows, growHeaders: GROW_LOG_HEADERS, growLog, ledger, cohortId: cfg.challenge.cohortId, price: cfg.registration.paid!.price });
}

export async function loadSources(cfg: ResolvedConfig, sheet: RegistrationSheet): Promise<Map<string, Record<string, string>>> {
  await sheet.ensureLogTab(sourcesTab(cfg), SOURCE_HEADERS);
  const out = new Map<string, Record<string, string>>();
  for (const r of await sheet.listLog(sourcesTab(cfg))) {
    const rec = Object.fromEntries(SOURCE_HEADERS.map((h, i) => [h, (r[i] ?? "").replace(/^'([=+\-@])/, "$1")]));
    if (rec.registration_id && !out.has(rec.registration_id)) out.set(rec.registration_id, rec);
  }
  return out;
}

export type ActionRequest = {
  actor: string;
  role: Role;
  action: LedgerAction;
  registrationId?: string;
  transactionId?: string;
  data?: Record<string, string>;
  note?: string;
};

export type ActionResult = { ok: true; state: DeskState } | { ok: false; reason: string };

/**
 * Record one admin action. Validated against the current state BEFORE appending (clear error, nothing written),
 * appended as ONE new ledger row (never edits), then re-read: if a concurrent action from another instance won,
 * the fold ignores ours and we answer "conflict" instead of claiming success.
 */
export async function recordAction(cfg: ResolvedConfig, sheet: RegistrationSheet, req: ActionRequest, now: Date): Promise<ActionResult> {
  return withLock(`desk:${cfg.challenge.cohortId}`, async () => {
    const before = await loadDesk(cfg, sheet);
    const ev: LedgerEvent = {
      at: now.toISOString(),
      eventId: randomUUID(),
      actor: req.actor,
      role: req.role,
      action: req.action,
      registrationId: req.registrationId ?? "",
      transactionId: req.transactionId ?? "",
      data: Object.fromEntries(Object.entries(req.data ?? {}).map(([k, v]) => [k, safeCell(v, 200)])),
      note: safeCell(req.note ?? "", 500),
    };
    const reason = check(before, ev, cfg.registration.paid!.price);
    if (reason) return { ok: false, reason };
    await sheet.appendLog(ledgerTab(cfg), ledgerRowValues(ev).map((v, i) => (LEDGER_HEADERS[i] === "data" ? v : safeCell(v, 500))));
    const after = await loadDesk(cfg, sheet);
    const r = after.results.get(ev.eventId);
    if (!r?.applied) {
      logEvent("desk_conflict", { action: ev.action });
      return { ok: false, reason: "conflict" };
    }
    logEvent("desk_action", { action: ev.action, role: ev.role });
    await project(cfg, sheet, after, ev).catch(() => logEvent("desk_projection_failed", { action: ev.action }));
    return { ok: true, state: after };
  });
}

/**
 * Keep the registrations tab readable for people who look at the sheet: mirror the result of money-related
 * actions into payment_status / transaction_id / payment_verified_at. The ledger stays the source of truth —
 * access decisions never read these cells for desk clients.
 */
async function project(cfg: ResolvedConfig, sheet: RegistrationSheet, s: DeskState, ev: LedgerEvent) {
  const tab = cfg.challenge.sheetTabName;
  const write = (rid: string, u: PaymentUpdate) => sheet.updatePayment(tab, rid, u);
  if (ev.action === "approve") {
    await write(ev.registrationId, { payment_status: "paid", transaction_id: `grow:${ev.transactionId}`, payment_verified_at: ev.at });
  } else if (ev.action === "refund_request" || ev.action === "refund_confirm") {
    const b = s.buyers.get(ev.registrationId)!;
    await write(ev.registrationId, {
      payment_status: ev.action === "refund_request" ? "refund_pending" : "refunded",
      transaction_id: b.row.transaction_id,
      payment_verified_at: b.row.payment_verified_at,
    });
  } else if (ev.action === "reject_payment") {
    const t = s.txns.get(ev.transactionId);
    const b = t?.linkedReg ? s.buyers.get(t.linkedReg) : undefined;
    if (b && b.status === "payment_rejected") {
      await write(b.row.registration_id, { payment_status: "payment_rejected", transaction_id: b.row.transaction_id, payment_verified_at: "" });
    }
  }
}

/** v1.6: first-touch campaign source of a registration (best effort — never blocks or fails a registration). */
export async function recordSource(cfg: ResolvedConfig, sheet: RegistrationSheet, rid: string, src: Record<string, string>, now: Date) {
  await sheet.ensureLogTab(sourcesTab(cfg), SOURCE_HEADERS);
  const rec: Record<string, string> = { ...src, registration_id: rid, at: now.toISOString() };
  await sheet.appendLog(sourcesTab(cfg), SOURCE_HEADERS.map((h) => safeCell(rec[h] ?? "", 150)));
}

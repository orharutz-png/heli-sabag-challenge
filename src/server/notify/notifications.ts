import "server-only";
import type { ResolvedConfig } from "@/config/resolve";
import type { RegistrationRow, RegistrationSheet } from "../sheets/types";
import { safeCell } from "../payments/grow-notify";
import { logEvent } from "../http";
import { withLock } from "../lock";
import { emailConfigured, sendEmail } from "./resend";

/**
 * v1.6 — notifications to the business. Rules:
 *  - sent only after the registration row was saved (callers run this after a successful write, outside the response);
 *  - at most one email per (registration id, kind): the outbox tab is checked first, and Resend's Idempotency-Key
 *    (same key + identical payload, 24 h) makes a retry that races a send harmless;
 *  - a failure never affects the registration: it is recorded as "failed" and retried later (up to MAX_ATTEMPTS);
 *  - content: no passwords, tokens, personal access links or payment-method details.
 */

export const OUTBOX_HEADERS = ["at", "registration_id", "kind", "status", "attempt", "provider_id", "error"] as const;
export type NotifyKind = "registration" | "payment_approved";
const MAX_ATTEMPTS = 5;

export const outboxTab = (cfg: ResolvedConfig) => `${cfg.challenge.sheetTabName} · התראות`;

export type Source = Partial<Record<"utm_source" | "utm_medium" | "utm_campaign" | "utm_content" | "utm_term" | "click_id" | "landing_path" | "referrer_host", string>>;

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function jerusalemTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat("he-IL", { timeZone: "Asia/Jerusalem", dateStyle: "short", timeStyle: "short" }).format(d);
}

export function statusLabel(row: RegistrationRow): string {
  switch (row.payment_status) {
    case "pre_registered":
      return "הרשמה מוקדמת · השאיר/ה פרטים, ללא תשלום";
    case "free":
      return "הרשמה לאתגר חינמי";
    case "paid":
      return "שולם · אומת";
    default:
      return row.challenge_type === "paid" ? "נרשם/ה לרכישה · התשלום טרם אומת" : row.payment_status;
  }
}

function sourceLines(src: Source | undefined): [string, string][] {
  if (!src) return [["מקור הרשמה", "לא ידוע (כניסה ישירה)"]];
  const utm = (["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"] as const).filter((k) => src[k]).map((k) => [k, src[k]!] as [string, string]);
  const out: [string, string][] = [["מקור הרשמה", src.utm_source || (src.click_id ? `מודעה (${src.click_id})` : src.referrer_host) || "לא ידוע (כניסה ישירה)"]];
  out.push(...utm);
  if (src.referrer_host) out.push(["אתר מפנה", src.referrer_host]);
  if (src.landing_path) out.push(["דף כניסה", src.landing_path]);
  return out;
}

function layout(title: string, intro: string, rows: [string, string][], cta: { href: string; label: string } | null, footer: string) {
  const tr = rows
    .map(([k, v]) => `<tr><td style="padding:8px 0;color:#5b6575;font-size:14px;width:38%;vertical-align:top">${esc(k)}</td><td style="padding:8px 0;color:#1d2430;font-size:15px;font-weight:600;word-break:break-word">${esc(v)}</td></tr>`)
    .join("");
  const button = cta
    ? `<p style="margin:24px 0 8px"><a href="${esc(cta.href)}" style="display:inline-block;background:#142b49;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:700;font-size:15px">${esc(cta.label)}</a></p>`
    : "";
  return `<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title></head>
<body style="margin:0;padding:0;background:#f3f4f1;font-family:Arial,Helvetica,sans-serif;direction:rtl;text-align:right">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f4f1;padding:16px 8px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:12px;border:1px solid #e3e6eb">
<tr><td style="padding:20px 20px 4px"><h1 style="margin:0;font-size:20px;color:#142b49">${esc(title)}</h1><p style="margin:8px 0 0;color:#5b6575;font-size:14px">${esc(intro)}</p></td></tr>
<tr><td style="padding:8px 20px 4px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #e3e6eb">${tr}</table>${button}</td></tr>
<tr><td style="padding:12px 20px 20px;color:#8a93a3;font-size:12px">${esc(footer)}</td></tr>
</table></td></tr></table></body></html>`;
}

const textOf = (title: string, intro: string, rows: [string, string][], cta: { href: string; label: string } | null, footer: string) =>
  [title, intro, "", ...rows.map(([k, v]) => `${k}: ${v}`), ...(cta ? ["", `${cta.label}: ${cta.href}`] : []), "", footer].join("\n");

const subjectPrefix = (appEnv: string) => (appEnv === "production" ? "" : "[בדיקה · Preview] ");

/** Deterministic from stored data, so a retry produces the identical payload (required by Resend idempotency). */
export function registrationEmail(cfg: ResolvedConfig, row: RegistrationRow, src: Source | undefined, adminUrl: string | null, appEnv: string) {
  const conf = cfg.notifications!.registrationEmail!;
  const subject = subjectPrefix(appEnv) + (conf.subject ?? `הרשמה חדשה - אתגר ${cfg.challenge.name}`);
  const pre = row.payment_status === "pre_registered";
  const title = pre ? "הרשמה מוקדמת חדשה" : row.challenge_type === "paid" ? "נרשם/ה חדש/ה לרכישה" : "הרשמה חדשה";
  const intro = pre
    ? `מישהו השאיר פרטים לאתגר "${cfg.challenge.name}". זו הרשמה מוקדמת — לא בוצע תשלום.`
    : row.challenge_type === "paid"
      ? `מישהו נרשם לאתגר "${cfg.challenge.name}" ועבר לדף התשלום. התשלום עוד לא אומת — אין לראות בזה רכישה.`
      : `מישהו נרשם לאתגר "${cfg.challenge.name}".`;
  const rows: [string, string][] = [
    ["שם מלא", row.full_name],
    ["טלפון", row.phone],
    ["אימייל", row.email],
    ["תאריך ושעה", jerusalemTime(row.created_at)],
    ["סטטוס", statusLabel(row)],
    ...sourceLines(src),
  ];
  const cta = adminUrl ? { href: adminUrl, label: "לממשק ניהול הרוכשים" } : null;
  const footer = `התראה אוטומטית מאתר האתגר · מזהה הרשמה ${row.registration_id}`;
  return { subject, html: layout(title, intro, rows, cta, footer), text: textOf(title, intro, rows, cta, footer) };
}

export function paymentApprovedEmail(cfg: ResolvedConfig, row: RegistrationRow, tx: { id: string; sum: string }, approvedBy: string, approvedAt: string, adminUrl: string | null, appEnv: string) {
  const conf = cfg.notifications!.paymentApprovedEmail!;
  const subject = subjectPrefix(appEnv) + (conf.subject ?? "תשלום אושר - משתתף חדש באתגר");
  const title = "תשלום אושר";
  const intro = `התשלום של משתתף/ת חדש/ה לאתגר "${cfg.challenge.name}" אושר בממשק הניהול.`;
  const rows: [string, string][] = [
    ["שם מלא", row.full_name],
    ["טלפון", row.phone],
    ["אימייל", row.email],
    ["מספר עסקה", tx.id],
    ["סכום", tx.sum ? `${tx.sum} ₪` : "—"],
    ["אושר על ידי", approvedBy],
    ["מועד האישור", jerusalemTime(approvedAt)],
  ];
  const cta = adminUrl ? { href: adminUrl, label: "לממשק ניהול הרוכשים" } : null;
  const footer = `התראה אוטומטית מאתר האתגר · מזהה הרשמה ${row.registration_id}`;
  return { subject, html: layout(title, intro, rows, cta, footer), text: textOf(title, intro, rows, cta, footer) };
}

async function outbox(cfg: ResolvedConfig, sheet: RegistrationSheet) {
  await sheet.ensureLogTab(outboxTab(cfg), OUTBOX_HEADERS);
  return (await sheet.listLog(outboxTab(cfg))).map((r) => Object.fromEntries(OUTBOX_HEADERS.map((h, i) => [h, r[i] ?? ""])) as Record<(typeof OUTBOX_HEADERS)[number], string>);
}

type Built = { to: string[]; subject: string; html: string; text: string };

/**
 * Send (or skip) one notification. Serialized per registration+kind in this instance; across instances the
 * Resend idempotency key prevents a second email. Returns the recorded status.
 */
export async function deliver(cfg: ResolvedConfig, sheet: RegistrationSheet, rid: string, kind: NotifyKind, build: () => Built, now: Date): Promise<"sent" | "skipped_already_sent" | "failed" | "not_configured" | "gave_up"> {
  return withLock(`notify:${kind}:${rid}`, async () => {
    const log = (await outbox(cfg, sheet)).filter((r) => r.registration_id === rid && r.kind === kind);
    if (log.some((r) => r.status === "sent")) return "skipped_already_sent";
    const attempts = log.filter((r) => r.status === "failed").length;
    if (attempts >= MAX_ATTEMPTS) return "gave_up";
    const append = (status: string, providerId = "", error = "") =>
      sheet.appendLog(outboxTab(cfg), [now.toISOString(), rid, kind, status, String(attempts + 1), providerId, error].map((v) => safeCell(v, 120)));
    if (!emailConfigured()) {
      if (!log.some((r) => r.status === "not_configured")) await append("not_configured");
      return "not_configured";
    }
    const m = build();
    const r = await sendEmail({ ...m, idempotencyKey: `${kind}/${cfg.challenge.cohortId}/${rid}` });
    if (r.ok) {
      await append("sent", r.id);
      logEvent("notify_sent", { kind });
      return "sent";
    }
    await append("failed", "", r.error);
    logEvent("notify_failed", { kind, error: r.error });
    return "failed";
  });
}

/**
 * Controlled retry: registrations whose last notification attempt failed (or was not configured at the time),
 * never sent, under MAX_ATTEMPTS. Called after a new registration and from the admin desk. Idempotent.
 */
export async function retryPending(cfg: ResolvedConfig, sheet: RegistrationSheet, deps: { sourceOf: (rid: string) => Promise<Source | undefined>; adminUrl: string | null; appEnv: string; now: Date; limit?: number }) {
  const conf = cfg.notifications?.registrationEmail;
  if (!conf?.enabled || !emailConfigured()) return 0;
  const log = await outbox(cfg, sheet);
  const sent = new Set(log.filter((r) => r.status === "sent").map((r) => `${r.kind}:${r.registration_id}`));
  const todo = [...new Set(log.filter((r) => r.kind === "registration" && (r.status === "failed" || r.status === "not_configured")).map((r) => r.registration_id))].filter((rid) => !sent.has(`registration:${rid}`));
  let n = 0;
  for (const rid of todo.slice(0, deps.limit ?? 3)) {
    const row = await sheet.findById(cfg.challenge.sheetTabName, rid);
    if (!row) continue;
    const src = await deps.sourceOf(rid).catch(() => undefined);
    const r = await deliver(cfg, sheet, rid, "registration", () => ({ to: conf.to, ...registrationEmail(cfg, row, src, deps.adminUrl, deps.appEnv) }), deps.now);
    if (r === "sent") n++;
  }
  return n;
}

/** Outbox summary for the admin desk. */
export async function outboxSummary(cfg: ResolvedConfig, sheet: RegistrationSheet) {
  return summarizeOutbox((await sheet.listLog(outboxTab(cfg))).map(outboxRecord));
}

const outboxRecord = (r: string[]) => Object.fromEntries(OUTBOX_HEADERS.map((h, i) => [h, r[i] ?? ""])) as Record<(typeof OUTBOX_HEADERS)[number], string>;

export function summarizeOutboxRows(rows: string[][]) {
  return summarizeOutbox(rows.map(outboxRecord));
}

function summarizeOutbox(log: Record<(typeof OUTBOX_HEADERS)[number], string>[]) {
  const byKey = new Map<string, { rid: string; kind: string; sent: boolean; attempts: number; lastError: string; at: string }>();
  for (const r of log) {
    const k = `${r.kind}:${r.registration_id}`;
    const e = byKey.get(k) ?? { rid: r.registration_id, kind: r.kind, sent: false, attempts: 0, lastError: "", at: r.at };
    if (r.status === "sent") e.sent = true;
    if (r.status === "failed") {
      e.attempts++;
      e.lastError = r.error;
    }
    if (r.status === "not_configured") e.lastError = "not_configured";
    e.at = r.at;
    byKey.set(k, e);
  }
  return [...byKey.values()];
}

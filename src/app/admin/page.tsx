import "./admin.css";
import { cookies, headers } from "next/headers";
import { notFound } from "next/navigation";
import { getConfig } from "@/server/config";
import { getSheet } from "@/server/sheets";
import { serverNow } from "@/server/clock";
import { CopyButton } from "@/components/CopyButton";
import { adminAvailable } from "@/server/purchases/guard";
import { accessToken, adminAccountsHealth, ADMIN_COOKIE, readAdminSession } from "@/server/purchases/auth";
import { env } from "@/server/env";
import { OUTBOX_HEADERS, outboxTab, summarizeOutboxRows } from "@/server/notify/notifications";
import { emailConfigured } from "@/server/notify/resend";
import { growNotifyEnabled } from "@/server/payments/grow-notify";
import { loadDeskBundle, purchaseDeskEnabled } from "@/server/purchases/store";
import { waLink, welcomeMessage } from "@/server/purchases/messages";
import {
  ACTION_ROLES,
  BUYER_STATUS_HE,
  hasAccess,
  needsAttention,
  REASON_HE,
  TX_STATUS_HE,
  txStatus,
  type Buyer,
  type BuyerStatus,
  type DeskState,
  type LedgerAction,
  type Role,
  type Txn,
} from "@/server/purchases/ledger";

export const dynamic = "force-dynamic";
export const metadata = { title: "ניהול רוכשים", robots: { index: false, follow: false }, referrer: "same-origin" as const };

type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

const OK_HE: Partial<Record<LedgerAction, string>> = {
  txn_manual: "העסקה נקלטה",
  link: "העסקה שויכה להרשמה",
  unlink: "השיוך בוטל",
  review: "סומן כממתין לבדיקה",
  approve: "התשלום אושר. הגישה פתוחה",
  reject_payment: "העסקה סומנה כנדחתה",
  flag_duplicate: "סומן כחשד לכפילות",
  refund_request: "נפתחה בקשת החזר",
  refund_confirm: "ההחזר נרשם כמאומת. הגישה נסגרה",
  welcome_sent: "סומן שהודעת ההצטרפות נשלחה",
  note: "ההערה נשמרה",
};

const fmt = (iso: string) => {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString("he-IL", { timeZone: "Asia/Jerusalem", day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" });
};
const ils = (n: number) => `${n.toLocaleString("he-IL")} ₪`;
const can = (role: Role, a: LedgerAction) => ACTION_ROLES[a].includes(role);

function Pill({ s, label }: { s: string; label: string }) {
  return <span className={`adm-pill adm-pill-${s}`}>{label}</span>;
}

function ActionForm({ action, back, rid, tx, label, kind = "secondary", children, confirm, simulated }: { action: LedgerAction; back: string; rid?: string; tx?: string; label: string; kind?: "primary" | "secondary" | "danger"; children?: React.ReactNode; confirm?: boolean; simulated?: boolean }) {
  return (
    <form method="post" action="/api/admin/action" className="adm-act">
      <input type="hidden" name="action" value={action} />
      <input type="hidden" name="back" value={back} />
      {rid && <input type="hidden" name="rid" value={rid} />}
      {tx && <input type="hidden" name="tx" value={tx} />}
      {children}
      {simulated && <input type="hidden" name="simulated" value="yes" />}
      {confirm && (
        <label className="adm-check">
          <input type="checkbox" name="confirm" value="yes" required /> {simulated ? "אני מאשר/ת שזו עסקת בדיקה מדומה — לא אומתה מול Grow" : "וידאתי בממשק Grow"}
        </label>
      )}
      <button type="submit" className={`btn btn-${kind === "danger" ? "secondary adm-danger" : kind}`}>{label}</button>
    </form>
  );
}

function Login({ err }: { err: string }) {
  return (
    <div className="adm adm-login">
      <h1>ניהול רוכשים</h1>
      {err && <div className="alert alert-error" role="alert">{err === "rate" ? "יותר מדי ניסיונות. נסו שוב בעוד רבע שעה." : err === "session" ? "החיבור פג. יש להתחבר שוב." : "שם או סיסמה שגויים."}</div>}
      <form method="post" action="/api/admin/login" className="adm-card">
        <div className="field">
          <label htmlFor="adm-name">שם משתמש</label>
          <input id="adm-name" name="name" autoComplete="username" required dir="ltr" />
        </div>
        <div className="field">
          <label htmlFor="adm-pass">סיסמה</label>
          <input id="adm-pass" name="password" type="password" autoComplete="current-password" required dir="ltr" />
        </div>
        <button className="btn btn-primary btn-block" type="submit">כניסה</button>
      </form>
    </div>
  );
}

export default async function AdminPage({ searchParams }: { searchParams: Promise<SP> }) {
  const cfg = getConfig();
  if (!adminAvailable(cfg)) {
    // Outside Production, a desk that is switched on but has no usable account explains itself (counts only, no
    // values) instead of a bare 404. Production keeps the 404, so the public site reveals nothing.
    if (purchaseDeskEnabled(cfg) && env().APP_ENV !== "production") {
      const h = adminAccountsHealth();
      const why = !h.set
        ? "המשתנה ADMIN_ACCOUNTS לא מוגדר בסביבה הזאת."
        : [
            h.issues.short_password && `${h.issues.short_password} חשבונות עם סיסמה קצרה מ-12 תווים`,
            h.issues.bad_role && `${h.issues.bad_role} חשבונות עם תפקיד לא מוכר (owner / manager / viewer)`,
            h.issues.bad_name && `${h.issues.bad_name} חשבונות עם שם לא תקין (2–32 אותיות, ספרות, _ או -)`,
            h.issues.missing_fields && `${h.issues.missing_fields} רשומות שאינן בפורמט name:role:password`,
            h.issues.duplicate_name && `${h.issues.duplicate_name} שמות כפולים`,
          ]
            .filter(Boolean)
            .join(" · ");
      return (
        <div className="adm adm-login">
          <h1>ניהול רוכשים · לא מוגדר</h1>
          <div className="alert alert-error" role="alert">אין חשבון ניהול תקין, ולכן ההתחברות סגורה. {why}</div>
          <p className="adm-muted">פורמט: <bdi dir="ltr">name:owner:password</bdi>, כמה חשבונות מופרדים ב-<bdi dir="ltr">;</bdi>. סיסמה של 12 תווים לפחות. אחרי עדכון המשתנה ב-Vercel יש לבצע Redeploy. ההודעה הזאת מוצגת רק מחוץ ל-Production ואינה כוללת ערכים.</p>
        </div>
      );
    }
    notFound();
  }
  const sp = await searchParams;
  const now = await serverNow();
  const admin = readAdminSession((await cookies()).get(ADMIN_COOKIE)?.value, now.getTime());
  if (!admin) return <Login err={one(sp.err)} />;

  const sheet = getSheet();
  let state: DeskState;
  let sources: Map<string, Record<string, string>>;
  let outboxRows: string[][] = [];
  const notifyOn = !!cfg.notifications?.registrationEmail?.enabled || !!cfg.notifications?.paymentApprovedEmail?.enabled;
  try {
    // One Sheets read for the whole page (registrations, Grow log, ledger, sources, notifications).
    ({ state, sources, outboxRows } = await loadDeskBundle(cfg, sheet, notifyOn ? { tab: outboxTab(cfg), headers: OUTBOX_HEADERS } : null));
  } catch {
    return (
      <div className="adm">
        <div className="alert alert-error">לא ניתן לקרוא את הגיליון כרגע. נסו לרענן בעוד רגע.</div>
      </div>
    );
  }

  const view = one(sp.view) || "attention";
  const q = one(sp.q).trim().toLowerCase();
  const fStatus = one(sp.status);
  const selR = one(sp.r);
  const selT = one(sp.t);
  const msg = one(sp.msg);
  const price = cfg.registration.paid!.price;
  const h = await headers();
  const origin = cfg.meta.siteUrl ?? `https://${h.get("x-forwarded-host") ?? h.get("host")}`;
  const back = (extra: Record<string, string> = {}) => {
    const u = new URLSearchParams({ view, ...(q ? { q } : {}), ...(fStatus ? { status: fStatus } : {}), ...(selR ? { r: selR } : {}), ...(selT ? { t: selT } : {}), ...extra });
    return `/admin?${u.toString()}`;
  };
  const href = (p: Record<string, string>) => `/admin?${new URLSearchParams(p).toString()}`;

  const buyers = [...state.buyers.values()];
  const txns = [...state.txns.values()];
  const st = (t: Txn) => txStatus(state, t);
  const approvedTx = txns.filter((t) => t.approvedFor && state.buyers.get(t.approvedFor)?.status !== "refunded");
  const kpis: [string, string | number, string][] = [
    ["סך הרשמות", buyers.length, href({ view: "buyers" })],
    ["ממתינים לתשלום", buyers.filter((b) => b.status === "pending_payment").length, href({ view: "buyers", status: "pending_payment" })],
    ["הודעות תשלום שהתקבלו", txns.filter((t) => t.source === "grow_webhook").length + state.rejectedNotifications.length, href({ view: "txns" })],
    ["ממתינות לאישור", txns.filter((t) => ["payment_notification_received", "pending_manual_verification"].includes(st(t))).length, href({ view: "attention" })],
    ["עסקאות מאושרות", approvedTx.length, href({ view: "buyers", status: "paid" })],
    ["ללא שיוך", txns.filter((t) => st(t) === "unmatched_payment" || st(t) === "wrong_amount").length, href({ view: "attention" })],
    ["כפילויות אפשריות", txns.filter((t) => st(t) === "possible_duplicate").length, href({ view: "attention" })],
    ["סכום מאושר", ils(approvedTx.reduce((a, t) => a + (t.sum ?? 0), 0)), href({ view: "buyers", status: "paid" })],
  ];
  const srcCounts = new Map<string, number>();
  for (const b of buyers) {
    const s = sources.get(b.row.registration_id);
    const k = s?.utm_source || (s?.click_id ? `(${s.click_id})` : s?.referrer_host) || "ללא מקור";
    srcCounts.set(k, (srcCounts.get(k) ?? 0) + 1);
  }

  const buyerLabel = (b: Buyer) => `${b.row.full_name} · ${b.row.phone} · ${fmt(b.row.created_at)}`;
  const linkable = buyers.filter((b) => b.row.challenge_type === "paid" && !b.paid && !["pre_registered", "free", "duplicate"].includes(b.row.payment_status));

  const SIM_HE: Record<string, string> = { linked: "שויכה אוטומטית להרשמה", unmatched: "לא נמצאה הרשמה מתאימה", ambiguous: "כמה אנשים עם אותו טלפון — דורש שיוך ידני", already_linked: "לאדם הזה כבר יש תשלום — חשד לכפילות", amount_mismatch: "סכום שגוי", not_paid: "לא שולם", duplicate: "הודעה כפולה — לא נקלטה שוב", malformed: "הודעה לא תקינה" };
  const flash = msg.startsWith("sim_") ? (
    <div className="alert alert-ok" role="status">הודעת בדיקה מדומה {one(sp.simtx)} נקלטה: {SIM_HE[msg.slice(4)] ?? msg.slice(4)}. זו לא עסקה אמיתית.</div>
  ) : msg.startsWith("notify_") ? (
    <div className="alert alert-ok" role="status">נשלחו מחדש {msg.slice(7)} התראות.</div>
  ) : msg ? (msg.startsWith("ok_") ? <div className="alert alert-ok" role="status">{OK_HE[msg.slice(3) as LedgerAction] ?? "נשמר"}</div> : <div className="alert alert-error" role="alert">{REASON_HE[msg] ?? (msg === "rate" ? "יותר מדי פעולות. נסו שוב בעוד כמה דקות." : msg === "unavailable" ? "הגיליון לא זמין כרגע. שום דבר לא נשמר." : "הפעולה לא בוצעה")}</div>) : null;

  // ---------- Buyer detail ----------
  const buyerDetail = (b: Buyer) => {
    const rid = b.row.registration_id;
    const linked = b.txIds.map((id) => state.txns.get(id)!).filter(Boolean);
    const suggestions = txns.filter((t) => !t.linkedReg && !t.approvedFor && !t.rejected && (t.suggestedReg === rid || (t.phone && t.phone.replace(/\D/g, "").slice(-9) === b.row.phone.replace(/\D/g, "").slice(-9))));
    const src = sources.get(rid);
    const link = `${origin}/access/${accessToken(cfg.challenge.cohortId, rid)}`;
    const message = welcomeMessage(cfg, b.row.full_name, link);
    const wa = waLink(b.row.phone, message);
    return (
      <div className="adm-card adm-detail" id="detail">
        <div className="adm-detail-head">
          <h2>{b.row.full_name}</h2>
          <Pill s={b.status} label={BUYER_STATUS_HE[b.status]} />
          <a className="adm-close" href={href({ view, ...(q ? { q } : {}), ...(fStatus ? { status: fStatus } : {}) })}>סגירה ✕</a>
        </div>
        <dl className="adm-dl">
          <dt>טלפון</dt><dd dir="ltr">{b.row.phone}</dd>
          <dt>אימייל</dt><dd dir="ltr">{b.row.email}</dd>
          <dt>נרשם</dt><dd>{fmt(b.row.created_at)}</dd>
          <dt>מקור</dt><dd>{src ? [src.utm_source, src.utm_medium, src.utm_campaign, src.utm_content].filter(Boolean).join(" / ") || src.referrer_host || src.click_id || "—" : "—"}</dd>
          <dt>אישור תשלום</dt><dd>{b.paid ? `${fmt(b.paid.at)} · ${b.paid.by}${b.paid.legacy ? " (סומן בגיליון)" : ""}` : "—"}</dd>
          <dt>גישה לאתגר</dt><dd>{hasAccess(b) ? "פתוחה" : "סגורה"}</dd>
          <dt>הודעת הצטרפות</dt><dd>{b.welcomeSent ? `סומנה כנשלחה · ${b.welcomeSent.by} · ${fmt(b.welcomeSent.at)}` : "לא סומנה כנשלחה"}</dd>
          {b.refund && <><dt>החזר</dt><dd>{b.refund.confirmed ? `בוצע ואומת · אסמכתא ${b.refund.confirmed.growRef} · ${b.refund.confirmed.by}` : `בקשה פתוחה · ${b.refund.requested.by} · ${fmt(b.refund.requested.at)}`}{b.refund.note ? ` · ${b.refund.note}` : ""}</dd></>}
        </dl>

        <h3>עסקאות משויכות</h3>
        {linked.length === 0 && <p className="adm-muted">אין עסקה משויכת.</p>}
        {linked.map((t) => (
          <div key={t.id} className="adm-tx">
            <div className="adm-tx-head">
              <strong dir="ltr">#{t.id}</strong> <Pill s={st(t)} label={TX_STATUS_HE[st(t)]} /> <span>{t.sum !== null ? ils(t.sum) : t.sumRaw}</span>
              <span className="adm-muted">{t.source === "manual_entry" ? `נקלטה ידנית · ${t.enteredBy}` : t.simulated ? `סימולציה · ${fmt(t.receivedAt)}` : `Grow · ${fmt(t.receivedAt)}${t.ipPublished ? "" : " · לא מכתובת של Grow"}`}</span>
              {t.simulated && <Pill s="sim" label="בדיקה מדומה" />}
            </div>
            {!t.approvedFor && !t.rejected && (
              <div className="adm-actions">
                {can(admin.role, "approve") && !b.paid && !t.wrongAmount && (
                  <ActionForm action="approve" back={back()} rid={rid} tx={t.id} label={`אישור תשלום ${t.sum !== null ? ils(t.sum) : ""}`} kind="primary" confirm simulated={t.simulated} />
                )}
                {can(admin.role, "unlink") && <ActionForm action="unlink" back={back()} tx={t.id} label="דחיית ההתאמה" />}
                {can(admin.role, "flag_duplicate") && !t.duplicateFlag && <ActionForm action="flag_duplicate" back={back()} tx={t.id} label="חשד לחיוב כפול" />}
                {can(admin.role, "reject_payment") && (
                  <ActionForm action="reject_payment" back={back()} tx={t.id} label="דחיית העסקה" kind="danger">
                    <input name="reason" placeholder="סיבה (לא חובה)" maxLength={200} />
                  </ActionForm>
                )}
              </div>
            )}
          </div>
        ))}

        {!b.paid && can(admin.role, "link") && linkable.includes(b) && (
          <>
            <h3>שיוך עסקה</h3>
            {suggestions.length > 0 && <p className="adm-muted">עסקאות פנויות עם אותו טלפון או שהוצעו להרשמה הזאת:</p>}
            <ActionForm action="link" back={back()} rid={rid} label="שיוך">
              <select name="tx" required defaultValue="">
                <option value="" disabled>בחירת עסקה</option>
                {(suggestions.length ? suggestions : txns.filter((t) => !t.linkedReg && !t.approvedFor && !t.rejected)).map((t) => (
                  <option key={t.id} value={t.id}>#{t.id} · {t.sum !== null ? ils(t.sum) : t.sumRaw} · {t.fullName} · {t.phone}</option>
                ))}
              </select>
            </ActionForm>
          </>
        )}

        <div className="adm-actions">
          {!b.paid && !b.review && can(admin.role, "review") && linkable.includes(b) && <ActionForm action="review" back={back()} rid={rid} label="סימון כממתין לבדיקה" />}
          {b.paid && !b.refund && can(admin.role, "refund_request") && (
            <ActionForm action="refund_request" back={back()} rid={rid} label="פתיחת בקשת ביטול / החזר">
              <input name="note" placeholder="פרטי הבקשה" maxLength={300} />
            </ActionForm>
          )}
          {b.refund && !b.refund.confirmed && can(admin.role, "refund_confirm") && (
            <ActionForm action="refund_confirm" back={back()} rid={rid} label="ההחזר בוצע ב-Grow" kind="danger" confirm simulated={!!b.paid && !!state.txns.get(b.paid.tx)?.simulated}>
              <input name="growRef" placeholder="מספר ההחזר ב-Grow" required pattern="[A-Za-z0-9_\-]{3,64}" dir="ltr" />
            </ActionForm>
          )}
        </div>

        {hasAccess(b) && (
          <div className="adm-welcome">
            <h3>הצטרפות</h3>
            <div className="adm-copyrow"><span>קישור גישה אישי</span><CopyButton value={link} /></div>
            <div className="adm-copyrow"><span>הודעת הצטרפות</span><CopyButton value={message} /></div>
            <pre className="adm-msg">{message}</pre>
            <div className="adm-actions">
              {wa && <a className="btn btn-secondary" href={wa} target="_blank" rel="noopener noreferrer">פתיחה ב-WhatsApp עם ההודעה</a>}
              {!b.welcomeSent && can(admin.role, "welcome_sent") && <ActionForm action="welcome_sent" back={back()} rid={rid} label="סימון: ההודעה נשלחה" />}
            </div>
            <p className="adm-muted">שום הודעה לא נשלחת אוטומטית. הסימון &quot;נשלחה&quot; הוא אישור ידני שלך.</p>
          </div>
        )}
      </div>
    );
  };

  // ---------- Transaction detail ----------
  const txDetail = (t: Txn) => (
    <div className="adm-card adm-detail" id="detail">
      <div className="adm-detail-head">
        <h2 dir="ltr">#{t.id}</h2>
        <Pill s={st(t)} label={TX_STATUS_HE[st(t)]} />
        <a className="adm-close" href={href({ view })}>סגירה ✕</a>
      </div>
      <dl className="adm-dl">
        <dt>סכום</dt><dd>{t.sum !== null ? ils(t.sum) : t.sumRaw}{t.wrongAmount ? ` · לא תואם את המחיר (${ils(price)})` : ""}</dd>
        <dt>משלם</dt><dd>{t.fullName || "—"}</dd>
        <dt>טלפון</dt><dd dir="ltr">{t.phone || "—"}</dd>
        <dt>אימייל</dt><dd dir="ltr">{t.email || "—"}</dd>
        <dt>מקור</dt><dd>{t.source === "manual_entry" ? `קליטה ידנית · ${t.enteredBy}` : t.simulated ? "סימולציה בממשק הניהול (לא עסקה אמיתית)" : `הודעת Grow · ${t.ipPublished ? "מכתובת של Grow" : "לא מכתובת של Grow"}`}</dd>
        <dt>התקבלה</dt><dd>{fmt(t.receivedAt)}{t.paymentDate ? ` · תאריך תשלום ${t.paymentDate}` : ""}</dd>
        <dt>משויכת ל</dt><dd>{t.linkedReg ? <a href={href({ view: "buyers", r: t.linkedReg })}>{state.buyers.get(t.linkedReg)?.row.full_name ?? t.linkedReg}</a> : "—"}{t.link ? ` · ${t.link.by === "system" ? "אוטומטית" : t.link.by}` : ""}</dd>
        {t.suggestedReg && !t.linkedReg && <><dt>הצעה</dt><dd><a href={href({ view: "buyers", r: t.suggestedReg })}>{state.buyers.get(t.suggestedReg)?.row.full_name}</a> (לא שויכה אוטומטית)</dd></>}
        {t.rejected && <><dt>נדחתה</dt><dd>{t.rejected.by} · {fmt(t.rejected.at)}{t.rejected.reason ? ` · ${t.rejected.reason}` : ""}</dd></>}
      </dl>
      {!t.approvedFor && !t.rejected && (
        <div className="adm-actions">
          {!t.linkedReg && can(admin.role, "link") && (
            <ActionForm action="link" back={back()} tx={t.id} label="שיוך להרשמה">
              <select name="rid" required defaultValue={t.suggestedReg ?? ""}>
                <option value="" disabled>בחירת הרשמה</option>
                {linkable.map((b) => <option key={b.row.registration_id} value={b.row.registration_id}>{buyerLabel(b)}</option>)}
              </select>
            </ActionForm>
          )}
          {t.linkedReg && can(admin.role, "unlink") && <ActionForm action="unlink" back={back()} tx={t.id} label="דחיית ההתאמה" />}
          {!t.duplicateFlag && can(admin.role, "flag_duplicate") && <ActionForm action="flag_duplicate" back={back()} tx={t.id} label="חשד לחיוב כפול" />}
          {can(admin.role, "reject_payment") && (
            <ActionForm action="reject_payment" back={back()} tx={t.id} label="דחיית העסקה" kind="danger">
              <input name="reason" placeholder="סיבה (לא חובה)" maxLength={200} />
            </ActionForm>
          )}
        </div>
      )}
    </div>
  );

  // ---------- Lists ----------
  const matchQ = (b: Buyer) => !q || [b.row.full_name, b.row.phone, b.row.email].some((v) => v.toLowerCase().includes(q));
  const listBuyers = buyers.filter((b) => matchQ(b) && (!fStatus || b.status === fStatus)).reverse();
  const attention = txns.filter((t) => needsAttention(state, t)).reverse();
  const SB: BuyerStatus[] = ["pending_payment", "payment_notification_received", "pending_manual_verification", "paid", "possible_duplicate", "payment_rejected", "refund_pending", "refunded", "pre_registered"];

  const txTable = (list: Txn[]) => (
    <table className="adm-table">
      <thead><tr><th>עסקה</th><th>סטטוס</th><th>סכום</th><th>משלם</th><th>טלפון</th><th>התקבלה</th><th>משויכת ל</th></tr></thead>
      <tbody>
        {list.map((t) => (
          <tr key={t.id}>
            <td data-l="עסקה"><a href={href({ view, t: t.id })} dir="ltr">#{t.id}</a></td>
            <td data-l="סטטוס"><Pill s={st(t)} label={TX_STATUS_HE[st(t)]} />{t.simulated && <> <Pill s="sim" label="בדיקה" /></>}</td>
            <td data-l="סכום">{t.sum !== null ? ils(t.sum) : t.sumRaw}</td>
            <td data-l="משלם">{t.fullName || "—"}</td>
            <td data-l="טלפון"><bdi dir="ltr">{t.phone || "—"}</bdi></td>
            <td data-l="התקבלה">{fmt(t.receivedAt)}</td>
            <td data-l="משויכת ל">{t.linkedReg ? state.buyers.get(t.linkedReg)?.row.full_name : t.suggestedReg ? `הצעה: ${state.buyers.get(t.suggestedReg)?.row.full_name}` : "—"}</td>
          </tr>
        ))}
        {list.length === 0 && <tr><td colSpan={7} className="adm-muted">אין עסקאות להצגה.</td></tr>}
      </tbody>
    </table>
  );

  const outbox = summarizeOutboxRows(outboxRows);
  const notifyFailed = outbox.filter((o) => !o.sent).length;
  const simAllowed = env().APP_ENV !== "production" && admin.role === "owner" && growNotifyEnabled(cfg);
  const selB = selR ? state.buyers.get(selR) : undefined;
  const selTx = selT ? state.txns.get(selT) : undefined;
  const tabs: [string, string, number | null][] = [
    ["attention", "דורש טיפול", attention.length],
    ["buyers", "רוכשים", null],
    ["txns", "עסקאות", null],
    ["log", "יומן פעולות", null],
    ...(can(admin.role, "txn_manual") ? ([["manual", "קליטת עסקה ידנית", null]] as [string, string, null][]) : []),
    ...(notifyOn ? ([["notify", "התראות מייל", notifyFailed || null]] as [string, string, number | null][]) : []),
    ...(simAllowed ? ([["sim", "בדיקות (סימולציה)", null]] as [string, string, null][]) : []),
  ];

  return (
    <div className="adm">
      <header className="adm-top">
        <div>
          <h1>ניהול רוכשים</h1>
          <p className="adm-muted">{cfg.challenge.name} · מחזור <bdi dir="ltr">{cfg.challenge.cohortId}</bdi> · {ils(price)}</p>
        </div>
        <div className="adm-user">
          <span>{admin.name} · {admin.role === "owner" ? "בעלים" : admin.role === "manager" ? "מנהל" : "צפייה"}</span>
          {admin.role === "owner" && <a className="btn btn-secondary" href="/api/admin/export">ייצוא CSV</a>}
          <form method="post" action="/api/admin/logout"><button className="btn btn-secondary" type="submit">יציאה</button></form>
        </div>
      </header>
      {flash}

      <section className="adm-kpis" aria-label="סיכום">
        {kpis.map(([label, value, to]) => (
          <a key={label} className="adm-kpi" href={to}><span className="adm-kpi-v">{value}</span><span className="adm-kpi-l">{label}</span></a>
        ))}
      </section>
      <section className="adm-sources" aria-label="מקורות הרשמה">
        <span className="adm-muted">מקורות הרשמה:</span>
        {[...srcCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, n]) => <span key={k} className="adm-chip">{k} · {n}</span>)}
      </section>

      <nav className="adm-tabs" aria-label="תצוגות">
        {tabs.map(([id, label, n]) => (
          <a key={id} href={href({ view: id })} aria-current={view === id ? "page" : undefined}>{label}{n ? <b>{n}</b> : null}</a>
        ))}
      </nav>

      {selB && buyerDetail(selB)}
      {!selB && selTx && txDetail(selTx)}

      {view === "attention" && (
        <section>
          <p className="adm-muted">עסקאות ממתינות לאישור, עסקאות בלי שיוך, בסכום שגוי או בחשד לכפילות. לפני כל אישור בודקים את העסקה בממשק Grow.</p>
          {txTable(attention)}
          {state.rejectedNotifications.length > 0 && (
            <details className="adm-card">
              <summary>הודעות Grow שלא נקלטו כתשלום ({state.rejectedNotifications.length})</summary>
              <ul>{state.rejectedNotifications.slice(-50).reverse().map((r, i) => <li key={i}>{fmt(r.at)} · #{r.tx} · {r.verdict} · {r.sum} · {r.phone}</li>)}</ul>
            </details>
          )}
        </section>
      )}

      {view === "buyers" && (
        <section>
          <form className="adm-filter" method="get" action="/admin">
            <input type="hidden" name="view" value="buyers" />
            <input name="q" defaultValue={q} placeholder="חיפוש לפי שם, טלפון או אימייל" aria-label="חיפוש" />
            <select name="status" defaultValue={fStatus} aria-label="סינון לפי סטטוס">
              <option value="">כל הסטטוסים</option>
              {SB.map((s) => <option key={s} value={s}>{BUYER_STATUS_HE[s]}</option>)}
            </select>
            <button className="btn btn-secondary" type="submit">סינון</button>
          </form>
          <table className="adm-table">
            <thead><tr><th>שם מלא</th><th>טלפון</th><th>אימייל</th><th>נרשם</th><th>סטטוס</th><th>סכום</th><th>עסקת Grow</th><th>הודעת תשלום</th><th>אישור</th><th>מקור</th><th>גישה</th><th>הודעה נשלחה</th></tr></thead>
            <tbody>
              {listBuyers.map((b) => {
                const tx = b.paid?.tx ? state.txns.get(b.paid.tx) : b.txIds.map((id) => state.txns.get(id)).find((t) => t && !t.rejected);
                const s = sources.get(b.row.registration_id);
                return (
                  <tr key={b.row.registration_id}>
                    <td data-l="שם"><a href={href({ view: "buyers", ...(q ? { q } : {}), ...(fStatus ? { status: fStatus } : {}), r: b.row.registration_id })}>{b.row.full_name}</a></td>
                    <td data-l="טלפון"><bdi dir="ltr">{b.row.phone}</bdi></td>
                    <td data-l="אימייל"><bdi dir="ltr">{b.row.email}</bdi></td>
                    <td data-l="נרשם">{fmt(b.row.created_at)}</td>
                    <td data-l="סטטוס"><Pill s={b.status} label={BUYER_STATUS_HE[b.status]} /></td>
                    <td data-l="סכום">{tx?.sum !== undefined && tx?.sum !== null ? ils(tx.sum) : "—"}</td>
                    <td data-l="עסקת Grow"><bdi dir="ltr">{tx ? `#${tx.id}` : b.paid?.tx ? `#${b.paid.tx}` : "—"}</bdi></td>
                    <td data-l="הודעת תשלום">{tx ? fmt(tx.receivedAt) : "—"}</td>
                    <td data-l="אישור">{b.paid ? fmt(b.paid.at) : "—"}</td>
                    <td data-l="מקור">{s?.utm_source || s?.referrer_host || "—"}</td>
                    <td data-l="גישה">{hasAccess(b) ? "✓" : "—"}</td>
                    <td data-l="הודעה נשלחה">{b.welcomeSent ? "✓" : "—"}</td>
                  </tr>
                );
              })}
              {listBuyers.length === 0 && <tr><td colSpan={12} className="adm-muted">אין הרשמות להצגה.</td></tr>}
            </tbody>
          </table>
        </section>
      )}

      {view === "txns" && <section>{txTable([...txns].reverse())}</section>}

      {view === "log" && (
        <section>
          <table className="adm-table">
            <thead><tr><th>מתי</th><th>מי</th><th>פעולה</th><th>הרשמה</th><th>עסקה</th><th>תוצאה</th></tr></thead>
            <tbody>
              {[...state.events].reverse().slice(0, 300).map((e) => {
                const r = state.results.get(e.eventId);
                return (
                  <tr key={e.eventId}>
                    <td data-l="מתי">{fmt(e.at)}</td>
                    <td data-l="מי">{e.actor}</td>
                    <td data-l="פעולה">{OK_HE[e.action] ?? e.action}{e.data.simulated === "yes" ? " (בדיקה מדומה)" : ""}</td>
                    <td data-l="הרשמה">{e.registrationId ? state.buyers.get(e.registrationId)?.row.full_name ?? e.registrationId.slice(0, 8) : "—"}</td>
                    <td data-l="עסקה"><bdi dir="ltr">{e.transactionId ? `#${e.transactionId}` : "—"}</bdi></td>
                    <td data-l="תוצאה">{r?.applied ? "בוצע" : `לא בוצע · ${REASON_HE[r?.reason ?? ""] ?? r?.reason}`}</td>
                  </tr>
                );
              })}
              {state.events.length === 0 && <tr><td colSpan={6} className="adm-muted">עדיין אין פעולות.</td></tr>}
            </tbody>
          </table>
        </section>
      )}

      {view === "manual" && can(admin.role, "txn_manual") && (
        <section className="adm-card">
          <h2>קליטת עסקה ידנית</h2>
          <p className="adm-muted">לעסקה שמופיעה בממשק Grow ולא הגיעה כהודעה לאתר. קליטה לא מאשרת תשלום: אחרי הקליטה משייכים אותה להרשמה ומאשרים.</p>
          <ActionForm action="txn_manual" back={href({ view: "attention" })} label="קליטת העסקה" kind="primary">
            <div className="adm-grid">
              <label>מספר עסקה ב-Grow<input name="tx" required pattern="[A-Za-z0-9_\-]{1,64}" dir="ltr" /></label>
              <label>סכום (₪)<input name="sum" required inputMode="decimal" pattern="\d+(\.\d{1,2})?" defaultValue={String(price)} dir="ltr" /></label>
              <label>שם המשלם<input name="fullName" maxLength={80} /></label>
              <label>טלפון<input name="phone" maxLength={20} dir="ltr" /></label>
              <label>אימייל<input name="email" maxLength={120} dir="ltr" /></label>
              <label>תאריך התשלום<input name="paymentDate" maxLength={20} placeholder="dd/mm/yy" dir="ltr" /></label>
            </div>
          </ActionForm>
        </section>
      )}

      {view === "notify" && notifyOn && (
        <section className="adm-card">
          <h2>התראות מייל לעסק</h2>
          <p className="adm-muted">
            {emailConfigured() ? "שירות המייל מוגדר." : "שירות המייל עדיין לא מוגדר (RESEND_API_KEY / NOTIFY_FROM). ההתראות נרשמות כממתינות ויישלחו אחרי ההגדרה."}{" "}
            נמענים: <bdi dir="ltr">{cfg.notifications?.registrationEmail?.to.join(", ") ?? "—"}</bdi>. התראה על אישור תשלום: {cfg.notifications?.paymentApprovedEmail?.enabled ? "פעילה" : "כבויה"}.
          </p>
          <table className="adm-table">
            <thead><tr><th>מתי</th><th>הרשמה</th><th>סוג</th><th>מצב</th><th>ניסיונות</th><th>שגיאה אחרונה</th></tr></thead>
            <tbody>
              {[...outbox].reverse().slice(0, 200).map((o) => (
                <tr key={`${o.kind}:${o.rid}`}>
                  <td data-l="מתי">{fmt(o.at)}</td>
                  <td data-l="הרשמה">{state.buyers.get(o.rid)?.row.full_name ?? o.rid.slice(0, 8)}</td>
                  <td data-l="סוג">{o.kind === "registration" ? "הרשמה חדשה" : "תשלום אושר"}</td>
                  <td data-l="מצב">{o.sent ? <Pill s="paid" label="נשלח" /> : o.lastError === "not_configured" ? <Pill s="pending_manual_verification" label="ממתין להגדרה" /> : <Pill s="payment_rejected" label="נכשל" />}</td>
                  <td data-l="ניסיונות">{o.attempts}</td>
                  <td data-l="שגיאה אחרונה"><bdi dir="ltr">{o.sent ? "—" : o.lastError || "—"}</bdi></td>
                </tr>
              ))}
              {outbox.length === 0 && <tr><td colSpan={6} className="adm-muted">עדיין אין התראות.</td></tr>}
            </tbody>
          </table>
          {admin.role !== "viewer" && notifyFailed > 0 && (
            <form method="post" action="/api/admin/notify-retry" className="adm-actions">
              <button className="btn btn-secondary" type="submit">שליחה חוזרת של התראות שלא נשלחו</button>
            </form>
          )}
        </section>
      )}

      {view === "sim" && simAllowed && (
        <section className="adm-card">
          <h2>בדיקות · הודעת תשלום מדומה</h2>
          <p className="adm-muted">זמין רק מחוץ ל-Production ולבעלים בלבד. יוצר הודעה בפורמט של Grow, מסומנת &quot;סימולציה&quot; ועם מספר עסקה שמתחיל ב-SIM-. לא מתבצע חיוב ולא נוצרת עסקה ב-Grow.</p>
          <form method="post" action="/api/admin/simulate" className="adm-act">
            <input type="hidden" name="back" value={href({ view: "attention" })} />
            <div className="adm-grid">
              <label>טלפון המשלם<input name="phone" required maxLength={20} dir="ltr" /></label>
              <label>שם המשלם<input name="fullName" maxLength={80} /></label>
              <label>אימייל (לא חובה)<input name="email" maxLength={120} dir="ltr" /></label>
              <label>סכום (₪)<input name="sum" defaultValue={String(price)} maxLength={12} dir="ltr" /></label>
              <label>מספר עסקה (לא חובה, לבדיקת כפילות)<input name="tx" maxLength={40} dir="ltr" placeholder="SIM-…" /></label>
              <label>סטטוס<select name="statusCode" defaultValue="2"><option value="2">שולם</option><option value="3">לא שולם</option></select></label>
            </div>
            <button className="btn btn-primary" type="submit">שליחת הודעה מדומה</button>
          </form>
        </section>
      )}
    </div>
  );
}

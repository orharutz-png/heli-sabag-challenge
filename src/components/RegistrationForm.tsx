"use client";

import { useEffect, useState } from "react";
import { trackBeforeNavigation } from "./Analytics";

type Consent = { id: string; label: string; required: boolean; link?: { label: string; href: string } };
type FieldCopy = { label?: string; placeholder?: string };
type Messages = { submitting?: string; success?: string; genericError?: string; phoneInvalid?: string; emailInvalid?: string };
type Props = {
  submitLabel: string;
  consents: Consent[];
  note?: string;
  fields?: { fullName?: FieldCopy; phone?: FieldCopy; email?: FieldCopy };
  messages?: Messages;
  /** v1.5.1: set only for a paid, non-pre-registration site with analytics.initiateCheckout. */
  checkoutEvent?: { value: number; currency: string };
};

const SOURCE_KEY = "cf_src";
const UTM = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"] as const;
const CLICK_IDS = ["fbclid", "gclid", "ttclid", "msclkid"] as const;

/**
 * v1.6: first-touch campaign source for this tab (sessionStorage). Only UTM values, the TYPE of an ad click id
 * (never its value), the landing path and the referrer's host are kept — no query values beyond UTM.
 */
function readSource(): Record<string, string> | undefined {
  try {
    const saved = sessionStorage.getItem(SOURCE_KEY);
    if (saved) return JSON.parse(saved) as Record<string, string>;
    const q = new URLSearchParams(window.location.search);
    const src: Record<string, string> = {};
    for (const k of UTM) {
      const v = q.get(k);
      if (v) src[k] = v.slice(0, 150);
    }
    const click = CLICK_IDS.find((k) => q.has(k));
    if (click) src.click_id = click;
    src.landing_path = window.location.pathname.slice(0, 150);
    if (document.referrer) {
      try {
        const host = new URL(document.referrer).host;
        if (host && host !== window.location.host) src.referrer_host = host.slice(0, 150);
      } catch {
        /* ignore */
      }
    }
    sessionStorage.setItem(SOURCE_KEY, JSON.stringify(src));
    return src;
  } catch {
    return undefined;
  }
}

const newKey = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");

export function RegistrationForm({ submitLabel, consents, note, fields = {}, messages = {}, checkoutEvent }: Props) {
  const [requestKey] = useState(newKey);
  useEffect(() => {
    readSource();
  }, []);
  const [busy, setBusy] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const fd = new FormData(e.currentTarget);
    // v1.6.1: check everything in the browser first, mark ALL problems next to their fields and focus the first one.
    const pre: Record<string, string> = {};
    const name = String(fd.get("fullName") ?? "").replace(/\s+/g, " ").trim();
    if (name.length < 2) pre.fullName = "נא להזין שם מלא";
    const phoneDigits = String(fd.get("phone") ?? "").replace(/[\s\-().+]/g, "");
    if (!/^\d{8,15}$/.test(phoneDigits)) pre.phone = messages.phoneInvalid ?? "נא להזין מספר טלפון תקין";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(fd.get("email") ?? "").trim())) pre.email = messages.emailInvalid ?? "נא להזין כתובת אימייל תקינה";
    for (const c of consents) if (c.required && fd.get(`consent_${c.id}`) !== "on") pre[`consent_${c.id}`] = "יש לסמן כדי להמשיך";
    const firstKey = Object.keys(pre)[0];
    if (firstKey) {
      setError(null);
      setFieldErrors(pre);
      const el = e.currentTarget.querySelector<HTMLElement>(firstKey.startsWith("consent_") ? `[name="${firstKey}"]` : `#${firstKey}`);
      el?.focus();
      return;
    }
    setBusy(true);
    setError(null);
    setFieldErrors({});
    try {
      const res = await fetch("/api/register", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          fullName: String(fd.get("fullName") ?? ""),
          phone: String(fd.get("phone") ?? ""),
          email: String(fd.get("email") ?? ""),
          website: String(fd.get("website") ?? ""),
          consents: Object.fromEntries(consents.map((c) => [c.id, fd.get(`consent_${c.id}`) === "on"])),
          requestKey,
          source: readSource(),
        }),
        signal: AbortSignal.timeout(20_000),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; redirectUrl?: string; message?: string; fieldErrors?: Record<string, string> };
      if (res.ok && data.ok && data.redirectUrl) {
        // Success is shown only AFTER the server confirmed the registration was saved.
        // v1.5.1: InitiateCheckout only when the server sends the visitor on to a payment page (not to /thank-you).
        // eventID = this form's request key: a double click / retry reuses it, so Meta counts one checkout.
        if (checkoutEvent && !data.redirectUrl.startsWith("/thank-you")) {
          await trackBeforeNavigation({ name: "initiate_checkout", params: { id: `ic_${requestKey}`, value: checkoutEvent.value, currency: checkoutEvent.currency } });
        }
        if (messages.success) {
          setSuccess(true);
          setTimeout(() => window.location.assign(data.redirectUrl!), 700);
        } else window.location.assign(data.redirectUrl);
        return;
      }
      const fe = { ...(data.fieldErrors ?? {}) };
      if (fe.phone && messages.phoneInvalid) fe.phone = messages.phoneInvalid;
      if (fe.email && messages.emailInvalid) fe.email = messages.emailInvalid;
      setFieldErrors(fe);
      setError(res.status >= 500 && messages.genericError ? messages.genericError : (data.message ?? "משהו השתבש. הפרטים לא נשמרו, נסו שוב."));
    } catch {
      setError(messages.genericError ?? "החיבור איטי או נותק. הפרטים לא נשמרו — נסו שוב.");
    }
    setBusy(false);
  }

  const fe = (k: string) => fieldErrors[k];
  return (
    <form onSubmit={onSubmit} noValidate aria-describedby={error ? "form-error" : undefined}>
      {error && (
        <div id="form-error" className="alert alert-error" role="alert">
          {error}
        </div>
      )}
      {success && (
        <div className="alert alert-ok" role="status" data-testid="registration-success">
          {messages.success}
        </div>
      )}
      <div className="field">
        <label htmlFor="fullName">{fields.fullName?.label ?? "שם מלא"}</label>
        <input id="fullName" name="fullName" placeholder={fields.fullName?.placeholder} autoComplete="name" required minLength={2} maxLength={80} aria-invalid={!!fe("fullName")} aria-describedby={fe("fullName") ? "fullName-err" : undefined} />
        {fe("fullName") && <span id="fullName-err" className="err">{fe("fullName")}</span>}
      </div>
      <div className="field">
        <label htmlFor="phone">{fields.phone?.label ?? "טלפון"}</label>
        <input id="phone" name="phone" placeholder={fields.phone?.placeholder} type="tel" inputMode="tel" autoComplete="tel" required aria-invalid={!!fe("phone")} aria-describedby={fe("phone") ? "phone-err" : undefined} />
        {fe("phone") && <span id="phone-err" className="err">{fe("phone")}</span>}
      </div>
      <div className="field">
        <label htmlFor="email">{fields.email?.label ?? "אימייל"}</label>
        <input id="email" name="email" placeholder={fields.email?.placeholder} type="email" inputMode="email" autoComplete="email" required aria-invalid={!!fe("email")} aria-describedby={fe("email") ? "email-err" : undefined} />
        {fe("email") && <span id="email-err" className="err">{fe("email")}</span>}
      </div>
      <div className="hp" aria-hidden="true">
        <label htmlFor="website">אתר</label>
        <input id="website" name="website" tabIndex={-1} autoComplete="off" />
      </div>
      {consents.map((c) => (
        <div key={c.id}>
          <label className="check">
            <input type="checkbox" name={`consent_${c.id}`} required={c.required} aria-invalid={!!fe(`consent_${c.id}`)} aria-describedby={fe(`consent_${c.id}`) ? `consent_${c.id}-err` : undefined} />
            <span>
              {c.label}
              {c.required && <span aria-hidden="true"> *</span>}
              {c.link && (
                <>
                  {" "}
                  (<a href={c.link.href} target="_blank" rel="noopener">{c.link.label}</a>)
                </>
              )}
            </span>
          </label>
          {fe(`consent_${c.id}`) && <span id={`consent_${c.id}-err`} className="err">{fe(`consent_${c.id}`)}</span>}
        </div>
      ))}
      <button type="submit" className="btn btn-primary btn-block" disabled={busy || success} aria-busy={busy}>
        {busy && !success ? (messages.submitting ?? "שומר…") : submitLabel}
      </button>
      {note && <p className="form-note" style={{ marginTop: 12 }}>{note}</p>}
    </form>
  );
}

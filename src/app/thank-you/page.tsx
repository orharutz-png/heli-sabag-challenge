import Link from "next/link";
import { cookies } from "next/headers";
import { getConfig } from "@/server/config";
import { serverNow } from "@/server/clock";
import { getSheet } from "@/server/sheets";
import { portalPassword, SetupBlockedError } from "@/server/env";
import { readRegistrationReceipt, REG_COOKIE } from "@/server/session";
import { TrackEvent } from "@/components/Analytics";
import { PaymentStatusPoller } from "@/components/Refreshers";
import { CopyButton } from "@/components/CopyButton";
import type { ResolvedConfig } from "@/config/resolve";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };

function Status({ icon, title, text, children }: { icon: string; title: string; text?: string; children?: React.ReactNode }) {
  return (
    <section className="wrap narrow status-page">
      <div className="status-icon" aria-hidden="true">{icon}</div>
      <h1 style={{ fontSize: "clamp(1.8rem,5vw,2.6rem)" }}>{title}</h1>
      {text && <p className="lead">{text}</p>}
      {children}
    </section>
  );
}

function Access({ cfg }: { cfg: ResolvedConfig }) {
  const T = cfg.thankYou;
  const portalOn = cfg.portalEnabled;
  // v1.3: with the portal off the password is never read, so it can't reach the HTML.
  let password: string | null = null;
  if (portalOn) {
    try {
      password = portalPassword();
    } catch (e) {
      if (!(e instanceof SetupBlockedError)) throw e;
    }
  }
  const whatsapp = cfg.whatsapp.groupUrl ? (
    <a className="btn btn-whatsapp btn-block" href={cfg.whatsapp.groupUrl} target="_blank" rel="noopener noreferrer">{T.whatsappLabel}</a>
  ) : T.whatsappPendingText ? (
    // Neutral "coming soon" state: no inactive button presented as active.
    <div className="alert alert-info" role="note" data-testid="whatsapp-pending">{T.whatsappPendingText}</div>
  ) : (
    <div className="alert alert-error">קישור קבוצת ה-WhatsApp ממתין להגדרה</div>
  );
  const portal = portalOn ? (
    <>
      {/* portalLabel/passwordLabel are required by the schema while the portal is enabled. */}
      <Link className="btn btn-primary btn-block" href="/portal">{T.portalLabel!}</Link>
      {password ? (
        <div className="secret">
          <div>
            <div className="form-note">{T.passwordLabel!}</div>
            <code data-testid="portal-password">{password}</code>
          </div>
          <CopyButton value={password} />
        </div>
      ) : (
        <div className="alert alert-error">סיסמת הפורטל ממתינה להגדרה</div>
      )}
    </>
  ) : null;

  // v1.0 layout when no step copy is configured.
  if (!T.whatsappText && !T.portalText && !T.nextStep) {
    return (
      <div className="access" data-testid="access-details">
        {whatsapp}
        {portal}
      </div>
    );
  }
  return (
    <div className="access" data-testid="access-details">
      <ol className="ty-steps">
        <li className="ty-step">
          {T.whatsappText && <p>{T.whatsappText}</p>}
          {whatsapp}
        </li>
        {portal && (
          <li className="ty-step">
            {T.portalText && <p>{T.portalText}</p>}
            {portal}
          </li>
        )}
        {T.nextStep && (
          <li className="ty-step">
            <h2 className="ty-step-title">{T.nextStep.title}</h2>
            <p>{T.nextStep.text}</p>
          </li>
        )}
      </ol>
      {T.signoff && <p className="ty-signoff">{T.signoff}</p>}
    </div>
  );
}

/**
 * Access details appear ONLY when the server confirms:
 *  - free: this browser holds a signed receipt from a successful saved registration
 *  - paid: the registration row is marked paid by a verified provider webhook
 * Query strings and direct visits never unlock anything.
 */
export default async function ThankYouPage() {
  const cfg = getConfig();
  const now = await serverNow();
  const receipt = readRegistrationReceipt((await cookies()).get(REG_COOKIE)?.value, cfg.challenge.cohortId, now.getTime());
  const T = cfg.thankYou;

  if (!receipt) {
    return (
      <Status icon="?" title="לא נמצאה הרשמה בדפדפן הזה" text="אם נרשמת ממכשיר אחר, פרטי הגישה מופיעים שם או בקבוצת ה-WhatsApp.">
        <Link className="btn btn-primary" href="/">לדף ההרשמה</Link>
      </Status>
    );
  }

  if (receipt.m === "pre") {
    // v1.4: a pre-registration never unlocks the portal or the password, even after the registration opens.
    // v1.6: the WhatsApp group button is shown only when the client opted in (preRegistration.showWhatsapp).
    // Same response for a new and a repeat pre-registration.
    const pre = cfg.registration.preRegistration;
    const preWhatsapp = pre?.showWhatsapp && cfg.whatsapp.groupUrl ? cfg.whatsapp.groupUrl : null;
    if (preWhatsapp) {
      // Separate branch on purpose: sites without showWhatsapp keep a byte-identical page (no extra child slot).
      return (
        <Status icon="✓" title={pre!.thankYouTitle} text={pre!.thankYouText}>
          <div className="ty-whatsapp" data-testid="pre-whatsapp">
            {T.whatsappText && <p>{T.whatsappText}</p>}
            <a className="btn btn-whatsapp btn-block" href={preWhatsapp} target="_blank" rel="noopener noreferrer">{T.whatsappLabel}</a>
          </div>
          <Link className="btn btn-secondary" href="/">חזרה לדף הבית</Link>
          <TrackEvent name="lead" id={receipt.rid} />
        </Status>
      );
    }
    return (
      <Status icon="✓" title={pre?.thankYouTitle ?? "הפרטים נשמרו"} text={pre?.thankYouText ?? "נעדכן אותך כשההרשמה תיפתח."}>
        <Link className="btn btn-secondary" href="/">חזרה לדף הבית</Link>
        <TrackEvent name="lead" id={receipt.rid} />
      </Status>
    );
  }

  if (receipt.m === "free") {
    // Identical for a new and a repeat registration: the page must not reveal whether an email was already
    // registered. A repeat gets the same registration id, so Meta deduplicates it by eventID.
    return (
      <Status icon="✓" title={T.title} text={T.text}>
        <Access cfg={cfg} />
        <TrackEvent name="registration" id={receipt.rid} />
      </Status>
    );
  }

  if (receipt.m === "manual") {
    return (
      <Status icon="⏳" title={T.manualPendingTitle} text={T.manualPendingText}>
        <TrackEvent name="lead" id={receipt.rid} />
      </Status>
    );
  }

  let status: string | undefined;
  try {
    status = (await getSheet().findById(cfg.challenge.sheetTabName, receipt.rid))?.payment_status;
  } catch {
    status = "unavailable";
  }
  const paid = cfg.registration.paid!;

  if (status === "paid") {
    return (
      <Status icon="✓" title={T.title} text={T.text}>
        <Access cfg={cfg} />
        <TrackEvent name="purchase" id={receipt.rid} value={paid.price} currency={paid.currency} />
      </Status>
    );
  }
  if (status === "failed") {
    return (
      <Status icon="!" title={T.paymentFailedTitle} text={T.paymentFailedText}>
        <Link className="btn btn-primary" href="/#register">חזרה להרשמה</Link>
      </Status>
    );
  }
  return (
    <Status icon="⏳" title={T.pendingPaymentTitle} text={status === "unavailable" ? "לא הצלחנו לבדוק את הסטטוס כרגע. הדף ינסה שוב." : T.pendingPaymentText}>
      <PaymentStatusPoller />
      <TrackEvent name="lead" id={receipt.rid} />
    </Status>
  );
}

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
  let password: string | null = null;
  try {
    password = portalPassword();
  } catch (e) {
    if (!(e instanceof SetupBlockedError)) throw e;
  }
  const T = cfg.thankYou;
  return (
    <div className="access" data-testid="access-details">
      {cfg.whatsapp.groupUrl ? (
        <a className="btn btn-whatsapp btn-block" href={cfg.whatsapp.groupUrl} target="_blank" rel="noopener noreferrer">{T.whatsappLabel}</a>
      ) : (
        <div className="alert alert-error">קישור קבוצת ה-WhatsApp ממתין להגדרה</div>
      )}
      <Link className="btn btn-primary btn-block" href="/portal">{T.portalLabel}</Link>
      {password ? (
        <div className="secret">
          <div>
            <div className="form-note">{T.passwordLabel}</div>
            <code data-testid="portal-password">{password}</code>
          </div>
          <CopyButton value={password} />
        </div>
      ) : (
        <div className="alert alert-error">סיסמת הפורטל ממתינה להגדרה</div>
      )}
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

  if (receipt.m === "free") {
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

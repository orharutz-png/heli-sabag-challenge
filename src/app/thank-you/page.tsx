import Link from "next/link";
import { cookies } from "next/headers";
import { getConfig } from "@/server/config";
import { serverNow } from "@/server/clock";
import { getSheet } from "@/server/sheets";
import { readRegistrationReceipt, REG_COOKIE } from "@/server/session";
import { TrackEvent } from "@/components/Analytics";
import { PaymentStatusPoller } from "@/components/Refreshers";
import { AccessDetails as Access } from "@/components/AccessDetails";
import { purchaseDeskEnabled } from "@/server/purchases/store";
import { registrationHasAccess } from "@/server/purchases/access";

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
    // v1.6 purchase desk: this browser's registration shows access ONLY after an admin approved the payment
    // (ledger), never because of a provider notification or a success URL.
    if (purchaseDeskEnabled(cfg)) {
      const approved = await registrationHasAccess(cfg, getSheet(), receipt.rid).catch(() => false);
      if (approved) {
        return (
          <Status icon="✓" title={T.title} text={T.text}>
            <Access cfg={cfg} />
            {/* v1.6: NO browser Purchase for a manual approval. The buyer may never return to this page (the
                personal access link has no tags), and a Preview approval can be a simulation. Purchase for the
                manual flow needs a server-side event (Conversions API) fired by the approval itself — not built yet. */}
          </Status>
        );
      }
      return (
        <Status icon="⏳" title={T.manualPendingTitle} text={T.manualPendingText}>
          <PaymentStatusPoller until="paid" everyMs={20_000} maxPolls={15} />
          <TrackEvent name="lead" id={receipt.rid} />
        </Status>
      );
    }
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

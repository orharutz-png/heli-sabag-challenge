import Link from "next/link";
import { portalPassword, SetupBlockedError } from "@/server/env";
import { CopyButton } from "@/components/CopyButton";
import type { ResolvedConfig } from "@/config/resolve";

/**
 * WhatsApp group + portal entry + password. Server component: rendered ONLY after the server decided this
 * visitor has access (thank-you page or a v1.6 personal access page). `portalEntry` replaces the plain
 * /portal link with a form that opens a portal session directly (personal access page).
 *
 * Order is deliberate (fix 17.12.2026, same root cause found on another client site: a real customer
 * missed her access code entirely because the WhatsApp button rendered first and was the only thing she
 * noticed). The access code/portal entry — the actual product — must render before WhatsApp, in both
 * layouts below. Do not reorder without equally strong justification.
 */
export function AccessDetails({ cfg, portalEntry }: { cfg: ResolvedConfig; portalEntry?: React.ReactNode }) {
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
      {/* portalLabel/passwordLabel are required by the schema while the portal is enabled. */}
      {portalEntry ?? <Link className="btn btn-primary btn-block" href="/portal">{T.portalLabel!}</Link>}
    </>
  ) : null;

  // v1.0 layout when no step copy is configured.
  if (!T.whatsappText && !T.portalText && !T.nextStep) {
    return (
      <div className="access" data-testid="access-details">
        {portal}
        {whatsapp}
      </div>
    );
  }
  return (
    <div className="access" data-testid="access-details">
      <ol className="ty-steps">
        {portal && (
          <li className="ty-step">
            {T.portalText && <p>{T.portalText}</p>}
            {portal}
          </li>
        )}
        <li className="ty-step">
          {T.whatsappText && <p>{T.whatsappText}</p>}
          {whatsapp}
        </li>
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


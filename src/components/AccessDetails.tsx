import Link from "next/link";
import { portalPassword, SetupBlockedError } from "@/server/env";
import { CopyButton } from "@/components/CopyButton";
import type { ResolvedConfig } from "@/config/resolve";

/**
 * WhatsApp group + portal entry + password. Server component: rendered ONLY after the server decided this
 * visitor has access (thank-you page or a v1.6 personal access page). `portalEntry` replaces the plain
 * /portal link with a form that opens a portal session directly (personal access page).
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
      {/* portalLabel/passwordLabel are required by the schema while the portal is enabled. */}
      {portalEntry ?? <Link className="btn btn-primary btn-block" href="/portal">{T.portalLabel!}</Link>}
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


import { getConfig } from "@/server/config";
import { serverNow } from "@/server/clock";
import { isRegistrationOpen } from "@/lib/schedule";
import { RegistrationForm } from "@/components/RegistrationForm";

const currencySymbol: Record<string, string> = { ILS: "₪", USD: "$", EUR: "€" };

/**
 * The shared registration slot. Every client landing renders it exactly once.
 * Owns: anchor id "register", the form, validation, consents, closed state and price display.
 * The landing controls only its wrapper/heading through props.
 */
export async function Registration({
  title,
  description,
  className = "form-card",
  headingLevel = 2,
}: {
  /** Heading above the form. Defaults to landing.form.title; pass null to render no heading. */
  title?: string | null;
  description?: string;
  className?: string;
  headingLevel?: 2 | 3;
}) {
  const cfg = getConfig();
  const now = await serverNow();
  const L = cfg.landing;
  const H = headingLevel === 3 ? "h3" : "h2";
  const heading = title === undefined ? L.form.title : title;

  if (!isRegistrationOpen(cfg, now)) {
    return (
      <div className={className} id="register" data-testid="registration-closed">
        <H>{L.registrationClosed.title}</H>
        <p>{L.registrationClosed.text}</p>
      </div>
    );
  }
  const paid = cfg.registration.paid;
  return (
    <div className={className} id="register" data-testid="registration" data-mode={cfg.registration.preRegistration?.enabled ? "pre-registration" : undefined}>
      {heading && <H style={{ whiteSpace: "pre-line" }}>{heading}</H>}
      {description && <p>{description}</p>}
      {paid && (
        <div className="price">
          {paid.price.toLocaleString("he-IL")} {currencySymbol[paid.currency]}
        </div>
      )}
      <RegistrationForm
        submitLabel={L.form.submitLabel}
        consents={cfg.registration.consents}
        note={L.form.note}
        fields={L.form.fields}
        messages={L.form.messages}
        // Passed only when used, so sites without it render exactly as in v1.5.0.
        {...(paid && cfg.analytics.initiateCheckout && !cfg.registration.preRegistration?.enabled && (cfg.analytics.metaPixelId || cfg.analytics.ga4MeasurementId)
          ? { checkoutEvent: { value: paid.price, currency: paid.currency } }
          : {})}
      />
    </div>
  );
}

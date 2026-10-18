import { getConfig } from "@/server/config";
import { serverNow } from "@/server/clock";
import { isRegistrationOpen, publicDays } from "@/lib/schedule";
import { formatHebrewDate, formatHebrewDateTime } from "@/lib/time";
import { RegistrationForm } from "@/components/RegistrationForm";

export const dynamic = "force-dynamic";

const currencySymbol: Record<string, string> = { ILS: "₪", USD: "$", EUR: "€" };

export default async function LandingPage() {
  const cfg = getConfig();
  const now = await serverNow();
  const open = isRegistrationOpen(cfg, now);
  const L = cfg.landing;
  const days = publicDays(cfg);
  const first = cfg.days[0]!.opensAtDate;
  const paid = cfg.registration.paid;

  const formBlock = open ? (
    <div className="form-card" id="register">
      <h2>{L.form.title}</h2>
      {paid && (
        <div className="price">
          {paid.price.toLocaleString("he-IL")} {currencySymbol[paid.currency]}
        </div>
      )}
      <RegistrationForm submitLabel={L.form.submitLabel} consents={cfg.registration.consents} note={L.form.note} />
    </div>
  ) : (
    <div className="form-card" id="register" data-testid="registration-closed">
      <h2>{L.registrationClosed.title}</h2>
      <p>{L.registrationClosed.text}</p>
    </div>
  );

  return (
    <>
      <section className="hero">
        <div className="wrap hero-grid">
          <div>
            {L.hero.eyebrow && <span className="eyebrow">{L.hero.eyebrow}</span>}
            <h1>{L.hero.title}</h1>
            {L.hero.subtitle && <p className="lead">{L.hero.subtitle}</p>}
            <div className="hero-meta">
              <span>מתחילים: <strong><bdi>{formatHebrewDate(first)}</bdi></strong></span>
              <span><strong>{cfg.days.length}</strong> ימים</span>
              {open && <span>ההרשמה נסגרת: <strong><bdi>{formatHebrewDateTime(cfg.resolvedSchedule.registrationClosesAt)}</bdi></strong></span>}
            </div>
            {open && <a href="#register" className="btn btn-primary">{L.hero.ctaLabel}</a>}
            {cfg.branding.heroImage && (
              // eslint-disable-next-line @next/next/no-img-element
              <img className="hero-img" style={{ marginTop: 28 }} src={cfg.branding.heroImage.src} alt={cfg.branding.heroImage.alt} />
            )}
          </div>
          {formBlock}
        </div>
      </section>

      {L.about && (
        <section className="section">
          <div className="wrap narrow">
            <h2>{L.about.title}</h2>
            {L.about.paragraphs.map((p, i) => <p key={i}>{p}</p>)}
          </div>
        </section>
      )}

      {(L.whoFor || L.whatYouGet) && (
        <section className="section">
          <div className="wrap cards two">
            {L.whoFor && (
              <div className="card">
                <h2>{L.whoFor.title}</h2>
                <ul className="ticks">{L.whoFor.items.map((t, i) => <li key={i}>{t}</li>)}</ul>
              </div>
            )}
            {L.whatYouGet && (
              <div className="card">
                <h2>{L.whatYouGet.title}</h2>
                <ul className="ticks">{L.whatYouGet.items.map((t, i) => <li key={i}>{t}</li>)}</ul>
              </div>
            )}
          </div>
        </section>
      )}

      {L.schedule?.show !== false && L.schedule && (
        <section className="section">
          <div className="wrap narrow">
            <h2>{L.schedule.title}</h2>
            <ol className="schedule">
              {days.map((d) => (
                <li key={d.id}>
                  <span className="num" aria-hidden="true">{d.index + 1}</span>
                  <strong>{d.title}</strong>
                  <span className="when">{formatHebrewDateTime(new Date(d.opensAt))} · {d.shortDescription}</span>
                </li>
              ))}
            </ol>
          </div>
        </section>
      )}

      {L.host && (
        <section className="section">
          <div className="wrap narrow">
            <h2>{L.host.title}</h2>
            {L.host.image && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={L.host.image.src} alt={L.host.image.alt} style={{ width: 120, height: 120, borderRadius: "50%", objectFit: "cover", marginBottom: 16 }} />
            )}
            <h3>{L.host.name}</h3>
            {L.host.paragraphs.map((p, i) => <p key={i}>{p}</p>)}
          </div>
        </section>
      )}

      {L.faq && (
        <section className="section">
          <div className="wrap narrow">
            <h2>{L.faq.title}</h2>
            {L.faq.items.map((f, i) => (
              <details key={i}>
                <summary>{f.q}</summary>
                <p>{f.a}</p>
              </details>
            ))}
          </div>
        </section>
      )}

      {open && (
        <section className="section">
          <div className="wrap narrow" style={{ textAlign: "center" }}>
            <h2>{L.form.title}</h2>
            <a href="#register" className="btn btn-primary">{L.hero.ctaLabel}</a>
          </div>
        </section>
      )}
    </>
  );
}

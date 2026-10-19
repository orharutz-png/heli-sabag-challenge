/**
 * DEFAULT landing page (the standard Challenge Factory layout, driven by client.config.ts → landing).
 *
 * This file belongs to the CLIENT LAYER. A client repo may replace everything under client/landing/
 * with its own landing — its own structure, copy, layout and CSS — as long as it:
 *   - default-exports a component that receives LandingProps,
 *   - renders <Registration /> exactly once (all CTAs point to #register),
 *   - imports from the template only via "@/platform" (enforced by ESLint),
 *   - passes the landing contract tests (tests/e2e/client.contract.spec.ts).
 */
import { CtaLink, Registration, formatHebrewDate, formatHebrewDateTime, type LandingProps } from "@/platform";

export default function Landing({ copy: L, branding, registration, schedule, days }: LandingProps) {
  const open = registration.open;
  return (
    <>
      <section className="hero">
        <div className="wrap hero-grid">
          <div>
            {L.hero.eyebrow && <span className="eyebrow">{L.hero.eyebrow}</span>}
            <h1>{L.hero.title}</h1>
            {L.hero.subtitle && <p className="lead">{L.hero.subtitle}</p>}
            <div className="hero-meta">
              {schedule.startsAt && <span>מתחילים: <strong><bdi>{formatHebrewDate(new Date(schedule.startsAt))}</bdi></strong></span>}
              <span><strong>{days.length}</strong> ימים</span>
              {open && registration.closesAt && <span>ההרשמה נסגרת: <strong><bdi>{formatHebrewDateTime(new Date(registration.closesAt))}</bdi></strong></span>}
            </div>
            {open && <CtaLink>{L.hero.ctaLabel}</CtaLink>}
            {branding.heroImage && (
              // eslint-disable-next-line @next/next/no-img-element
              <img className="hero-img" style={{ marginTop: 28 }} src={branding.heroImage.src} alt={branding.heroImage.alt} />
            )}
          </div>
          <Registration />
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
                  <span className="when">{d.opensAt ? `${formatHebrewDateTime(new Date(d.opensAt))} · ` : ""}{d.shortDescription}</span>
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
            <CtaLink>{L.hero.ctaLabel}</CtaLink>
          </div>
        </section>
      )}
    </>
  );
}

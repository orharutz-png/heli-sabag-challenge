/**
 * דף הנחיתה של חלי סבג — "SOS להורים".
 * Mobile first, RTL, עברית. מבנה, קופי ועיצוב ייחודיים ללקוחה הזו.
 *
 * חוזה שכבת הלקוח: <Registration /> פעם אחת, h1 יחיד, כל CTA אל #register,
 * ייבוא מהתבנית רק דרך @/platform, תמונות רק מ-public/heli-sabag/.
 */
import { CtaLink, Registration, StickyCta, formatHebrewDate, formatHebrewDateTime } from "@/platform";
import type { LandingProps } from "@/platform";
import s from "./landing.module.css";
import { ParentLoop, Reveal, SituationPicker, Syllabus } from "./Interactive";
import { WaveDivider } from "./Icons";
import {
  TESTIMONIALS_PUBLICATION_CONSENT,
  finalCta,
  loopSection,
  shift,
  situationsSection,
  stickyLabel,
  syllabus,
  testimonials,
  testimonialsSection,
  vsl,
  whoForNot,
} from "./copy";

/** <picture> עם AVIF ואז WebP. alt חובה בכל תמונה. */
function Photo({
  name,
  alt,
  className,
  width,
  height,
  priority = false,
}: {
  name: string;
  alt: string;
  className?: string;
  width: number;
  height: number;
  priority?: boolean;
}) {
  return (
    <picture>
      <source srcSet={`/heli-sabag/${name}.avif`} type="image/avif" />
      <img
        src={`/heli-sabag/${name}.webp`}
        alt={alt}
        className={className}
        width={width}
        height={height}
        loading={priority ? "eager" : "lazy"}
        decoding="async"
        {...(priority ? { fetchPriority: "high" as const } : {})}
      />
    </picture>
  );
}

function SectionHead({ eyebrow, title, intro }: { eyebrow?: string; title: string; intro?: string }) {
  return (
    <header className={s.head}>
      {eyebrow && <span className={s.eyebrowSm}>{eyebrow}</span>}
      <h2>{title}</h2>
      {intro && <p className={s.headIntro}>{intro}</p>}
    </header>
  );
}

export default function HeliSabagLanding({ copy: L, registration, schedule, days }: LandingProps) {
  const open = registration.open;
  const first = schedule.datesConfirmed && schedule.startsAt ? new Date(schedule.startsAt) : null;
  const lastDay = days[days.length - 1];
  const last = schedule.datesConfirmed && lastDay?.opensAt ? new Date(lastDay.opensAt) : null;

  return (
    <>
      {/* ───────────────────────── Hero ───────────────────────── */}
      <section className={s.hero}>
        <div className={`wrap ${s.heroGrid}`}>
          <div className={s.heroText}>
            {L.hero.eyebrow && <span className={s.eyebrow}>{L.hero.eyebrow}</span>}
            <h1 className={s.h1}>{L.hero.title}</h1>
            {L.hero.subtitle && <p className={s.lead}>{L.hero.subtitle}</p>}

            <ul className={s.facts}>
              {first && last && (
                <li>
                  <span className={s.factK}>מתי</span>
                  <span className={s.factV}>
                    <bdi>{formatHebrewDate(first)}</bdi> – <bdi>{formatHebrewDate(last)}</bdi>
                  </span>
                </li>
              )}
              <li>
                <span className={s.factK}>כמה</span>
                <span className={s.factV}>{days.length} ימים · 5–10 דקות ביום</span>
              </li>
              <li>
                <span className={s.factK}>עלות</span>
                <span className={s.factV}>ללא תשלום</span>
              </li>
            </ul>

            {open && (
              <div className={s.heroCta}>
                <CtaLink className={`btn btn-primary ${s.pill}`}>{L.hero.ctaLabel}</CtaLink>
                {registration.closesAt && (
                  <p className={s.heroNote}>
                    ההרשמה נסגרת ב־<bdi>{formatHebrewDateTime(new Date(registration.closesAt))}</bdi>
                  </p>
                )}
              </div>
            )}
          </div>

          <div className={s.heroMedia}>
            <div className={s.heroFrame}>
              <Photo name="heli-hero" alt="חלי סבג, מאמנת הורים" className={s.heroImg} width={1100} height={1442} priority />
            </div>
            <figcaption className={s.heroCaption}>חלי סבג · מאמנת הורים ואמא לשלושה בנים</figcaption>
          </div>
        </div>
        <WaveDivider className={s.wave} />
      </section>

      {/* ───────────────────────── VSL ───────────────────────── */}
      <section className={s.sectionAlt}>
        <div className="wrap narrow">
          <SectionHead eyebrow={vsl.eyebrow} title={vsl.title} intro={vsl.text} />
          <Reveal>
            {/* אין עדיין סרטון. מוצג אזור וידאו מעוצב עם סימון מפורש — ובלי כפתור Play מטעה. */}
            <div className={s.vsl} role="group" aria-label={vsl.pendingTitle}>
              <Photo name="heli-portrait-3" alt="חלי סבג" className={s.vslImg} width={900} height={1098} />
              <div className={s.vslOverlay}>
                <span className={s.vslTag}>{vsl.pendingTitle}</span>
                <p>{vsl.pendingText}</p>
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      {/* ──────────────────── אזור הזדהות ──────────────────── */}
      <section className={s.section}>
        <div className="wrap narrow">
          <SectionHead eyebrow={situationsSection.eyebrow} title={situationsSection.title} intro={situationsSection.intro} />
          <Reveal>
            <SituationPicker />
          </Reveal>
        </div>
      </section>

      {/* ──────────────────── הלופ ההורי ──────────────────── */}
      <section className={s.sectionDeep}>
        <div className="wrap narrow">
          <SectionHead eyebrow={loopSection.eyebrow} title={loopSection.title} intro={loopSection.intro} />
          <Reveal>
            <ParentLoop />
          </Reveal>
          {open && (
            <div className={s.midCta}>
              <CtaLink className={`btn btn-primary ${s.pill}`}>{L.hero.ctaLabel}</CtaLink>
            </div>
          )}
        </div>
      </section>

      {/* ──────────────────── מה מקבלים ──────────────────── */}
      {L.whatYouGet && (
        <section className={s.section}>
          <div className="wrap">
            <SectionHead title={L.whatYouGet.title} />
            <Reveal>
              <ul className={s.getList}>
                {L.whatYouGet.items.map((t, i) => (
                  <li key={t} className={s.getItem} style={{ transitionDelay: `${i * 35}ms` }}>
                    <span className={s.getMark} aria-hidden="true" />
                    <span>{t}</span>
                  </li>
                ))}
              </ul>
            </Reveal>
          </div>
        </section>
      )}

      {/* ──────────────────── מה משתנה ──────────────────── */}
      <section className={s.sectionAlt}>
        <div className="wrap narrow">
          <SectionHead eyebrow={shift.eyebrow} title={shift.title} />
          <Reveal>
            <div className={s.shift}>
              <div className={s.shiftCol} data-tone="before">
                <h3>{shift.before.title}</h3>
                <ul>
                  {shift.before.items.map((t) => (
                    <li key={t}>{t}</li>
                  ))}
                </ul>
              </div>
              <div className={s.shiftArrow} aria-hidden="true" />
              <div className={s.shiftCol} data-tone="after">
                <h3>{shift.after.title}</h3>
                <ul>
                  {shift.after.items.map((t) => (
                    <li key={t}>{t}</li>
                  ))}
                </ul>
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      {/* ──────────────────── סילבוס ──────────────────── */}
      <section className={s.section}>
        <div className="wrap narrow">
          <SectionHead eyebrow={syllabus.eyebrow} title={syllabus.title} intro={syllabus.intro} />
          <Reveal>
            <Syllabus />
          </Reveal>
          {open && (
            <div className={s.midCta}>
              <CtaLink className={`btn btn-primary ${s.pill}`}>{L.hero.ctaLabel}</CtaLink>
            </div>
          )}
        </div>
      </section>

      {/* ──────────────────── המלצות ────────────────────
          מרונדר רק כשיש הסכמת פרסום בכתב מכל כותבת. ראו את שער הפרסום ב-copy.ts.
          כל עוד הדגל false, שום טקסט המלצה לא מגיע לדף — גם לא ב-Preview. */}
      <section className={s.sectionDeep}>
        <div className="wrap">
          <SectionHead eyebrow={testimonialsSection.eyebrow} title={testimonialsSection.title} />
          {TESTIMONIALS_PUBLICATION_CONSENT ? (
            <>
              <Reveal>
                <ul className={s.quotes}>
                  {testimonials.map((t, i) => (
                    <li key={t.id} className={s.quote} style={{ transitionDelay: `${i * 30}ms` }}>
                      <blockquote>
                        <p>{t.text}</p>
                      </blockquote>
                      <footer className={s.quoteFoot}>
                        <span className={s.quoteTheme}>{t.theme}</span>
                      </footer>
                    </li>
                  ))}
                </ul>
              </Reveal>
              <p className={s.quotesNote}>{testimonialsSection.note}</p>
            </>
          ) : (
            <div className={s.quotesPending} role="note">
              <strong>{testimonialsSection.pendingTitle}</strong>
              <p>{testimonialsSection.pendingText}</p>
            </div>
          )}
        </div>
      </section>

      {/* ──────────────────── אודות ──────────────────── */}
      {L.host && (
        <section className={s.section}>
          <div className={`wrap ${s.about}`}>
            <div className={s.aboutMedia}>
              <Photo name="heli-about" alt={L.host.image?.alt ?? "חלי סבג"} className={s.aboutImg} width={900} height={1111} />
            </div>
            <div className={s.aboutText}>
              <span className={s.eyebrowSm}>{L.host.title}</span>
              <h2>{L.host.name}</h2>
              {L.host.paragraphs.map((p, i) => (
                <p key={i}>{p}</p>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* ──────────────────── למי זה מתאים ──────────────────── */}
      {L.whoFor && (
        <section className={s.sectionAlt}>
          <div className={`wrap ${s.fit}`}>
            <div className={s.fitCard} data-tone="yes">
              <h2>{L.whoFor.title}</h2>
              <ul className="ticks">
                {L.whoFor.items.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
            </div>
            <div className={s.fitCard} data-tone="no">
              <h2>{whoForNot.title}</h2>
              <ul className={s.crosses}>
                {whoForNot.items.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
            </div>
          </div>
        </section>
      )}

      {/* ──────────────────── שאלות נפוצות ──────────────────── */}
      {L.faq && (
        <section className={s.section}>
          <div className="wrap narrow">
            <SectionHead title={L.faq.title} />
            <div className={s.faq}>
              {L.faq.items.map((f) => (
                <details key={f.q} className={s.faqItem}>
                  <summary>
                    <span>{f.q}</span>
                    <span className={s.faqChevron} aria-hidden="true" />
                  </summary>
                  <p>{f.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* ──────────────────── הרשמה ──────────────────── */}
      <section className={s.register}>
        <div className="wrap narrow">
          {open && (
            <header className={s.head}>
              <span className={s.eyebrowSm}>{finalCta.eyebrow}</span>
              <h2>{finalCta.title}</h2>
              <p className={s.headIntro}>{finalCta.text}</p>
            </header>
          )}
          <Registration title={null} className={`form-card ${s.formCard}`} />
          {open && <p className={s.underForm}>{finalCta.underButton}</p>}
        </div>
      </section>

      {open && <StickyCta label={stickyLabel} />}
    </>
  );
}

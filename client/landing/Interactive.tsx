"use client";

import { useEffect, useId, useRef, useState } from "react";
import s from "./landing.module.css";
import { DayIcon, SituationIcon } from "./Icons";
import { loopSection, situations, situationsSection, syllabus } from "./copy";

/* ── Scroll reveal ───────────────────────────────────────────────
   חשיפה עדינה בגלילה. מכבדת prefers-reduced-motion: שם התוכן פשוט מוצג.
   גם בלי JS וגם בלי IntersectionObserver התוכן גלוי — האנימציה היא תוספת בלבד. */

export function Reveal({ children, delay = 0 }: { children: React.ReactNode; delay?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  // null = עדיין לא הוכרע (וגם מה שהשרת מרנדר). ב-CSS המצב הזה גלוי לחלוטין,
  // כך שבלי JS, בלי IntersectionObserver או בצילום מסך התוכן תמיד נראה.
  const [shown, setShown] = useState<boolean | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduce || !("IntersectionObserver" in window)) return; // נשאר null — גלוי, בלי אנימציה

    // כבר בתוך המסך? מציגים מיד בלי להסתיר קודם, כדי שלא יהיה הבהוב.
    if (el.getBoundingClientRect().top < window.innerHeight) {
      const raf = requestAnimationFrame(() => setShown(true));
      return () => cancelAnimationFrame(raf);
    }

    const raf = requestAnimationFrame(() => setShown(false));
    const io = new IntersectionObserver(
      ([e]) => {
        if (e?.isIntersecting) {
          setShown(true);
          io.disconnect();
        }
      },
      { rootMargin: "0px 0px -8% 0px" },
    );
    io.observe(el);
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
    };
  }, []);

  return (
    <div
      ref={ref}
      className={s.reveal}
      {...(shown === null ? {} : { "data-shown": String(shown) })}
      style={{ transitionDelay: `${delay}ms` }}
    >
      {children}
    </div>
  );
}

/* ── אזור ההזדהות ────────────────────────────────────────────────
   המשתתפת בוחרת את הסיטואציה שמאתגרת אותה ומקבלת מסר קצר מתוך עקרונות האתגר.
   הבחירה חיה ב-state בלבד: לא נשלחת לשרת, לא נשמרת ולא נמדדת. */

export function SituationPicker() {
  const [active, setActive] = useState<string | null>(null);
  const panelId = useId();
  const current = situations.find((x) => x.id === active) ?? null;

  return (
    <div className={s.picker}>
      <p className={s.pickerLabel} id={`${panelId}-label`}>
        {situationsSection.pickLabel}
      </p>
      <div className={s.chips} role="group" aria-labelledby={`${panelId}-label`}>
        {situations.map((x) => {
          const on = active === x.id;
          return (
            <button
              key={x.id}
              type="button"
              className={s.chip}
              data-on={on}
              aria-pressed={on}
              aria-controls={panelId}
              onClick={() => setActive(on ? null : x.id)}
            >
              <SituationIcon name={x.icon} className={s.chipIcon} />
              <span>{x.label}</span>
            </button>
          );
        })}
      </div>

      <div className={s.pickerPanel} id={panelId} role="status" aria-live="polite" data-filled={!!current}>
        {current ? (
          <>
            <SituationIcon name={current.icon} className={s.pickerPanelIcon} />
            <div>
              <strong className={s.pickerPanelTitle}>{current.label}</strong>
              <p>{current.message}</p>
            </div>
          </>
        ) : (
          <p className={s.pickerPanelEmpty}>{situationsSection.defaultMessage}</p>
        )}
      </div>

      <p className={s.privacyNote}>{situationsSection.privacyNote}</p>
    </div>
  );
}

/* ── הלופ ההורי ──────────────────────────────────────────────────
   שתי המחשות באותו מקום: הלופ שחוזר, והדרך החוצה. מעבר ביניהן בלחיצה.
   בלי אנימציות כבדות — רק שינוי מצב וקו מקשר שנבנה ב-CSS. */

export function ParentLoop() {
  const [view, setView] = useState<"loop" | "path">("loop");
  const panelId = useId();
  const data = view === "loop" ? loopSection.loop : loopSection.path;

  return (
    <div className={s.loop}>
      <div className={s.toggle} role="tablist" aria-label="שתי דרכים להגיב">
        {(["loop", "path"] as const).map((k) => (
          <button
            key={k}
            type="button"
            role="tab"
            id={`${panelId}-tab-${k}`}
            aria-selected={view === k}
            aria-controls={panelId}
            className={s.toggleBtn}
            data-on={view === k}
            onClick={() => setView(k)}
          >
            {loopSection.toggle[k]}
          </button>
        ))}
      </div>

      <div
        className={s.loopPanel}
        id={panelId}
        role="tabpanel"
        aria-labelledby={`${panelId}-tab-${view}`}
        data-view={view}
      >
        <h3 className={s.loopTitle}>{data.title}</h3>
        <ol className={s.loopSteps}>
          {data.steps.map((st, i) => (
            <li key={st.title} className={s.loopStep} style={{ transitionDelay: `${i * 45}ms` }}>
              <span className={s.loopNum} aria-hidden="true">
                {i + 1}
              </span>
              <div>
                <strong>{st.title}</strong>
                <span>{st.text}</span>
              </div>
            </li>
          ))}
        </ol>
        <p className={s.loopCaption}>{data.caption}</p>
      </div>
    </div>
  );
}

/* ── הסילבוס ─────────────────────────────────────────────────────
   חמישה ימים כמסע ויזואלי. אפשר לפתוח כל יום ולראות מה עושים בו, בלי לחשוף
   את תוכן הפורטל עצמו. <details> נבחר כדי שזה יעבוד גם בלי JS ועם מקלדת. */

export function Syllabus() {
  return (
    <ol className={s.journey}>
      {syllabus.days.map((d) => (
        <li key={d.n} className={s.journeyItem}>
          <details className={s.journeyCard}>
            <summary className={s.journeySummary}>
              <span className={s.journeyBadge} aria-hidden="true">
                <DayIcon name={d.icon} className={s.journeyIcon} />
              </span>
              <span className={s.journeyHead}>
                <span className={s.journeyDay}>יום {d.n}</span>
                <strong className={s.journeyTitle}>{d.title}</strong>
                <span className={s.journeyTeaser}>{d.teaser}</span>
              </span>
              <span className={s.journeyChevron} aria-hidden="true" />
            </summary>
            <ul className={s.journeyPoints}>
              {d.points.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </details>
        </li>
      ))}
    </ol>
  );
}

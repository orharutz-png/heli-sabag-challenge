/**
 * אייקוני SVG מקוריים לדף הנחיתה — קו דק, צורות אורגניות, בלי איורים ילדותיים.
 * כולם משתמשים ב-currentColor כדי לרשת את צבעי המותג, ומסומנים aria-hidden
 * כי המשמעות מגיעה תמיד מהטקסט שלצידם.
 */

type P = { className?: string };

const base = {
  viewBox: "0 0 48 48",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.6,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
  focusable: "false" as const,
};

/* ── סיטואציות ───────────────────────────────────────────────── */

export function IconTeeth({ className }: P) {
  return (
    <svg {...base} className={className}>
      <path d="M17 30.5 29.5 18a3.5 3.5 0 0 1 5 4.9L22 35.5l-6.5 1.8z" />
      <path d="M27.5 20.5 32.8 25.8" />
      <path d="M12 16c1.6-1.8 3.6-1.8 5.2 0M12 11.5c2.4-2.5 5.4-2.5 7.8 0" opacity=".55" />
    </svg>
  );
}

export function IconShower({ className }: P) {
  return (
    <svg {...base} className={className}>
      <path d="M24 9v6" />
      <path d="M15 20a9 9 0 0 1 18 0z" />
      <path d="M17.5 27v3M24 27.5v4.5M30.5 27v3M20.5 33v3M27.5 33.5v3" opacity=".7" />
    </svg>
  );
}

export function IconHomework({ className }: P) {
  return (
    <svg {...base} className={className}>
      <path d="M10 13.5c4.5-2 9-2 13.5 0v22c-4.5-2-9-2-13.5 0z" />
      <path d="M37.5 13.5c-4.5-2-9-2-13.5 0v22c4.5-2 9-2 13.5 0z" />
      <path d="M24 13.5v22" opacity=".5" />
    </svg>
  );
}

export function IconBedtime({ className }: P) {
  return (
    <svg {...base} className={className}>
      <path d="M31 10.5A12.5 12.5 0 1 0 37.5 25 9.5 9.5 0 0 1 31 10.5z" />
      <path d="M12.5 13.5h3M14 12v3M33 33.5h2.5M34.3 32.3v2.5" opacity=".6" />
    </svg>
  );
}

export function IconLeaving({ className }: P) {
  return (
    <svg {...base} className={className}>
      <path d="M27 10.5H14.5A2.5 2.5 0 0 0 12 13v22a2.5 2.5 0 0 0 2.5 2.5H27" />
      <path d="M22.5 24h14" />
      <path d="M31.5 19 36.5 24l-5 5" />
    </svg>
  );
}

export function IconMorning({ className }: P) {
  return (
    <svg {...base} className={className}>
      <circle cx="24" cy="26" r="7" />
      <path d="M24 12v4M34.6 15.4l-2.8 2.8M39 26h-4M9 26h4M13.4 15.4l2.8 2.8" />
      <path d="M10 34h28" opacity=".5" />
    </svg>
  );
}

const situationIcons = {
  teeth: IconTeeth,
  shower: IconShower,
  homework: IconHomework,
  bedtime: IconBedtime,
  leaving: IconLeaving,
  morning: IconMorning,
};

export function SituationIcon({ name, className }: { name: string; className?: string }) {
  const C = situationIcons[name as keyof typeof situationIcons] ?? IconMorning;
  return <C className={className} />;
}

/* ── ימי האתגר ───────────────────────────────────────────────── */

/** יום 1 — תצפית: עין פתוחה בתוך מסגרת רכה. */
export function IconObserve({ className }: P) {
  return (
    <svg {...base} className={className}>
      <path d="M8 24s6.5-9.5 16-9.5S40 24 40 24s-6.5 9.5-16 9.5S8 24 8 24z" />
      <circle cx="24" cy="24" r="4" />
    </svg>
  );
}

/** יום 2 — מרחב בטוח: שתי צורות שנוגעות, אחת עוטפת את השנייה. */
export function IconConnection({ className }: P) {
  return (
    <svg {...base} className={className}>
      <path d="M31 12.5a11.5 11.5 0 1 1 0 23" />
      <circle cx="19" cy="24" r="7.5" />
      <path d="M26.5 24h1.5" opacity=".6" />
    </svg>
  );
}

/** יום 3 — ויסות: גל סוער שנרגע לקו ישר. */
export function IconRegulate({ className }: P) {
  return (
    <svg {...base} className={className}>
      <path d="M8 24c2-8 4 8 6 0s4 6 6 0 4 3 6 0" />
      <path d="M26 24c3 0 5-1.5 7-1.5s4 1.5 7 1.5" opacity=".8" />
      <path d="M9 34h30" opacity=".35" />
    </svg>
  );
}

/** יום 4 — קרחון: קצה מעל קו המים וגוש גדול מתחת. */
export function IconIceberg({ className }: P) {
  return (
    <svg {...base} className={className}>
      <path d="M24 10.5 31 21H17z" />
      <path d="M6 21h36" strokeDasharray="3 3" />
      <path d="M17 21 11 31l5 7h16l5-7-6-10z" opacity=".75" />
    </svg>
  );
}

/** יום 5 — ניצחון קטן: ניצן שעולה מקו. */
export function IconWin({ className }: P) {
  return (
    <svg {...base} className={className}>
      <path d="M24 37V20" />
      <path d="M24 24c0-5 3.5-8.5 8.5-9 .5 5-3 9-8.5 9z" />
      <path d="M24 28.5c0-4-3-6.5-7-7-.5 4 2.5 7 7 7z" opacity=".75" />
      <path d="M13 37h22" opacity=".45" />
    </svg>
  );
}

const dayIcons = {
  observe: IconObserve,
  connection: IconConnection,
  regulate: IconRegulate,
  iceberg: IconIceberg,
  win: IconWin,
};

export function DayIcon({ name, className }: { name: string; className?: string }) {
  const C = dayIcons[name as keyof typeof dayIcons] ?? IconObserve;
  return <C className={className} />;
}

/* ── קישוטים ──────────────────────────────────────────────────── */

/** קו אורגני רך שמפריד בין אזורים. */
export function WaveDivider({ className }: P) {
  return (
    <svg
      className={className}
      viewBox="0 0 1200 48"
      preserveAspectRatio="none"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M0 30c150-22 300-22 450 0s300 22 450 0 150-14 300-6v24H0z"
        fill="currentColor"
      />
    </svg>
  );
}

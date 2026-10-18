/**
 * Timezone engine. All schedule values in client config are written as local
 * wall-clock strings ("YYYY-MM-DDTHH:mm") in the challenge timezone
 * (Asia/Jerusalem). They are converted to exact UTC instants here.
 *
 * DST safety: a local time that does not exist (spring-forward gap) or that
 * occurs twice (fall-back overlap) is rejected, so the schedule is never
 * ambiguous.
 */

export const CHALLENGE_TIMEZONE = "Asia/Jerusalem";

const LOCAL_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

export class ScheduleTimeError extends Error {
  constructor(
    message: string,
    public readonly code: "format" | "nonexistent" | "ambiguous" | "invalid",
  ) {
    super(message);
    this.name = "ScheduleTimeError";
  }
}

type Parts = { year: number; month: number; day: number; hour: number; minute: number };

function partsInZone(instantMs: number, timeZone: string): Parts {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
  const out: Record<string, number> = {};
  for (const p of fmt.formatToParts(new Date(instantMs))) {
    if (p.type !== "literal") out[p.type] = Number(p.value);
  }
  return {
    year: out.year!,
    month: out.month!,
    day: out.day!,
    hour: out.hour === 24 ? 0 : out.hour!,
    minute: out.minute!,
  };
}

function sameParts(a: Parts, b: Parts) {
  return a.year === b.year && a.month === b.month && a.day === b.day && a.hour === b.hour && a.minute === b.minute;
}

/** Convert a local wall-clock string in `timeZone` to a UTC Date. Throws on gaps/overlaps. */
export function zonedLocalToUtc(local: string, timeZone: string = CHALLENGE_TIMEZONE): Date {
  const m = LOCAL_RE.exec(local);
  if (!m) throw new ScheduleTimeError(`Invalid local time "${local}". Expected YYYY-MM-DDTHH:mm`, "format");
  const [year, month, day, hour, minute] = m.slice(1).map(Number) as [number, number, number, number, number];
  const target: Parts = { year, month, day, hour, minute };
  const naive = Date.UTC(year, month - 1, day, hour, minute);
  const check = new Date(naive);
  if (check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day || hour > 23 || minute > 59) {
    throw new ScheduleTimeError(`Invalid calendar date "${local}"`, "invalid");
  }
  // Try every plausible UTC offset (-14h..+14h in 15-minute steps) and keep the matches.
  const matches = new Set<number>();
  for (let offsetMin = -14 * 60; offsetMin <= 14 * 60; offsetMin += 15) {
    const candidate = naive - offsetMin * 60_000;
    if (sameParts(partsInZone(candidate, timeZone), target)) matches.add(candidate);
  }
  if (matches.size === 0) {
    throw new ScheduleTimeError(`Local time "${local}" does not exist in ${timeZone} (DST gap)`, "nonexistent");
  }
  if (matches.size > 1) {
    throw new ScheduleTimeError(`Local time "${local}" is ambiguous in ${timeZone} (DST overlap)`, "ambiguous");
  }
  return new Date([...matches][0]!);
}

/** Hebrew display of an instant in the challenge timezone. */
export function formatHebrewDateTime(date: Date, timeZone: string = CHALLENGE_TIMEZONE): string {
  return new Intl.DateTimeFormat("he-IL", {
    timeZone,
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(date);
}

export function formatHebrewDate(date: Date, timeZone: string = CHALLENGE_TIMEZONE): string {
  return new Intl.DateTimeFormat("he-IL", { timeZone, day: "numeric", month: "long", year: "numeric" }).format(date);
}

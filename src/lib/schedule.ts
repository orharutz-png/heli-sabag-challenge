import { isPreRegistration, type ResolvedConfig, type ResolvedDay } from "@/config/resolve";

/** Unlock rule: a day is open at exactly opensAt and after (>=). */
export const isDayOpen = (day: ResolvedDay, now: Date) => now.getTime() >= day.opensAtDate.getTime();

/** Registration is open strictly before registrationClosesAt. v1.4: pre-registration has no deadline. */
export const isRegistrationOpen = (cfg: ResolvedConfig, now: Date) =>
  isPreRegistration(cfg) || now.getTime() < cfg.resolvedSchedule.registrationClosesAt.getTime();

/** Portal is closed at exactly portalClosesAt and after. null = never closes. */
export const isPortalClosed = (cfg: ResolvedConfig, now: Date) =>
  cfg.resolvedSchedule.portalClosesAt !== null && now.getTime() >= cfg.resolvedSchedule.portalClosesAt.getTime();

/** Public info — safe to send for every day, locked or not. */
export type PublicDay = {
  id: string;
  index: number;
  title: string;
  shortDescription: string;
  /** ISO UTC, or null when schedule.datesConfirmed is false (placeholder dates are never published). */
  opensAt: string | null;
};

/** Unlocked payload — built ONLY for days that are already open. */
export type OpenDayContent = {
  intro: string[];
  videos: { title?: string; provider: "youtube" | "vimeo"; embedUrl: string }[];
  tasks: string[];
  files: { id: string; label: string; href: string; external: boolean }[];
  buttons: { label: string; href: string }[];
  /** v1.1 ordered layout incl. exercises (private: only for open days). */
  blocks?: DayBlock[];
};

export type DayBlock = NonNullable<ResolvedDay["content"]["blocks"]>[number];
export type Exercise = Extract<DayBlock, { kind: "exercise" }>["exercise"];

export type PortalDay = PublicDay & ({ status: "locked" } | { status: "open"; content: OpenDayContent });

export function publicDays(cfg: ResolvedConfig): PublicDay[] {
  return cfg.days.map((d) => ({
    id: d.id,
    index: d.index,
    title: d.title,
    shortDescription: d.shortDescription,
    opensAt: cfg.schedule.datesConfirmed ? d.opensAtDate.toISOString() : null,
  }));
}

function openContent(day: ResolvedDay): OpenDayContent {
  return {
    intro: day.content.intro,
    videos: day.videoEmbeds.map((v) => ({ title: v.title, provider: v.provider, embedUrl: v.embedUrl })),
    tasks: day.content.tasks,
    files: day.content.files.map((f) =>
      f.source.type === "private"
        ? { id: f.id, label: f.label, href: `/api/portal/files/${day.id}/${f.id}`, external: false }
        : { id: f.id, label: f.label, href: f.source.url, external: true },
    ),
    buttons: day.content.buttons,
    ...(day.content.blocks ? { blocks: day.content.blocks } : {}),
  };
}

/**
 * The security boundary: locked days are mapped from public fields only,
 * so their private content never enters the response, HTML or JS payload.
 */
export function portalDays(cfg: ResolvedConfig, now: Date): PortalDay[] {
  const pub = publicDays(cfg);
  return cfg.days.map((d, i) =>
    isDayOpen(d, now) ? { ...pub[i]!, status: "open", content: openContent(d) } : { ...pub[i]!, status: "locked" },
  );
}

/**
 * v1.2 accordion default: the most recently unlocked day. When several days unlocked at the same moment
 * (e.g. a self-paced challenge where all days open together), the FIRST of them — so a newcomer starts at day 1.
 */
export function latestOpenDayId(cfg: ResolvedConfig, now: Date): string | null {
  const open = cfg.days.filter((d) => isDayOpen(d, now));
  if (!open.length) return null;
  const newest = Math.max(...open.map((d) => d.opensAtDate.getTime()));
  return open.find((d) => d.opensAtDate.getTime() === newest)!.id;
}

/** Next unlock instant after `now`, for scheduling a server re-check in the browser. */
export function nextUnlockAt(cfg: ResolvedConfig, now: Date): Date | null {
  const next = cfg.days.find((d) => !isDayOpen(d, now));
  return next ? next.opensAtDate : null;
}

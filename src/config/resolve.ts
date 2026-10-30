import { clientConfigSchema, type ClientConfig, type ClientConfigInput } from "./schema";
import { zonedLocalToUtc, ScheduleTimeError } from "@/lib/time";
import { parseVideoUrl, UnsupportedVideoError, type VideoEmbed } from "@/lib/video";

export type ResolvedDay = ClientConfig["days"][number] & {
  index: number;
  opensAtDate: Date;
  videoEmbeds: (VideoEmbed & { title?: string })[];
};

export type ResolvedConfig = Omit<ClientConfig, "days"> & {
  days: ResolvedDay[];
  resolvedSchedule: {
    registrationClosesAt: Date;
    portalClosesAt: Date | null;
  };
};

export class ConfigError extends Error {
  constructor(public readonly issues: string[]) {
    super(`Client config is invalid:\n- ${issues.join("\n- ")}`);
    this.name = "ConfigError";
  }
}

function toUtc(local: string, path: string, issues: string[]): Date | null {
  try {
    return zonedLocalToUtc(local);
  } catch (e) {
    issues.push(`${path}: ${e instanceof ScheduleTimeError ? e.message : String(e)}`);
    return null;
  }
}

/** v1.4: true while the form collects pre-registrations only (no payment, no access). */
export const isPreRegistration = (cfg: Pick<ResolvedConfig, "registration">) => cfg.registration.preRegistration?.enabled === true;

/** Parse + validate + resolve times and video embeds. Throws ConfigError listing every problem. */
export function resolveConfig(input: ClientConfigInput): ResolvedConfig {
  const parsed = clientConfigSchema.safeParse(input);
  if (!parsed.success) {
    throw new ConfigError(parsed.error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`));
  }
  const cfg = parsed.data;
  const issues: string[] = [];

  const registrationClosesAt = toUtc(cfg.schedule.registrationClosesAt, "schedule.registrationClosesAt", issues);
  const portalClosesAt =
    cfg.schedule.portalClosesAt === null ? null : toUtc(cfg.schedule.portalClosesAt, "schedule.portalClosesAt", issues);

  const days: ResolvedDay[] = [];
  cfg.days.forEach((d, index) => {
    const opensAtDate = toUtc(d.opensAt, `days[${index}].opensAt`, issues);
    const videoEmbeds: ResolvedDay["videoEmbeds"] = [];
    d.content.videos.forEach((v, j) => {
      try {
        videoEmbeds.push({ ...parseVideoUrl(v.url), title: v.title });
      } catch (e) {
        issues.push(`days[${index}].content.videos[${j}]: ${e instanceof UnsupportedVideoError ? e.message : String(e)}`);
      }
    });
    if (opensAtDate) days.push({ ...d, index, opensAtDate, videoEmbeds });
  });

  for (let i = 1; i < days.length; i++) {
    if (days[i]!.opensAtDate.getTime() < days[i - 1]!.opensAtDate.getTime()) {
      issues.push(`days[${i}].opensAt is earlier than days[${i - 1}].opensAt — days must be in chronological order`);
    }
  }
  if (portalClosesAt && days.length) {
    const last = days[days.length - 1]!;
    if (portalClosesAt.getTime() <= last.opensAtDate.getTime()) {
      issues.push("schedule.portalClosesAt must be after the last day opens");
    }
  }
  if (portalClosesAt && registrationClosesAt && portalClosesAt.getTime() <= registrationClosesAt.getTime()) {
    issues.push("schedule.portalClosesAt must be after schedule.registrationClosesAt");
  }

  if (issues.length) throw new ConfigError(issues);

  return {
    ...cfg,
    // v1.4: pre-registration closes the portal exactly like portalEnabled: false.
    portalEnabled: cfg.portalEnabled && !cfg.registration.preRegistration?.enabled,
    days,
    resolvedSchedule: { registrationClosesAt: registrationClosesAt!, portalClosesAt },
  };
}

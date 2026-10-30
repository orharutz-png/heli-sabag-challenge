import "server-only";
import { getConfig } from "@/server/config";
import { serverNow } from "@/server/clock";
import { isRegistrationOpen, publicDays } from "@/lib/schedule";
import { isPreRegistration } from "@/config/resolve";
import type { LandingProps } from "./types";

/**
 * Builds the ONLY data a client landing page receives.
 * Public fields only: locked day content, secrets and env never enter LandingProps.
 */
export async function getLandingProps(): Promise<LandingProps> {
  const cfg = getConfig();
  const now = await serverNow();
  const confirmed = cfg.schedule.datesConfirmed;
  const paid = cfg.registration.paid;
  return {
    business: { name: cfg.business.name, field: cfg.business.field },
    challenge: { name: cfg.challenge.name, cohortLabel: cfg.challenge.cohortLabel },
    branding: { logo: cfg.branding.logo, heroImage: cfg.branding.heroImage },
    copy: cfg.landing,
    registration: {
      open: isRegistrationOpen(cfg, now),
      mode: cfg.registration.mode,
      preRegistration: isPreRegistration(cfg),
      closesAt: confirmed ? cfg.resolvedSchedule.registrationClosesAt.toISOString() : null,
      price: paid ? { amount: paid.price, currency: paid.currency } : null,
    },
    schedule: {
      datesConfirmed: confirmed,
      startsAt: confirmed ? cfg.days[0]!.opensAtDate.toISOString() : null,
    },
    days: publicDays(cfg),
    whatsappReady: !!cfg.whatsapp.groupUrl,
  };
}

import type { ClientConfig } from "@/config/schema";
import type { PublicDay } from "@/lib/schedule";

/**
 * Props every client landing (client/landing/index.tsx) receives.
 * Public data only. Dates are ISO strings, or null while schedule.datesConfirmed is false.
 */
export type LandingProps = {
  business: { name: string; field: string };
  challenge: { name: string; cohortLabel: string };
  branding: Pick<ClientConfig["branding"], "logo" | "heroImage">;
  /** The landing copy block from client.config.ts (a custom landing may keep its own copy instead). */
  copy: ClientConfig["landing"];
  registration: {
    open: boolean;
    mode: "free" | "paid";
    /** v1.4: true while the form collects pre-registrations only (no payment, no access yet). */
    preRegistration: boolean;
    closesAt: string | null;
    price: { amount: number; currency: "ILS" | "USD" | "EUR" } | null;
  };
  schedule: { datesConfirmed: boolean; startsAt: string | null };
  days: PublicDay[];
  whatsappReady: boolean;
};

export type { PublicDay };

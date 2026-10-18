import "server-only";
import type { ResolvedConfig } from "@/config/resolve";
import { isPortalClosed } from "@/lib/schedule";
import { hasPortalSession } from "./session";

export type PortalAccess = "closed" | "login" | "granted";

export function portalAccess(cfg: ResolvedConfig, sessionToken: string | undefined, now: Date): PortalAccess {
  if (isPortalClosed(cfg, now)) return "closed";
  return hasPortalSession(sessionToken, cfg.challenge.cohortId, now.getTime()) ? "granted" : "login";
}

import "server-only";
import type { ResolvedConfig } from "@/config/resolve";
import { isPortalClosed } from "@/lib/schedule";
import { hasPortalSession } from "./session";
import { jsonError } from "./http";

/** v1.3: the 404 every portal API returns when the client has no portal (portalEnabled: false). */
export function portalDisabledResponse(): Response {
  return jsonError(404, "not_found", "לא נמצא");
}

export type PortalAccess = "closed" | "login" | "granted";

export function portalAccess(cfg: ResolvedConfig, sessionToken: string | undefined, now: Date): PortalAccess {
  if (isPortalClosed(cfg, now)) return "closed";
  return hasPortalSession(sessionToken, cfg.challenge.cohortId, now.getTime()) ? "granted" : "login";
}

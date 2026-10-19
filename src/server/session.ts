import "server-only";
import { fingerprint, signToken, verifyToken } from "./signing";
import { portalPassword, sessionSecret } from "./env";

export const PORTAL_COOKIE = "cf_portal";
export const REG_COOKIE = "cf_reg";

const PORTAL_TTL_MS = 1000 * 60 * 60 * 24 * 60; // 60 days, still bounded by portal closure
const REG_TTL_MS = 1000 * 60 * 60 * 24 * 30;

/**
 * Portal session = signed cookie bound to the cohort AND a fingerprint of the current password.
 * Changing PORTAL_PASSWORD or cohortId invalidates every existing session automatically.
 */
type PortalPayload = { k: "portal"; c: string; p: string; exp: number };

export function createPortalSession(cohortId: string, nowMs: number) {
  const payload: PortalPayload = { k: "portal", c: cohortId, p: fingerprint(portalPassword(), sessionSecret()), exp: nowMs + PORTAL_TTL_MS };
  return { value: signToken(payload, sessionSecret()), maxAge: PORTAL_TTL_MS / 1000 };
}

export function hasPortalSession(token: string | undefined, cohortId: string, nowMs: number): boolean {
  const p = verifyToken<PortalPayload>(token, sessionSecret(), nowMs);
  return !!p && p.k === "portal" && p.c === cohortId && p.p === fingerprint(portalPassword(), sessionSecret());
}

/** Registration receipt: proves THIS browser completed a registration with this id. */
/** x = 1 when the email was already registered in this cohort before this submission (v1.1). */
export type RegistrationReceipt = { k: "reg"; rid: string; c: string; m: "free" | "paid" | "manual"; exp: number; x?: 1 };

export function createRegistrationReceipt(rid: string, cohortId: string, mode: RegistrationReceipt["m"], nowMs: number, existing = false) {
  const payload: RegistrationReceipt = { k: "reg", rid, c: cohortId, m: mode, exp: nowMs + REG_TTL_MS, ...(existing ? { x: 1 as const } : {}) };
  return { value: signToken(payload, sessionSecret()), maxAge: REG_TTL_MS / 1000 };
}

export function readRegistrationReceipt(token: string | undefined, cohortId: string, nowMs: number): RegistrationReceipt | null {
  const p = verifyToken<RegistrationReceipt>(token, sessionSecret(), nowMs);
  return p && p.k === "reg" && p.c === cohortId ? p : null;
}

export function cookieOptions(req: Request, maxAge: number) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: new URL(req.url).protocol === "https:",
    path: "/",
    maxAge,
  };
}

import { NextResponse } from "next/server";
import { getConfig } from "@/server/config";
import { nowFromRequest } from "@/server/clock";
import { isPortalClosed } from "@/lib/schedule";
import { portalPassword, SetupBlockedError } from "@/server/env";
import { safeEqualStrings } from "@/server/signing";
import { createPortalSession, cookieOptions, PORTAL_COOKIE } from "@/server/session";
import { clientIp, isSameOrigin, jsonError, logEvent } from "@/server/http";
import { portalDisabledResponse } from "@/server/portal";
import { isRateLimited, rateLimit } from "@/server/rate-limit";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!getConfig().portalEnabled) return portalDisabledResponse();
  if (!isSameOrigin(req)) return jsonError(403, "bad_origin", "הבקשה נדחתה");
  // Only FAILED attempts count, so many participants behind one network can still log in.
  const ip = clientIp(req);
  const short = isRateLimited(`login:${ip}`, 5);
  const long = isRateLimited(`login-h:${ip}`, 30);
  if (short.limited || long.limited) {
    return jsonError(429, "rate_limited", "יותר מדי ניסיונות. נסו שוב מאוחר יותר.", { retryAfterSec: Math.max(short.retryAfterSec, long.retryAfterSec) });
  }
  const cfg = getConfig();
  const now = nowFromRequest(req);
  if (isPortalClosed(cfg, now)) return jsonError(403, "portal_closed", cfg.portal.closed.title);

  let password = "";
  try {
    const body = (await req.json()) as { password?: unknown };
    password = typeof body.password === "string" ? body.password : "";
  } catch {
    return jsonError(400, "invalid_json", "הבקשה אינה תקינה");
  }
  try {
    if (!password || !safeEqualStrings(password, portalPassword())) {
      rateLimit(`login:${ip}`, 5, 60_000);
      rateLimit(`login-h:${ip}`, 30, 60 * 60_000);
      logEvent("portal_login_failed");
      return jsonError(401, "wrong_password", "הסיסמה שגויה");
    }
    const s = createPortalSession(cfg.challenge.cohortId, now.getTime());
    const res = NextResponse.json({ ok: true }, { headers: { "cache-control": "no-store" } });
    res.cookies.set(PORTAL_COOKIE, s.value, cookieOptions(req, s.maxAge));
    return res;
  } catch (e) {
    if (e instanceof SetupBlockedError) return jsonError(503, "setup_blocked", "הפורטל עדיין לא הוגדר");
    throw e;
  }
}

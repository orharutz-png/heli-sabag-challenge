import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getConfig } from "@/server/config";
import { nowFromRequest } from "@/server/clock";
import { portalAccess, portalDisabledResponse } from "@/server/portal";
import { PORTAL_COOKIE } from "@/server/session";
import { portalDays } from "@/lib/schedule";
import { jsonError } from "@/server/http";

export const dynamic = "force-dynamic";

/** Day list for a logged-in participant. Locked days contain public fields only. */
export async function GET(req: Request) {
  const cfg = getConfig();
  if (!cfg.portalEnabled) return portalDisabledResponse();
  const now = nowFromRequest(req);
  const access = portalAccess(cfg, (await cookies()).get(PORTAL_COOKIE)?.value, now);
  if (access === "closed") return jsonError(403, "portal_closed", cfg.portal.closed.title);
  if (access !== "granted") return jsonError(401, "login_required", "נדרשת כניסה");
  return NextResponse.json({ ok: true, serverNow: now.toISOString(), days: portalDays(cfg, now) }, { headers: { "cache-control": "no-store" } });
}

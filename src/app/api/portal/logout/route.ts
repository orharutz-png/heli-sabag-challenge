import { NextResponse } from "next/server";
import { isSameOrigin, jsonError } from "@/server/http";
import { PORTAL_COOKIE } from "@/server/session";
import { getConfig } from "@/server/config";
import { portalDisabledResponse } from "@/server/portal";

export async function POST(req: Request) {
  if (!getConfig().portalEnabled) return portalDisabledResponse();
  if (!isSameOrigin(req)) return jsonError(403, "bad_origin", "הבקשה נדחתה");
  const res = NextResponse.json({ ok: true });
  res.cookies.set(PORTAL_COOKIE, "", { path: "/", maxAge: 0 });
  return res;
}

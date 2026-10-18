import { NextResponse } from "next/server";
import { isSameOrigin, jsonError } from "@/server/http";
import { PORTAL_COOKIE } from "@/server/session";

export async function POST(req: Request) {
  if (!isSameOrigin(req)) return jsonError(403, "bad_origin", "הבקשה נדחתה");
  const res = NextResponse.json({ ok: true });
  res.cookies.set(PORTAL_COOKIE, "", { path: "/", maxAge: 0 });
  return res;
}

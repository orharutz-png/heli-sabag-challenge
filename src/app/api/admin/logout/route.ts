import { NextResponse } from "next/server";
import { isSameOrigin } from "@/server/http";
import { ADMIN_COOKIE, adminCookieOptions } from "@/server/purchases/auth";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!isSameOrigin(req)) return NextResponse.json({ ok: false }, { status: 403 });
  const res = NextResponse.redirect(new URL("/admin", req.url), 303);
  res.cookies.set(ADMIN_COOKIE, "", adminCookieOptions(req, 0));
  return res;
}

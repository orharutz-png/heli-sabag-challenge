import { NextResponse } from "next/server";
import { getConfig } from "@/server/config";
import { clientIp, isSameOrigin, logEvent } from "@/server/http";
import { rateLimit } from "@/server/rate-limit";
import { nowFromRequest } from "@/server/clock";
import { adminAvailable } from "@/server/purchases/guard";
import { ADMIN_COOKIE, adminCookieOptions, createAdminSession, verifyAdminLogin } from "@/server/purchases/auth";

export const dynamic = "force-dynamic";

const back = (req: Request, q = "") => NextResponse.redirect(new URL(`/admin${q}`, req.url), 303);

export async function POST(req: Request) {
  const cfg = getConfig();
  if (!adminAvailable(cfg)) return NextResponse.json({ ok: false, error: "not_found" }, { status: 404 });
  if (!isSameOrigin(req)) return NextResponse.json({ ok: false, error: "bad_origin" }, { status: 403 });
  const ip = clientIp(req);
  if (!rateLimit(`admin-login:${ip}`, 10, 15 * 60_000).ok) return back(req, "?err=rate");
  const form = await req.formData().catch(() => null);
  const name = String(form?.get("name") ?? "").slice(0, 64);
  const password = String(form?.get("password") ?? "").slice(0, 256);
  if (!rateLimit(`admin-login-name:${name.toLowerCase()}`, 10, 15 * 60_000).ok) return back(req, "?err=rate");
  const acc = verifyAdminLogin(name, password);
  if (!acc) {
    logEvent("admin_login_failed", {});
    return back(req, "?err=login");
  }
  const now = nowFromRequest(req);
  const s = createAdminSession(acc.name, now.getTime());
  logEvent("admin_login", { role: acc.role });
  const res = back(req);
  res.cookies.set(ADMIN_COOKIE, s.value, adminCookieOptions(req, s.maxAge));
  return res;
}

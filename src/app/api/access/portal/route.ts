import { NextResponse } from "next/server";
import { getConfig } from "@/server/config";
import { getSheet } from "@/server/sheets";
import { clientIp, isSameOrigin } from "@/server/http";
import { rateLimit } from "@/server/rate-limit";
import { nowFromRequest } from "@/server/clock";
import { cookieOptions, createPortalSession, PORTAL_COOKIE } from "@/server/session";
import { buyerForAccessToken } from "@/server/purchases/access";

export const dynamic = "force-dynamic";

/** v1.6: "enter the portal" from a buyer's personal access page — re-checks the approval, then opens a portal session. */
export async function POST(req: Request) {
  const cfg = getConfig();
  if (!cfg.portalEnabled || !isSameOrigin(req)) return NextResponse.json({ ok: false, error: "not_found" }, { status: 404 });
  if (!rateLimit(`access:${clientIp(req)}`, 30, 10 * 60_000).ok) return NextResponse.json({ ok: false, error: "rate_limited" }, { status: 429 });
  const form = await req.formData().catch(() => null);
  const token = String(form?.get("token") ?? "").slice(0, 120);
  const buyer = await buyerForAccessToken(cfg, getSheet(), token).catch(() => null);
  if (!buyer) return NextResponse.redirect(new URL(`/access/${encodeURIComponent(token)}`, req.url), 303);
  const s = createPortalSession(cfg.challenge.cohortId, nowFromRequest(req).getTime());
  const res = NextResponse.redirect(new URL("/portal", req.url), 303);
  res.cookies.set(PORTAL_COOKIE, s.value, cookieOptions(req, s.maxAge));
  return res;
}

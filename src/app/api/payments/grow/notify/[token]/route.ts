import { NextResponse } from "next/server";
import { getConfig } from "@/server/config";
import { env } from "@/server/env";
import { getSheet } from "@/server/sheets";
import { logEvent } from "@/server/http";
import { rateLimit } from "@/server/rate-limit";
import { nowFromRequest } from "@/server/clock";
import { growNotifyEnabled, growSourceIp, growTokenMatches, handleGrowNotification, MAX_BODY } from "@/server/payments/grow-notify";
import { autoApproveGrow } from "@/server/purchases/store";
import { growApiConfig, lookupPaymentLink } from "@/server/payments/grow-api";

export const dynamic = "force-dynamic";

const notFound = () => NextResponse.json({ ok: false, error: "not_found" }, { status: 404, headers: { "cache-control": "no-store" } });

/**
 * v1.5 — Grow fixed-link server notification ("קישור לעדכון מערכות מידע (שרת)").
 * Not proof of payment: records and links the payment for the business to confirm. Never marks paid, never grants access.
 * 404 unless: paid + provider "manual" + growNotify.enabled + purchase open (not pre-registration) + correct token.
 * Nothing here logs the path, the token, the body or any payer detail.
 */
export async function POST(req: Request, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  const cfg = getConfig();
  if (!growNotifyEnabled(cfg) || !growTokenMatches(env().GROW_NOTIFY_TOKEN, token)) return notFound();
  const sourceIp = growSourceIp(req.headers);
  if (!rateLimit(`grow-notify:${sourceIp}`, 120, 10 * 60_000).ok) {
    logEvent("grow_notify_rate_limited", {});
    return NextResponse.json({ ok: false, error: "rate_limited" }, { status: 429 });
  }
  if (Number(req.headers.get("content-length") ?? "0") > MAX_BODY) return NextResponse.json({ ok: false, error: "too_large" }, { status: 413 });
  const raw = await req.text();
  if (raw.length > MAX_BODY) return NextResponse.json({ ok: false, error: "too_large" }, { status: 413 });
  const api = growApiConfig();
  const r = await handleGrowNotification(
    cfg,
    getSheet(),
    { raw, contentType: req.headers.get("content-type") ?? "", sourceIp, apiCheck: api ? (n) => lookupPaymentLink(api, n) : undefined },
    nowFromRequest(req),
  );
  if (r.autoApprove) await autoApproveGrow(cfg, getSheet(), r.autoApprove, nowFromRequest(req));
  return NextResponse.json(r.body, { status: r.status, headers: { "cache-control": "no-store" } });
}

/** Every other method: same 404 as a wrong token, so the URL reveals nothing. */
export const GET = notFound;
export const PUT = notFound;
export const PATCH = notFound;
export const DELETE = notFound;

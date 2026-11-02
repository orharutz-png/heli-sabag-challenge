import { NextResponse } from "next/server";
import { getConfig } from "@/server/config";
import { env } from "@/server/env";
import { getSheet } from "@/server/sheets";
import { clientIp } from "@/server/http";
import { nowFromRequest } from "@/server/clock";
import { growNotifyEnabled, growTokenMatches, handleGrowNotification } from "@/server/payments/grow-notify";

export const dynamic = "force-dynamic";

const notFound = () => NextResponse.json({ ok: false, error: "not_found" }, { status: 404, headers: { "cache-control": "no-store" } });

/**
 * v1.5 — Grow fixed-link server notification ("קישור לעדכון מערכות מידע (שרת)").
 * Unsigned by Grow → records and links the payment for the business to confirm. Never marks paid, never grants access.
 * 404 unless: paid + provider "manual" + growNotify.enabled + purchase open (not pre-registration) + correct token.
 */
export async function POST(req: Request, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  const cfg = getConfig();
  if (!growNotifyEnabled(cfg) || !growTokenMatches(env().GROW_NOTIFY_TOKEN, token)) return notFound();
  const len = Number(req.headers.get("content-length") ?? "0");
  if (len > 64 * 1024) return NextResponse.json({ ok: false, error: "too_large" }, { status: 413 });
  const raw = await req.text();
  const r = await handleGrowNotification(
    cfg,
    getSheet(),
    { raw, contentType: req.headers.get("content-type") ?? "", sourceIp: clientIp(req) },
    nowFromRequest(req),
  );
  return NextResponse.json(r.body, { status: r.status, headers: { "cache-control": "no-store" } });
}

/** Every other method: same 404 as a wrong token, so the URL reveals nothing. */
export const GET = notFound;
export const PUT = notFound;
export const PATCH = notFound;
export const DELETE = notFound;

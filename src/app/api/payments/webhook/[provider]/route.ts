import { NextResponse } from "next/server";
import { getConfig } from "@/server/config";
import { getSheet } from "@/server/sheets";
import { getWebhookAdapter } from "@/server/payments";
import { handleWebhook } from "@/server/payments/webhook";
import { nowFromRequest } from "@/server/clock";

export const dynamic = "force-dynamic";

/** Server-to-server payment confirmation. The ONLY path that can mark a registration as paid. */
export async function POST(req: Request, ctx: { params: Promise<{ provider: string }> }) {
  const { provider } = await ctx.params;
  const cfg = getConfig();
  const adapter = getWebhookAdapter(cfg, provider);
  if (!adapter) return NextResponse.json({ ok: false, code: "unsupported_provider" }, { status: 404 });
  const raw = await req.text();
  const r = await handleWebhook(cfg, getSheet(), adapter, raw, req.headers, nowFromRequest(req));
  return NextResponse.json(r.body, { status: r.status });
}

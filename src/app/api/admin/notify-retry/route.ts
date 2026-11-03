import { NextResponse } from "next/server";
import { getConfig } from "@/server/config";
import { env } from "@/server/env";
import { getSheet } from "@/server/sheets";
import { isSameOrigin } from "@/server/http";
import { rateLimit } from "@/server/rate-limit";
import { nowFromRequest } from "@/server/clock";
import { adminAvailable, adminFromRequest } from "@/server/purchases/guard";
import { loadSources, purchaseDeskEnabled } from "@/server/purchases/store";
import { retryPending } from "@/server/notify/notifications";

export const dynamic = "force-dynamic";

/** v1.6: owners/managers retry registration emails that failed. Already-sent ones are never sent again. */
export async function POST(req: Request) {
  const cfg = getConfig();
  if (!adminAvailable(cfg)) return NextResponse.json({ ok: false, error: "not_found" }, { status: 404 });
  if (!isSameOrigin(req)) return NextResponse.json({ ok: false, error: "bad_origin" }, { status: 403 });
  const now = nowFromRequest(req);
  const admin = adminFromRequest(req, now.getTime());
  if (!admin) return NextResponse.redirect(new URL("/admin?err=session", req.url), 303);
  const back = new URL("/admin?view=notify", req.url);
  if (admin.role === "viewer" || !rateLimit(`admin-notify:${admin.name}`, 10, 10 * 60_000).ok) {
    back.searchParams.set("msg", admin.role === "viewer" ? "forbidden" : "rate");
    return NextResponse.redirect(back, 303);
  }
  const sheet = getSheet();
  const origin = cfg.meta.siteUrl ?? new URL(req.url).origin;
  const n = await retryPending(cfg, sheet, {
    sourceOf: async (id) => (purchaseDeskEnabled(cfg) ? (await loadSources(cfg, sheet)).get(id) : undefined),
    adminUrl: `${origin}/admin`,
    appEnv: env().APP_ENV,
    now,
    limit: 10,
  }).catch(() => -1);
  back.searchParams.set("msg", n < 0 ? "unavailable" : `notify_${n}`);
  return NextResponse.redirect(back, 303);
}

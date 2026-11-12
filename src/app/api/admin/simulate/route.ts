import { NextResponse } from "next/server";
import { randomInt } from "node:crypto";
import { getConfig } from "@/server/config";
import { env } from "@/server/env";
import { getSheet } from "@/server/sheets";
import { isSameOrigin } from "@/server/http";
import { rateLimit } from "@/server/rate-limit";
import { nowFromRequest } from "@/server/clock";
import { adminAvailable, adminFromRequest, safeBack } from "@/server/purchases/guard";
import { autoApproveGrow } from "@/server/purchases/store";
import { growNotifyEnabled, handleGrowNotification } from "@/server/payments/grow-notify";

export const dynamic = "force-dynamic";

/**
 * v1.6 — TEST ONLY: an owner creates a Grow-shaped payment notification from the admin desk, to exercise the
 * whole flow without a real charge. 404 in Production, 404 for anyone but an owner. Every simulated
 * notification is labeled "simulation" in the Grow log and in the desk, with a SIM- transaction id.
 */
export async function POST(req: Request) {
  const cfg = getConfig();
  if (env().APP_ENV === "production" || !adminAvailable(cfg) || !growNotifyEnabled(cfg)) return NextResponse.json({ ok: false, error: "not_found" }, { status: 404 });
  if (!isSameOrigin(req)) return NextResponse.json({ ok: false, error: "bad_origin" }, { status: 403 });
  const now = nowFromRequest(req);
  const admin = adminFromRequest(req, now.getTime());
  if (!admin) return NextResponse.redirect(new URL("/admin?err=session", req.url), 303);
  const form = await req.formData().catch(() => null);
  const back = new URL(safeBack(form?.get("back")), req.url);
  if (admin.role !== "owner") {
    back.searchParams.set("msg", "forbidden");
    return NextResponse.redirect(back, 303);
  }
  if (!rateLimit(`admin-sim:${admin.name}`, 60, 10 * 60_000).ok) {
    back.searchParams.set("msg", "rate");
    return NextResponse.redirect(back, 303);
  }
  const given = String(form?.get("tx") ?? "").trim();
  const tx = /^[A-Za-z0-9_-]{1,40}$/.test(given) ? `SIM-${given.replace(/^SIM-/, "")}` : `SIM-${randomInt(100000, 999999)}`;
  const body = {
    err: "",
    status: "1",
    data: {
      statusCode: String(form?.get("statusCode") ?? "2") === "3" ? "3" : "2",
      status: String(form?.get("statusCode") ?? "2") === "3" ? "לא שולם" : "שולם",
      sum: String(form?.get("sum") ?? cfg.registration.paid!.price).slice(0, 12),
      transactionId: tx,
      paymentLinkProcessId: cfg.registration.paid!.growNotify?.paymentLinkProcessId ?? "",
      fullName: String(form?.get("fullName") ?? "").slice(0, 80),
      payerPhone: String(form?.get("phone") ?? "").slice(0, 20),
      payerEmail: String(form?.get("email") ?? "").slice(0, 120),
    },
  };
  const r = await handleGrowNotification(cfg, getSheet(), { raw: JSON.stringify(body), contentType: "application/json", sourceIp: "simulation", simulatedBy: admin.name }, now);
  if (r.autoApprove) await autoApproveGrow(cfg, getSheet(), r.autoApprove, now);
  back.searchParams.set("msg", r.status === 200 ? `sim_${String(r.body.result)}` : "unavailable");
  back.searchParams.set("simtx", tx);
  return NextResponse.redirect(back, 303);
}

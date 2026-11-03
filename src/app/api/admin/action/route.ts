import { after, NextResponse } from "next/server";
import { env } from "@/server/env";
import { deliver, paymentApprovedEmail } from "@/server/notify/notifications";
import { getConfig } from "@/server/config";
import { getSheet } from "@/server/sheets";
import { isSameOrigin, logEvent } from "@/server/http";
import { rateLimit } from "@/server/rate-limit";
import { nowFromRequest } from "@/server/clock";
import { adminAvailable, adminFromRequest, safeBack } from "@/server/purchases/guard";
import { recordAction } from "@/server/purchases/store";
import { ACTION_ROLES, type LedgerAction } from "@/server/purchases/ledger";

export const dynamic = "force-dynamic";

const DATA_FIELDS = ["confirm", "simulated", "reason", "growRef", "sum", "fullName", "phone", "email", "paymentDate", "paymentMethod"] as const;

/** Every admin change goes through here: server-side session + role check, same-origin POST, one ledger row. */
export async function POST(req: Request) {
  const cfg = getConfig();
  if (!adminAvailable(cfg)) return NextResponse.json({ ok: false, error: "not_found" }, { status: 404 });
  if (!isSameOrigin(req)) return NextResponse.json({ ok: false, error: "bad_origin" }, { status: 403 });
  const now = nowFromRequest(req);
  const admin = adminFromRequest(req, now.getTime());
  if (!admin) return NextResponse.redirect(new URL("/admin?err=session", req.url), 303);
  const form = await req.formData().catch(() => null);
  const back = safeBack(form?.get("back"));
  const go = (msg: string) => {
    const u = new URL(back, req.url);
    u.searchParams.set("msg", msg);
    return NextResponse.redirect(u, 303);
  };
  if (!rateLimit(`admin-action:${admin.name}`, 120, 10 * 60_000).ok) return go("rate");
  const action = String(form?.get("action") ?? "") as LedgerAction;
  if (!(action in ACTION_ROLES) || action === "export") return go("bad_action");
  if (!ACTION_ROLES[action].includes(admin.role)) return go("forbidden");
  const data: Record<string, string> = {};
  for (const k of DATA_FIELDS) {
    const v = form?.get(k);
    if (typeof v === "string" && v.trim()) data[k] = v.trim().slice(0, 200);
  }
  const r = await recordAction(
    cfg,
    getSheet(),
    {
      actor: admin.name,
      role: admin.role,
      action,
      registrationId: String(form?.get("rid") ?? "").slice(0, 64),
      transactionId: String(form?.get("tx") ?? "").trim().slice(0, 64),
      data,
      note: String(form?.get("note") ?? "").slice(0, 500),
    },
    now,
  ).catch(() => {
    logEvent("desk_action_failed", { action });
    return { ok: false as const, reason: "unavailable" };
  });
  // Prepared, OFF unless notifications.paymentApprovedEmail.enabled: one email to the business after an approval.
  const approvedConf = cfg.notifications?.paymentApprovedEmail;
  if (r.ok && action === "approve" && approvedConf?.enabled) {
    const b = r.state.buyers.get(String(form?.get("rid") ?? ""));
    const t = b?.paid ? r.state.txns.get(b.paid.tx) : undefined;
    if (b?.paid && t) {
      const sheet = getSheet();
      const adminUrl = `${cfg.meta.siteUrl ?? new URL(req.url).origin}/admin`;
      const appEnv = env().APP_ENV;
      after(() =>
        deliver(cfg, sheet, b.row.registration_id, "payment_approved", () => ({ to: approvedConf.to, ...paymentApprovedEmail(cfg, b.row, { id: t.id, sum: t.sumRaw }, b.paid!.by, b.paid!.at, adminUrl, appEnv) }), new Date()).catch(() =>
          logEvent("notify_error", { kind: "payment_approved" }),
        ),
      );
    }
  }
  return go(r.ok ? `ok_${action}` : r.reason);
}

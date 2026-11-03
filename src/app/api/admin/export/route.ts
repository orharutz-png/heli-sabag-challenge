import { NextResponse } from "next/server";
import { getConfig } from "@/server/config";
import { getSheet } from "@/server/sheets";
import { nowFromRequest } from "@/server/clock";
import { adminAvailable, adminFromRequest } from "@/server/purchases/guard";
import { loadSources, recordAction } from "@/server/purchases/store";
import { BUYER_STATUS_HE, hasAccess } from "@/server/purchases/ledger";
import { safeCell } from "@/server/payments/grow-notify";

export const dynamic = "force-dynamic";

const csv = (v: string) => `"${safeCell(v, 300).replace(/"/g, '""')}"`;

/** Buyers CSV — owners only. The export itself is recorded in the ledger (who, when). */
export async function GET(req: Request) {
  const cfg = getConfig();
  if (!adminAvailable(cfg)) return NextResponse.json({ ok: false, error: "not_found" }, { status: 404 });
  const now = nowFromRequest(req);
  const admin = adminFromRequest(req, now.getTime());
  if (!admin) return NextResponse.redirect(new URL("/admin?err=session", req.url), 303);
  if (admin.role !== "owner") return NextResponse.redirect(new URL("/admin?msg=forbidden", req.url), 303);
  const sheet = getSheet();
  const r = await recordAction(cfg, sheet, { actor: admin.name, role: admin.role, action: "export" }, now).catch(() => null);
  if (!r?.ok) return NextResponse.redirect(new URL("/admin?msg=unavailable", req.url), 303);
  const sources = await loadSources(cfg, sheet).catch(() => new Map<string, Record<string, string>>());
  const head = ["registration_id", "שם מלא", "טלפון", "אימייל", "תאריך הרשמה", "סטטוס", "סכום", "עסקת Grow", "תאריך הודעת תשלום", "תאריך אישור", "אושר על ידי", "גישה פתוחה", "הודעת הצטרפות סומנה כנשלחה", "מקור", "קמפיין"];
  const lines = [head.map(csv).join(",")];
  for (const b of r.state.buyers.values()) {
    const tx = b.paid?.tx ? r.state.txns.get(b.paid.tx) : b.txIds.map((id) => r.state.txns.get(id)).find(Boolean);
    const src = sources.get(b.row.registration_id);
    lines.push(
      [
        b.row.registration_id,
        b.row.full_name,
        b.row.phone,
        b.row.email,
        b.row.created_at,
        BUYER_STATUS_HE[b.status],
        tx?.sumRaw ?? "",
        b.paid?.tx ?? tx?.id ?? "",
        tx?.receivedAt ?? "",
        b.paid?.at ?? "",
        b.paid?.by ?? "",
        hasAccess(b) ? "כן" : "לא",
        b.welcomeSent ? "כן" : "לא",
        src?.utm_source ?? "",
        src?.utm_campaign ?? "",
      ]
        .map(csv)
        .join(","),
    );
  }
  return new NextResponse("﻿" + lines.join("\r\n"), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="buyers-${cfg.challenge.cohortId}.csv"`,
      "cache-control": "no-store",
    },
  });
}

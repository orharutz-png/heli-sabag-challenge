import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getConfig } from "@/server/config";
import { getSheet } from "@/server/sheets";
import { nowFromRequest } from "@/server/clock";
import { readRegistrationReceipt, REG_COOKIE } from "@/server/session";
import { jsonError } from "@/server/http";
import { rateLimit } from "@/server/rate-limit";

export const dynamic = "force-dynamic";

/** Status only (no access data) — lets the thank-you page know when to reload. */
export async function GET(req: Request) {
  const cfg = getConfig();
  const now = nowFromRequest(req);
  const receipt = readRegistrationReceipt((await cookies()).get(REG_COOKIE)?.value, cfg.challenge.cohortId, now.getTime());
  if (!receipt) return jsonError(401, "no_registration", "לא נמצאה הרשמה");
  if (!rateLimit(`status:${receipt.rid}`, 40, 10 * 60_000).ok) return jsonError(429, "rate_limited", "נסו שוב מאוחר יותר");
  if (receipt.m === "pre") return NextResponse.json({ ok: true, status: "pre_registered" });
  if (receipt.m !== "paid") return NextResponse.json({ ok: true, status: receipt.m === "free" ? "free" : "pending_manual_verification" });
  try {
    const row = await getSheet().findById(cfg.challenge.sheetTabName, receipt.rid);
    return NextResponse.json({ ok: true, status: row?.payment_status ?? "unknown" }, { headers: { "cache-control": "no-store" } });
  } catch {
    return jsonError(503, "unavailable", "לא ניתן לבדוק כרגע");
  }
}

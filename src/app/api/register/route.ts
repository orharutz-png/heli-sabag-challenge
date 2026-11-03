import { after, NextResponse } from "next/server";
import { getConfig } from "@/server/config";
import { isPreRegistration } from "@/config/resolve";
import { getSheet } from "@/server/sheets";
import { getPaymentAdapter } from "@/server/payments";
import { register } from "@/server/registration";
import { nowFromRequest } from "@/server/clock";
import { createRegistrationReceipt, cookieOptions, REG_COOKIE } from "@/server/session";
import { clientIp, isSameOrigin, jsonError, logEvent, waitUntilElapsed } from "@/server/http";
import { rateLimit } from "@/server/rate-limit";
import { env, SetupBlockedError } from "@/server/env";
import { SheetError } from "@/server/sheets/types";
import { purchaseDeskEnabled, recordSource } from "@/server/purchases/store";
import { registrationInputSchema } from "@/lib/registration-input";
import { deliver, registrationEmail, retryPending, type Source } from "@/server/notify/notifications";
import { adminAvailable } from "@/server/purchases/guard";
import { loadSources } from "@/server/purchases/store";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!isSameOrigin(req)) return jsonError(403, "bad_origin", "הבקשה נדחתה");
  const rl = rateLimit(`reg:${clientIp(req)}`, 30, 10 * 60_000);
  if (!rl.ok) return jsonError(429, "rate_limited", "יותר מדי ניסיונות. נסו שוב בעוד כמה דקות.", { retryAfterSec: rl.retryAfterSec });

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError(400, "invalid_json", "הבקשה אינה תקינה");
  }

  const cfg = getConfig();
  const now = nowFromRequest(req);
  // Privacy (mitigation, not a guarantee): a new email does more sheet work than a known one. Outcomes
  // that touched the sheet are padded to the same minimum duration, which hides the difference as long
  // as the real sheet work is faster than the floor. Validation errors never touch the sheet, so they
  // return immediately (no UX cost). `workMs` in the log lets the operator calibrate the floor in Preview.
  const startedAt = Date.now();
  const pad = () => waitUntilElapsed(startedAt, env().REGISTRATION_MIN_RESPONSE_MS);
  try {
    const sheet = getSheet();
    const adapter = cfg.registration.mode === "paid" && !isPreRegistration(cfg) ? getPaymentAdapter(cfg) : null;
    const result = await register(cfg, body, { sheet, adapter, now, origin: new URL(req.url).origin });
    if (!result.ok) {
      logEvent("registration_rejected", { code: result.code });
      return jsonError(result.status, result.code, result.message, result.fieldErrors ? { fieldErrors: result.fieldErrors } : {});
    }
    // v1.6: campaign source next to the registration (purchase desk only; best effort, never fails the request).
    if (purchaseDeskEnabled(cfg) && !result.duplicate) {
      const src = registrationInputSchema.shape.source.parse((body as { source?: unknown })?.source);
      if (src && Object.values(src).some(Boolean)) {
        await recordSource(cfg, sheet, result.registrationId, src as Record<string, string>, now).catch(() => logEvent("source_save_failed", {}));
      }
    }
    // v1.6: one email to the business per NEW registration — after the response, so it never delays or fails the
    // registration and never changes timing between new and repeat emails.
    const notifyConf = cfg.notifications?.registrationEmail;
    if (notifyConf?.enabled && !result.duplicate) {
      const src = registrationInputSchema.shape.source.parse((body as { source?: unknown })?.source) as Source | undefined;
      const origin = cfg.meta.siteUrl ?? new URL(req.url).origin;
      const adminUrl = adminAvailable(cfg) ? `${origin}/admin` : null;
      const appEnv = env().APP_ENV;
      const rid = result.registrationId;
      after(async () => {
        try {
          const row = await sheet.findById(cfg.challenge.sheetTabName, rid);
          if (row) await deliver(cfg, sheet, rid, "registration", () => ({ to: notifyConf.to, ...registrationEmail(cfg, row, src && Object.values(src).some(Boolean) ? src : undefined, adminUrl, appEnv) }), new Date());
          await retryPending(cfg, sheet, {
            sourceOf: async (id) => (purchaseDeskEnabled(cfg) ? (await loadSources(cfg, sheet)).get(id) : undefined),
            adminUrl,
            appEnv,
            now: new Date(),
          });
        } catch {
          logEvent("notify_error", {});
        }
      });
    }
    const workMs = Date.now() - startedAt;
    await pad();
    logEvent("registration_saved", { mode: result.mode, duplicate: result.duplicate, workMs, floorExceeded: workMs > env().REGISTRATION_MIN_RESPONSE_MS });
    const res = NextResponse.json({ ok: true, redirectUrl: result.redirectUrl }, { headers: { "cache-control": "no-store" } });
    const receipt = createRegistrationReceipt(result.registrationId, cfg.challenge.cohortId, result.mode, now.getTime());
    res.cookies.set(REG_COOKIE, receipt.value, cookieOptions(req, receipt.maxAge));
    return res;
  } catch (e) {
    await pad();
    if (e instanceof SetupBlockedError) {
      logEvent("setup_blocked", { component: e.component });
      return jsonError(503, "setup_blocked", "ההרשמה אינה זמינה כרגע. נסו שוב מאוחר יותר.");
    }
    // SheetError messages carry only non-secret, non-personal diagnostics (HTTP status, config problem).
    logEvent("registration_failed", { error: e instanceof Error ? e.name : "unknown", reason: e instanceof SheetError ? e.message : undefined });
    return jsonError(503, "save_failed", "לא הצלחנו לשמור את ההרשמה. הפרטים לא נשמרו — נסו שוב בעוד רגע.");
  }
}

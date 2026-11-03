import "server-only";
import type { ResolvedConfig } from "@/config/resolve";
import { purchaseDeskEnabled } from "./store";
import { logEvent } from "../http";
import { adminAccounts, adminAccountsHealth, ADMIN_COOKIE, readAdminSession } from "./auth";

const g = globalThis as unknown as { __cfAdminHealthLoggedAt?: number };

/** /admin and /api/admin/* exist only for a purchase-desk client with at least one valid account. */
export function adminAvailable(cfg: ResolvedConfig): boolean {
  if (!purchaseDeskEnabled(cfg)) return false;
  if (adminAccounts().length > 0) return true;
  // Desk on but no usable account: tell the operator WHY in the server log (counts only, no values), at most once a minute.
  const now = Date.now();
  if (!g.__cfAdminHealthLoggedAt || now - g.__cfAdminHealthLoggedAt > 60_000) {
    g.__cfAdminHealthLoggedAt = now;
    const h = adminAccountsHealth();
    logEvent("admin_accounts_unusable", { set: h.set, entries: h.entries, valid: h.valid, ...Object.fromEntries(Object.entries(h.issues).map(([k, v]) => [`issue_${k}`, v])) });
  }
  return false;
}

export function cookieValue(req: Request, name: string): string | undefined {
  const raw = req.headers.get("cookie") ?? "";
  for (const part of raw.split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return undefined;
}

export const adminFromRequest = (req: Request, nowMs: number) => readAdminSession(cookieValue(req, ADMIN_COOKIE), nowMs);

/** Only same-site relative /admin paths are accepted as a return address (no open redirect). */
export function safeBack(v: unknown): string {
  const s = typeof v === "string" ? v : "";
  return /^\/admin(\?[A-Za-z0-9_\-=&%.]*)?$/.test(s) && s.length < 300 ? s : "/admin";
}

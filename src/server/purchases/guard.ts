import "server-only";
import type { ResolvedConfig } from "@/config/resolve";
import { purchaseDeskEnabled } from "./store";
import { adminAccounts, ADMIN_COOKIE, readAdminSession } from "./auth";

/** /admin and /api/admin/* exist only for a purchase-desk client with at least one valid account. */
export const adminAvailable = (cfg: ResolvedConfig) => purchaseDeskEnabled(cfg) && adminAccounts().length > 0;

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

import "server-only";
import { NextResponse } from "next/server";

/** CSRF: browsers always send Origin on cross-site POST; reject any mismatch. */
export function isSameOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return true; // non-browser client; cannot ride the visitor's cookies
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export function clientIp(req: Request): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "unknown";
}

export const jsonError = (status: number, code: string, message: string, extra: Record<string, unknown> = {}) =>
  NextResponse.json({ ok: false, code, message, ...extra }, { status, headers: { "cache-control": "no-store" } });

/**
 * Resolves once at least `minMs` have passed since `startedAt` (ms epoch). Used to give registration
 * outcomes that touched the sheet the same minimum duration. A MITIGATION, not a guarantee: if the real
 * sheet work takes longer than `minMs`, the remaining difference is not hidden. `sleep` is injectable.
 */
export async function waitUntilElapsed(
  startedAt: number,
  minMs: number,
  now: () => number = Date.now,
  sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
): Promise<void> {
  const remaining = startedAt + minMs - now();
  if (minMs > 0 && remaining > 0) await sleep(remaining);
}

/** Logs without personal data: only an event name and non-identifying fields. */
export function logEvent(event: string, fields: Record<string, string | number | boolean | undefined> = {}) {
  console.info(JSON.stringify({ at: new Date().toISOString(), event, ...fields }));
}

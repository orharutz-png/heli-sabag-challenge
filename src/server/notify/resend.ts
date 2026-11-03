import "server-only";
import { env } from "../env";

export type SendResult = { ok: true; id: string } | { ok: false; error: string };

export const emailConfigured = () => {
  const e = env();
  return !!e.RESEND_API_KEY && /^re_[A-Za-z0-9_]{10,}$/.test(e.RESEND_API_KEY) && !!e.NOTIFY_FROM && /@[^\s>]+\.[^\s>]+>?$/.test(e.NOTIFY_FROM.trim());
};

/**
 * Send one email through Resend's HTTPS API (server side only; the key never reaches a browser).
 * `idempotencyKey` makes retries safe: Resend sends at most one email per key within 24 hours, as long as the
 * payload is identical — callers build the payload deterministically from stored data.
 * Errors carry only HTTP status / Resend error name — never the key or the message body.
 */
export async function sendEmail(
  msg: { to: string[]; subject: string; html: string; text: string; idempotencyKey: string },
  fetchImpl: typeof fetch = fetch,
): Promise<SendResult> {
  if (!emailConfigured()) return { ok: false, error: "not_configured" };
  const e = env();
  try {
    const res = await fetchImpl("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${e.RESEND_API_KEY}`, "content-type": "application/json", "idempotency-key": msg.idempotencyKey.slice(0, 256) },
      body: JSON.stringify({ from: e.NOTIFY_FROM!.trim(), to: msg.to, subject: msg.subject, html: msg.html, text: msg.text }),
      signal: AbortSignal.timeout(8_000),
    });
    const j = (await res.json().catch(() => null)) as { id?: unknown; name?: unknown } | null;
    if (res.ok && typeof j?.id === "string") return { ok: true, id: j.id };
    return { ok: false, error: `http_${res.status}${typeof j?.name === "string" ? `_${j.name.slice(0, 40)}` : ""}` };
  } catch (err) {
    return { ok: false, error: err instanceof Error && err.name === "TimeoutError" ? "timeout" : "network" };
  }
}

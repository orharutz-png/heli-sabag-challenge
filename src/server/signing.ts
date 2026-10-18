import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

/** Compact HMAC-SHA256 signed tokens: base64url(JSON).base64url(sig). Stateless — no session store. */
export function signToken(payload: Record<string, unknown>, secret: string): string {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = createHmac("sha256", secret).update(body).digest("base64url");
  return `${body}.${sig}`;
}

export function verifyToken<T extends { exp: number }>(token: string | undefined, secret: string, nowMs: number): T | null {
  if (!token) return null;
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const expected = createHmac("sha256", secret).update(body).digest();
  const given = Buffer.from(sig, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString()) as T;
    if (typeof payload.exp !== "number" || payload.exp <= nowMs) return null;
    return payload;
  } catch {
    return null;
  }
}

export function safeEqualStrings(a: string, b: string): boolean {
  const key = "cmp";
  const ha = createHmac("sha256", key).update(a).digest();
  const hb = createHmac("sha256", key).update(b).digest();
  return timingSafeEqual(ha, hb);
}

export function fingerprint(value: string, secret: string): string {
  return createHmac("sha256", secret).update(`fp:${value}`).digest("base64url").slice(0, 16);
}

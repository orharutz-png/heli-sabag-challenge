import "server-only";

/**
 * v1.5 — groundwork for Grow's server API (Light API). NOTHING here marks a registration as paid.
 *
 * Status: the request below follows Grow's public reference (developers.grow.business, checked 02.11.2026):
 *   POST {base}/getPaymentLinkInfo  body: pageCode, paymentLinkProcessId, paymentLinkProcessToken  (server side only)
 *   base sandbox:    https://sandbox.meshulam.co.il/api/light/server/1.0
 *   base production: https://secure.meshulam.co.il/api/light/server/1.0
 * Grow does NOT document the RESPONSE format of getPaymentLinkInfo, and identifiers are issued per business by Grow
 * support (separately for sandbox and production). Until the response has been observed in the sandbox
 * (scripts/grow-api-probe.ts) the lookup result is written to the log as information only.
 *
 * Credentials are read from server env only and are never logged:
 *   GROW_API_ENV = sandbox | production, GROW_API_PAGE_CODE, GROW_API_USER_ID (optional), GROW_API_KEY (optional:
 *   Grow requires it only for platforms that process payments for several businesses).
 */

export const GROW_API_BASE = {
  sandbox: "https://sandbox.meshulam.co.il/api/light/server/1.0",
  production: "https://secure.meshulam.co.il/api/light/server/1.0",
} as const;

export type GrowApiConfig = { env: keyof typeof GROW_API_BASE; pageCode: string; userId: string | null; apiKey: string | null };

const ID = /^[A-Za-z0-9]{1,64}$/;

/** null unless GROW_API_ENV and GROW_API_PAGE_CODE are set and well-formed. Never invents a value. */
export function growApiConfig(e: Record<string, string | undefined> = process.env): GrowApiConfig | null {
  const env = e.GROW_API_ENV;
  if (env !== "sandbox" && env !== "production") return null;
  const pageCode = e.GROW_API_PAGE_CODE ?? "";
  if (!ID.test(pageCode)) return null;
  const userId = e.GROW_API_USER_ID && ID.test(e.GROW_API_USER_ID) ? e.GROW_API_USER_ID : null;
  const apiKey = e.GROW_API_KEY && ID.test(e.GROW_API_KEY) ? e.GROW_API_KEY : null;
  return { env, pageCode, userId, apiKey };
}

/** Form body for getPaymentLinkInfo, with only the documented fields (plus apiKey/userId when Grow issued them). */
export function getPaymentLinkInfoForm(api: GrowApiConfig, processId: string, processToken: string): FormData {
  const f = new FormData();
  f.set("pageCode", api.pageCode);
  f.set("paymentLinkProcessId", processId);
  f.set("paymentLinkProcessToken", processToken);
  if (api.userId) f.set("userId", api.userId);
  if (api.apiKey) f.set("apiKey", api.apiKey);
  return f;
}

type Json = unknown;

/** Depth-first search for an object whose transactionId equals `tx`. */
function findTx(j: Json, tx: string, depth = 0): Record<string, unknown> | null {
  if (depth > 6 || !j || typeof j !== "object") return null;
  if (Array.isArray(j)) {
    for (const x of j) {
      const r = findTx(x, tx, depth + 1);
      if (r) return r;
    }
    return null;
  }
  const o = j as Record<string, unknown>;
  if (String(o.transactionId ?? "").trim() === tx) return o;
  for (const v of Object.values(o)) {
    const r = findTx(v, tx, depth + 1);
    if (r) return r;
  }
  return null;
}

/**
 * Ask Grow about the payment-link process of a notification. Returns a short, value-light summary for the log, e.g.
 *   "sandbox http 200 status=1; tx found: statusCode=2 sum=97"   or   "not_configured" / "skipped: …" / "error: …".
 * Informational ONLY — the caller must not change any registration based on it.
 */
export async function lookupPaymentLink(
  api: GrowApiConfig,
  n: { transactionId: string; paymentLinkProcessId: string; paymentLinkProcessToken: string },
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  if (!/^\d{1,20}$/.test(n.paymentLinkProcessId) || !/^[A-Za-z0-9]{8,128}$/.test(n.paymentLinkProcessToken)) {
    return "skipped: notification has no valid paymentLinkProcessId/Token";
  }
  try {
    const res = await fetchImpl(`${GROW_API_BASE[api.env]}/getPaymentLinkInfo`, {
      method: "POST",
      body: getPaymentLinkInfoForm(api, n.paymentLinkProcessId, n.paymentLinkProcessToken),
      signal: AbortSignal.timeout(8_000),
      redirect: "error",
    });
    const j = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    const top = j && typeof j === "object" ? `status=${String(j.status ?? "?").slice(0, 8)}` : "non-json";
    const tx = j ? findTx(j, n.transactionId) : null;
    const txPart = tx ? `tx found: statusCode=${String(tx.statusCode ?? "?").slice(0, 8)} sum=${String(tx.sum ?? "?").slice(0, 16)}` : "tx not found in response";
    return `${api.env} http ${res.status} ${top}; ${txPart}`;
  } catch (e) {
    return `error: ${e instanceof Error && e.name === "TimeoutError" ? "timeout" : "request failed"}`;
  }
}

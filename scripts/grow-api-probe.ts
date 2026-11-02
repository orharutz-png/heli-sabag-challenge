/**
 * v1.5 — one-off probe of Grow's getPaymentLinkInfo, to learn its RESPONSE shape (undocumented) before relying on it.
 * Uses the GROW_API_* env vars (sandbox recommended). Prints the HTTP status and the key structure ONLY — no values,
 * so no payer data or identifiers end up in a terminal or log.
 *
 *   GROW_API_ENV=sandbox GROW_API_PAGE_CODE=... npx tsx --conditions=react-server scripts/grow-api-probe.ts <paymentLinkProcessId> <paymentLinkProcessToken>
 */
import { GROW_API_BASE, getPaymentLinkInfoForm, growApiConfig } from "../src/server/payments/grow-api";

function shape(j: unknown, depth = 0): unknown {
  if (depth > 5) return "…";
  if (Array.isArray(j)) return j.length ? [shape(j[0], depth + 1), `(${j.length} items)`] : [];
  if (j && typeof j === "object") return Object.fromEntries(Object.entries(j).map(([k, v]) => [k, shape(v, depth + 1)]));
  return typeof j;
}

async function main() {
  const api = growApiConfig();
  const [id, token] = process.argv.slice(2);
  if (!api) throw new Error("Set GROW_API_ENV (sandbox|production) and GROW_API_PAGE_CODE (from Grow support)");
  if (!id || !token) throw new Error("Usage: grow-api-probe.ts <paymentLinkProcessId> <paymentLinkProcessToken>");
  const res = await fetch(`${GROW_API_BASE[api.env]}/getPaymentLinkInfo`, { method: "POST", body: getPaymentLinkInfoForm(api, id, token), signal: AbortSignal.timeout(10_000) });
  const j = await res.json().catch(() => null);
  console.log(JSON.stringify({ env: api.env, http: res.status, shape: shape(j) }, null, 2));
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});

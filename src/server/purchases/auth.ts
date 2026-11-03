import "server-only";
import { createHmac } from "node:crypto";
import { env, sessionSecret } from "../env";
import { fingerprint, safeEqualStrings, signToken, verifyToken } from "../signing";
import type { Role } from "./ledger";

export const ADMIN_COOKIE = "cf_admin";
const ADMIN_TTL_MS = 1000 * 60 * 60 * 12; // 12 hours

type Account = { name: string; role: Role; password: string };

const ROLES: readonly Role[] = ["owner", "manager", "viewer"];
const NAME = /^[\p{L}\p{N}_-]{2,32}$/u;
const stripQuotes = (v: string) => v.trim().replace(/^(["'])(.*)\1$/s, "$2").trim();

type Issue = "missing_fields" | "bad_name" | "bad_role" | "short_password" | "duplicate_name";

/**
 * Parse ADMIN_ACCOUNTS ("name:role:password" separated by ";" or new lines). Tolerates harmless formatting
 * (quotes around the whole value or an entry, spaces around ":", role in any letter case). Never relaxes the rules
 * that matter: a known role, a 2–32 character name, a password of at least 12 characters. Invalid entries are dropped.
 */
export function parseAdminAccountsWithIssues(raw: string | undefined): { accounts: Account[]; entries: number; issues: Record<Issue, number> } {
  const issues: Record<Issue, number> = { missing_fields: 0, bad_name: 0, bad_role: 0, short_password: 0, duplicate_name: 0 };
  const accounts: Account[] = [];
  let entries = 0;
  if (!raw) return { accounts, entries, issues };
  for (const entry of stripQuotes(raw).split(/[;\n]/)) {
    const t = stripQuotes(entry.replace(/\r/g, ""));
    if (!t) continue;
    entries++;
    const a = t.indexOf(":");
    const b = a < 0 ? -1 : t.indexOf(":", a + 1);
    if (a < 0 || b < 0) {
      issues.missing_fields++;
      continue;
    }
    const name = t.slice(0, a).trim();
    const role = t.slice(a + 1, b).trim().toLowerCase() as Role;
    const password = t.slice(b + 1).trim();
    if (!NAME.test(name)) issues.bad_name++;
    else if (!ROLES.includes(role)) issues.bad_role++;
    else if (password.length < 12) issues.short_password++;
    else if (accounts.some((x) => x.name.toLowerCase() === name.toLowerCase())) issues.duplicate_name++;
    else accounts.push({ name, role, password });
  }
  return { accounts, entries, issues };
}

export const parseAdminAccounts = (raw: string | undefined): Account[] => parseAdminAccountsWithIssues(raw).accounts;

/**
 * Health check for the operator: counts only — never names, roles or passwords. Safe to log.
 * Example: { set: true, entries: 2, valid: 0, issues: { short_password: 2, ... } }
 */
export function adminAccountsHealth(raw: string | undefined = env().ADMIN_ACCOUNTS) {
  const r = parseAdminAccountsWithIssues(raw);
  return { set: !!raw && raw.trim().length > 0, entries: r.entries, valid: r.accounts.length, owners: r.accounts.filter((a) => a.role === "owner").length, issues: r.issues };
}

export const adminAccounts = () => parseAdminAccounts(env().ADMIN_ACCOUNTS);

/** Constant-time check of a name + password. Every account is compared, so timing does not reveal valid names. */
export function verifyAdminLogin(name: string, password: string): { name: string; role: Role } | null {
  let found: Account | null = null;
  for (const acc of adminAccounts()) {
    const ok = safeEqualStrings(acc.name.toLowerCase(), name.trim().toLowerCase()) && safeEqualStrings(acc.password, password);
    if (ok) found = acc;
  }
  return found ? { name: found.name, role: found.role } : null;
}

type AdminPayload = { k: "admin"; n: string; r: Role; fp: string; exp: number };

export function createAdminSession(name: string, nowMs: number) {
  const acc = adminAccounts().find((a) => a.name === name)!;
  const payload: AdminPayload = { k: "admin", n: acc.name, r: acc.role, fp: fingerprint(`${acc.name}:${acc.role}:${acc.password}`, sessionSecret()), exp: nowMs + ADMIN_TTL_MS };
  return { value: signToken(payload, sessionSecret()), maxAge: ADMIN_TTL_MS / 1000 };
}

/** The signed-in admin, or null. Changing an account's password or role logs that account out everywhere. */
export function readAdminSession(token: string | undefined, nowMs: number): { name: string; role: Role } | null {
  let p: AdminPayload | null;
  try {
    p = verifyToken<AdminPayload>(token, sessionSecret(), nowMs);
  } catch {
    return null;
  }
  if (!p || p.k !== "admin") return null;
  const acc = adminAccounts().find((a) => a.name === p.n);
  if (!acc || p.fp !== fingerprint(`${acc.name}:${acc.role}:${acc.password}`, sessionSecret())) return null;
  return { name: acc.name, role: acc.role };
}

export function adminCookieOptions(req: Request, maxAge: number) {
  return { httpOnly: true, sameSite: "strict" as const, secure: new URL(req.url).protocol === "https:", path: "/", maxAge };
}

/**
 * Personal access token for one registration: "<registration_id>.<HMAC>". 256-bit HMAC with SESSION_SECRET,
 * bound to the cohort. It cannot be guessed or derived from another participant's link. It only WORKS while the
 * ledger says that registration is approved and not refunded (checked on every request), so revoking is a
 * status change. Rotating SESSION_SECRET invalidates every link.
 */
export function accessToken(cohortId: string, rid: string): string {
  const sig = createHmac("sha256", sessionSecret()).update(`access:v1:${cohortId}:${rid}`).digest("base64url");
  return `${rid}.${sig}`;
}

export function readAccessToken(cohortId: string, token: string): string | null {
  const m = /^([0-9a-f-]{36})\.([A-Za-z0-9_-]{43})$/.exec(token);
  if (!m) return null;
  return safeEqualStrings(accessToken(cohortId, m[1]!), token) ? m[1]! : null;
}

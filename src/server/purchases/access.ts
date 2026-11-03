import "server-only";
import type { ResolvedConfig } from "@/config/resolve";
import type { RegistrationSheet } from "../sheets/types";
import { loadDeskCached, purchaseDeskEnabled } from "./store";
import { readAccessToken } from "./auth";
import { hasAccess, type Buyer } from "./ledger";

/** The buyer behind a personal access token, if the token is genuine AND the ledger grants access right now. */
export async function buyerForAccessToken(cfg: ResolvedConfig, sheet: RegistrationSheet, token: string): Promise<Buyer | null> {
  if (!purchaseDeskEnabled(cfg)) return null;
  const rid = readAccessToken(cfg.challenge.cohortId, token);
  if (!rid) return null;
  const b = (await loadDeskCached(cfg, sheet)).buyers.get(rid);
  return hasAccess(b) ? b! : null;
}

/** Has this registration been approved (and not refunded)? Used by the thank-you page and the status poll. */
export async function registrationHasAccess(cfg: ResolvedConfig, sheet: RegistrationSheet, rid: string): Promise<boolean> {
  return hasAccess((await loadDeskCached(cfg, sheet)).buyers.get(rid));
}

import "server-only";
import { headers } from "next/headers";
import { env } from "./env";

/**
 * Server time is the only source of truth for unlocks and closures.
 * APP_ENV=test (automated tests only) may override it with the x-test-now header.
 * The override is ignored in every other environment.
 */
export async function serverNow(): Promise<Date> {
  if (env().APP_ENV === "test") {
    const h = await headers();
    const v = h.get("x-test-now");
    if (v && !Number.isNaN(Date.parse(v))) return new Date(v);
  }
  return new Date();
}

export function nowFromRequest(req: Request): Date {
  if (env().APP_ENV === "test") {
    const v = req.headers.get("x-test-now");
    if (v && !Number.isNaN(Date.parse(v))) return new Date(v);
  }
  return new Date();
}

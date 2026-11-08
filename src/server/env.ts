import "server-only";
import { z } from "zod";

/**
 * Server-only environment. Read lazily so tests can change process.env.
 * Secrets live ONLY here (never in client.config.ts, never in the browser).
 */
const schema = z.object({
  APP_ENV: z.enum(["development", "test", "preview", "production"]).default("development"),
  CONFIG_PROFILE: z.enum(["client", "demo-free", "demo-paid", "demo-manual", "demo-blocks", "demo-progress", "demo-noportal", "demo-prelaunch", "demo-pixel", "demo-prelaunch-pixel", "demo-prelaunch-wa"]).default("client"),
  PORTAL_PASSWORD: z.string().optional(),
  SESSION_SECRET: z.string().optional(),
  SHEETS_MODE: z.enum(["mock", "google"]).default("mock"),
  GOOGLE_SHEETS_SPREADSHEET_ID: z.string().optional(),
  GOOGLE_SERVICE_ACCOUNT_EMAIL: z.string().optional(),
  GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY: z.string().optional(),
  MOCK_PAYMENT_WEBHOOK_SECRET: z.string().optional(),
  /**
   * v1.5: secret path segment of the Grow server-notification URL
   * (/api/payments/grow/notify/<token>). Letters and digits only, 32–128 characters.
   * Unset or invalid = the endpoint answers 404.
   */
  GROW_NOTIFY_TOKEN: z.string().optional(),
  /** v1.5 groundwork (optional): Grow Light API identifiers issued by Grow support — see src/server/payments/grow-api.ts. */
  GROW_API_ENV: z.enum(["sandbox", "production"]).optional(),
  GROW_API_PAGE_CODE: z.string().optional(),
  GROW_API_USER_ID: z.string().optional(),
  GROW_API_KEY: z.string().optional(),
  /**
   * v1.6 purchase desk accounts: "name:role:password" entries separated by ";" or new lines.
   * role = owner (approve, reject, refunds, export) | manager (match, review, flag, mark sent) | viewer (read only).
   * name: 2–32 letters/digits/_-; password: at least 12 characters. Unset/invalid = /admin answers 404.
   */
  ADMIN_ACCOUNTS: z.string().optional(),
  /** v1.6 business email notifications (Resend). Both required to send; unset = notifications are logged as "not_configured". */
  RESEND_API_KEY: z.string().optional(),
  /** Sender, e.g. "התראות האתר <notify@your-domain.co.il>" — the domain must be verified in Resend. */
  NOTIFY_FROM: z.string().optional(),
  DATA_DIR: z.string().default(".data"),
  /** v1.1.2: minimum duration of sheet-touching /api/register responses — reduces (does not eliminate) timing differences. */
  REGISTRATION_MIN_RESPONSE_MS: z.coerce.number().int().min(0).max(10_000).default(1500),
});

export type ServerEnv = z.infer<typeof schema>;

export function env(): ServerEnv {
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    throw new Error("Invalid server environment: " + parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
  }
  return parsed.data;
}

export const isProduction = () => env().APP_ENV === "production";

export class SetupBlockedError extends Error {
  constructor(public readonly component: string, message: string) {
    super(message);
    this.name = "SetupBlockedError";
  }
}

/** Secret getters: throw a SetupBlockedError (never a silent fallback) when missing or weak. */
export function portalPassword(): string {
  const p = env().PORTAL_PASSWORD;
  if (!p || p.length < 8) throw new SetupBlockedError("portal", "PORTAL_PASSWORD is not set (min 8 characters)");
  return p;
}

export function sessionSecret(): string {
  const s = env().SESSION_SECRET;
  if (!s || s.length < 32) throw new SetupBlockedError("session", "SESSION_SECRET is not set (min 32 characters)");
  return s;
}

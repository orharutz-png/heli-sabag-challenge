import { z } from "zod";

/** Normalize phone: keep digits and a leading +. Accepts Israeli (05X...) and international numbers. */
export function normalizePhone(raw: string): string | null {
  const trimmed = raw.trim();
  const plus = trimmed.startsWith("+");
  const digits = trimmed.replace(/[\s\-().]/g, "").replace(/^\+/, "");
  if (!/^\d+$/.test(digits)) return null;
  if (plus) return digits.length >= 8 && digits.length <= 15 ? `+${digits}` : null;
  if (/^0\d{8,9}$/.test(digits)) return digits; // Israeli local format
  return digits.length >= 8 && digits.length <= 15 ? digits : null;
}

export const registrationInputSchema = z.object({
  fullName: z
    .string()
    .transform((s) => s.replace(/\s+/g, " ").trim())
    .pipe(z.string().min(2, "נא להזין שם מלא").max(80, "השם ארוך מדי")),
  phone: z.string().transform((s, ctx) => {
    const p = normalizePhone(s);
    if (!p) {
      ctx.addIssue({ code: "custom", message: "נא להזין מספר טלפון תקין" });
      return z.NEVER;
    }
    return p;
  }),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.email("נא להזין כתובת אימייל תקינה").max(254)),
  consents: z.record(z.string(), z.boolean()).default({}),
  /** Honeypot — must stay empty. */
  website: z.string().max(0).optional().default(""),
  /** Random per form load; prevents double-submit duplicates. */
  requestKey: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/).optional(),
  /**
   * v1.6: first-touch campaign source captured by the form (UTM parameters, click-id TYPE only, landing path,
   * referrer host). Optional; malformed values are dropped instead of failing the registration.
   */
  source: z
    .object({
      utm_source: z.string().max(150).optional(),
      utm_medium: z.string().max(150).optional(),
      utm_campaign: z.string().max(150).optional(),
      utm_content: z.string().max(150).optional(),
      utm_term: z.string().max(150).optional(),
      click_id: z.enum(["fbclid", "gclid", "ttclid", "msclkid", ""]).optional(),
      landing_path: z.string().max(150).optional(),
      referrer_host: z.string().max(150).optional(),
    })
    .optional()
    .catch(undefined),
});

export type RegistrationInput = z.infer<typeof registrationInputSchema>;

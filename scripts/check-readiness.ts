/**
 * Production readiness report for the ACTIVE config + environment.
 * Usage: CONFIG_PROFILE=client APP_ENV=production npx tsx scripts/check-readiness.ts
 * Exit code 1 when anything blocks a production launch. Never prints secret values.
 */
import clientConfig from "../client.config";
import demoFree from "../config/demos/demo-free.config";
import demoPaid from "../config/demos/demo-paid.config";
import demoManual from "../config/demos/demo-manual.config";
import demoBlocks from "../config/demos/demo-blocks.config";
import demoProgress from "../config/demos/demo-progress.config";
import demoNoPortal from "../config/demos/demo-noportal.config";
import demoPrelaunch from "../config/demos/demo-prelaunch.config";
import demoPixel from "../config/demos/demo-pixel.config";
import demoPrelaunchPixel from "../config/demos/demo-prelaunch-pixel.config";
import demoPrelaunchWa from "../config/demos/demo-prelaunch-wa.config";
import { resolveConfig, ConfigError, isPreRegistration } from "../src/config/resolve";

const profiles = { client: clientConfig, "demo-free": demoFree, "demo-paid": demoPaid, "demo-manual": demoManual, "demo-blocks": demoBlocks, "demo-progress": demoProgress, "demo-noportal": demoNoPortal, "demo-prelaunch": demoPrelaunch, "demo-pixel": demoPixel, "demo-prelaunch-pixel": demoPrelaunchPixel, "demo-prelaunch-wa": demoPrelaunchWa } as const;
const profile = (process.env.CONFIG_PROFILE ?? "client") as keyof typeof profiles;
const e = process.env;
const blockers: string[] = [];
const notes: string[] = [];

let cfg;
try {
  cfg = resolveConfig(profiles[profile]);
} catch (err) {
  console.error(err instanceof ConfigError ? err.message : String(err));
  process.exit(1);
}

if (profile !== "client") blockers.push(`CONFIG_PROFILE=${profile} is a demo profile`);
if (cfg.meta.isDemo) blockers.push("Config is demo data (meta.isDemo = true)");
if (cfg.copyStatus !== "client_approved") blockers.push("Landing copy not approved by the client (copyStatus)");
for (const [name, doc] of [["Privacy policy", cfg.legal.privacy], ["Terms of use", cfg.legal.terms]] as const) {
  if (doc.status === "missing" || doc.status === "draft_pending_approval") blockers.push(`${name}: ${doc.status}`);
}
const pre = isPreRegistration(cfg);
const preWa = pre && cfg.registration.preRegistration!.showWhatsapp;
if (pre) notes.push(`PRE-REGISTRATION mode: leads only (pre_registered) — no payment, no portal${preWa ? "; WhatsApp group button shown on the thank-you page (showWhatsapp)" : ", no WhatsApp link to visitors"}. Turn it off (and re-run this check) before opening the real registration.`);
if (!cfg.whatsapp.groupUrl) (pre && !preWa ? notes : blockers).push(preWa ? "WhatsApp group link missing (preRegistration.showWhatsapp is on)" : "WhatsApp group link missing");
if (!cfg.schedule.datesConfirmed) (pre ? notes : blockers).push("Challenge dates not confirmed (schedule.datesConfirmed = false; opensAt values are placeholders — not shown publicly)");
if (e.APP_ENV !== "production") blockers.push(`APP_ENV is "${e.APP_ENV ?? "development"}" (must be production)`);
if (pre) {
  if (e.PORTAL_PASSWORD) notes.push("PORTAL_PASSWORD is set but unused while pre-registration is on — keep it out of Production until the portal opens");
} else if (cfg.portalEnabled) {
  if (!e.PORTAL_PASSWORD || e.PORTAL_PASSWORD.length < 8) blockers.push("PORTAL_PASSWORD missing or shorter than 8");
} else {
  notes.push("Portal disabled (portalEnabled: false): /portal and /api/portal/* return 404; PORTAL_PASSWORD not needed");
  if (e.PORTAL_PASSWORD) notes.push("PORTAL_PASSWORD is set but unused — remove it from this environment");
}
{
  const n = cfg.notifications;
  if (n?.registrationEmail?.enabled || n?.paymentApprovedEmail?.enabled) {
    if (!e.RESEND_API_KEY || !e.NOTIFY_FROM) blockers.push("Email notifications enabled but RESEND_API_KEY / NOTIFY_FROM are not set (notifications would only be logged as not_configured)");
    else notes.push(`Email notifications ON → ${[...(n.registrationEmail?.enabled ? n.registrationEmail.to : [])].join(", ")}; payment-approved email ${n.paymentApprovedEmail?.enabled ? "ON" : "off"}. Send one real test registration.`);
  }
}
if (!e.SESSION_SECRET || e.SESSION_SECRET.length < 32) blockers.push("SESSION_SECRET missing or shorter than 32 (signs the thank-you receipt, needed even without a portal)");
if (e.SHEETS_MODE !== "google") blockers.push("SHEETS_MODE must be google");
else if (!e.GOOGLE_SHEETS_SPREADSHEET_ID || !e.GOOGLE_SERVICE_ACCOUNT_EMAIL || !e.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY) blockers.push("Google Sheets credentials incomplete");
else notes.push("Google Sheets configured — verify a real test registration lands in the right tab");

if (cfg.registration.mode === "paid" && pre) {
  notes.push(`Payments closed (pre-registration); provider "${cfg.registration.paid!.provider}" is not called. Verify a real provider before turning pre-registration off.`);
} else if (cfg.registration.mode === "paid") {
  const p = cfg.registration.paid!.provider;
  if (p === "mock") blockers.push("Payment provider is the mock (not allowed in production)");
  else if (p === "manual") {
    notes.push("Manual payment: the business verifies each payment and sends access itself");
    if (cfg.registration.paid!.purchaseDesk?.enabled) {
      const accounts = (e.ADMIN_ACCOUNTS ?? "").split(/[;\n]/).map((x) => x.trim().split(":")).filter((x) => x.length >= 3 && /^[A-Za-z0-9_-]{2,32}$/.test(x[0]!) && ["owner", "manager", "viewer"].includes(x[1]!) && x.slice(2).join(":").length >= 12);
      if (!accounts.some((a) => a[1] === "owner")) blockers.push("purchaseDesk enabled but ADMIN_ACCOUNTS has no valid owner (name:owner:password, password ≥ 12 characters)");
      else notes.push(`Purchase desk ON: /admin with ${accounts.length} account(s). Access opens only after an owner approves a payment checked in Grow.`);
      if (!cfg.whatsapp.groupUrl) notes.push("Purchase desk: whatsapp.groupUrl is not set — the personal access page will show the 'pending' text");
    }
    const g = cfg.registration.paid!.growNotify;
    if (g?.enabled) {
      if (!e.GROW_NOTIFY_TOKEN || !/^[A-Za-z0-9]{32,128}$/.test(e.GROW_NOTIFY_TOKEN)) blockers.push("growNotify enabled but GROW_NOTIFY_TOKEN is missing or not 32–128 letters/digits");
      else notes.push("Grow notifications ON (/api/payments/grow/notify/<token>): unsigned → recorded and linked only, never marks paid. Send one real test payment and check the log tab.");
      if (!g.paymentLinkProcessId) notes.push("growNotify.paymentLinkProcessId not set — copy it from the first real notification in the log tab");
      if (e.GROW_API_ENV) notes.push(`Grow API lookup configured (${e.GROW_API_ENV}): results are written to the log tab as information only — never marks paid`);
      if (e.GROW_API_ENV === "sandbox" && e.APP_ENV === "production") blockers.push("GROW_API_ENV=sandbox in production");
    }
  }
  else blockers.push(`Payment provider "${p}" has no verified adapter in this template`);
}
if (cfg.analytics.ga4MeasurementId || cfg.analytics.metaPixelId) notes.push(`Tracking: consentRequired=${cfg.analytics.consentRequired}`);
if (!cfg.meta.siteUrl) notes.push("meta.siteUrl not set");
if (!cfg.deployment.domain) notes.push("deployment.domain not set");
if (cfg.deployment.target === "NOT_YET_DECIDED") notes.push("deployment.target not decided");

console.log(`Profile: ${profile} · client: ${cfg.meta.clientId} · cohort: ${cfg.challenge.cohortId}`);
console.log(blockers.length ? `\nBLOCKERS (${blockers.length}):\n- ${blockers.join("\n- ")}` : "\nNo blockers found.");
if (notes.length) console.log(`\nNotes:\n- ${notes.join("\n- ")}`);
process.exit(blockers.length ? 1 : 0);

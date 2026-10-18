import { z } from "zod";

/**
 * Client configuration schema — the ONLY file that changes per client.
 * Contains public content, branding, schedule and integration switches.
 * NEVER put secrets here (passwords, API keys, webhook secrets): those go in env vars.
 *
 * Copy is stored verbatim: the schema never trims or rewrites strings.
 * Times are local wall-clock strings in Asia/Jerusalem: "YYYY-MM-DDTHH:mm".
 */

const localDateTime = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Use local Asia/Jerusalem time as YYYY-MM-DDTHH:mm");

const nonEmpty = z.string().min(1);
const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Use a 6-digit HEX color like #1a2b3c");
const httpsUrl = z.url({ protocol: /^https$/ });
const internalOrHttpsHref = z.union([httpsUrl, z.string().regex(/^\/[^/]/, "Internal links must start with /")]);
const slug = z.string().regex(/^[a-z0-9][a-z0-9-]{0,62}$/, "Use lowercase letters, digits and dashes");

const imageRef = z.object({
  /** Path under /public (e.g. "/clients/logo.svg") or https URL */
  src: z.union([httpsUrl, z.string().regex(/^\/[^/]/)]),
  alt: z.string(),
});

const legalDoc = z.object({
  /**
   * client_provided   – the client supplied this text/link (ok for production)
   * client_approved   – a draft that the client explicitly approved (ok for production)
   * draft_pending_approval – drafted, NOT approved (production blocker, shown with a draft banner)
   * missing           – nothing yet (production blocker)
   */
  status: z.enum(["client_provided", "client_approved", "draft_pending_approval", "missing"]),
  /** External link to the client's own document. */
  url: httpsUrl.nullable().default(null),
  /** Or inline paragraphs rendered on /privacy or /terms. */
  body: z.array(z.string()).default([]),
  lastUpdated: z.string().nullable().default(null),
});

const fileSource = z.discriminatedUnion("type", [
  /** File stored in ./private-files (never public); served through the server only after unlock. */
  z.object({ type: z.literal("private"), path: z.string().regex(/^[A-Za-z0-9._/-]+$/).refine((p) => !p.split("/").includes(".."), "No .. in paths") }),
  /** External link (e.g. Google Drive). Revealed to the browser only after unlock. */
  z.object({ type: z.literal("external"), url: httpsUrl }),
]);

const dayContent = z.object({
  intro: z.array(z.string()).default([]),
  videos: z.array(z.object({ title: z.string().optional(), url: z.string() })).default([]),
  tasks: z.array(z.string()).default([]),
  files: z.array(z.object({ id: slug, label: nonEmpty, source: fileSource })).default([]),
  buttons: z.array(z.object({ label: nonEmpty, href: internalOrHttpsHref })).default([]),
});

const day = z.object({
  id: slug,
  title: nonEmpty,
  /** Public — visible even while the day is locked. */
  shortDescription: z.string(),
  opensAt: localDateTime,
  /** Private — sent to the browser only after opensAt (server-enforced). */
  content: dayContent,
});

const paidSettings = z.object({
  price: z.number().positive(),
  currency: z.enum(["ILS", "USD", "EUR"]),
  productName: nonEmpty,
  /**
   * "mock"   – local test provider (non-production only)
   * "manual" – external payment link, business verifies manually; no automatic access
   * any other id must be implemented in src/server/payments/providers and verified.
   */
  provider: z.string().min(1),
  /** Required for "manual": the client's own external payment page. */
  manualCheckoutUrl: httpsUrl.nullable().default(null),
});

export const clientConfigSchema = z
  .object({
    meta: z.object({
      configVersion: z.literal(1),
      clientId: slug,
      /** true for template demo data — production blocker. */
      isDemo: z.boolean().default(false),
      /** Canonical public URL once known (no trailing slash). */
      siteUrl: httpsUrl.nullable().default(null),
    }),
    business: z.object({
      name: nonEmpty,
      field: z.string().default(""),
    }),
    challenge: z.object({
      name: nonEmpty,
      cohortId: slug,
      cohortLabel: z.string().default(""),
      /** Worksheet (tab) name for this cohort in the client's Google Sheet. */
      sheetTabName: z.string().min(1).max(100).regex(/^[^\[\]*?/\\:]+$/, "Sheet tab names cannot contain []*?/\\:"),
      timezone: z.literal("Asia/Jerusalem").default("Asia/Jerusalem"),
    }),
    branding: z.object({
      logo: imageRef.nullable().default(null),
      heroImage: imageRef.nullable().default(null),
      colors: z.object({
        primary: hexColor,
        primaryText: hexColor.default("#ffffff"),
        secondary: hexColor,
        background: hexColor.default("#fbfaf7"),
        surface: hexColor.default("#ffffff"),
        text: hexColor.default("#1d1b18"),
        muted: hexColor.default("#6b665e"),
      }),
      /** CSS font-family name, e.g. "Heebo". Loaded from Google Fonts when googleFontsHref is set. */
      fontFamily: z.string().default("Assistant"),
      googleFontsHref: z
        .string()
        .regex(/^https:\/\/fonts\.googleapis\.com\/css2\?/, "Must be a fonts.googleapis.com css2 URL")
        .nullable()
        .default(null),
    }),
    /** Whether landing copy is client-approved or a draft awaiting approval (draft = production blocker). */
    copyStatus: z.enum(["client_approved", "draft_pending_approval"]),
    landing: z.object({
      hero: z.object({
        eyebrow: z.string().optional(),
        title: nonEmpty,
        subtitle: z.string().optional(),
        ctaLabel: nonEmpty,
      }),
      about: z.object({ title: nonEmpty, paragraphs: z.array(z.string()).min(1) }).optional(),
      whoFor: z.object({ title: nonEmpty, items: z.array(z.string()).min(1) }).optional(),
      whatYouGet: z.object({ title: nonEmpty, items: z.array(z.string()).min(1) }).optional(),
      schedule: z.object({ title: nonEmpty, show: z.boolean().default(true) }).optional(),
      host: z
        .object({ title: nonEmpty, name: nonEmpty, paragraphs: z.array(z.string()).min(1), image: imageRef.optional() })
        .optional(),
      faq: z.object({ title: nonEmpty, items: z.array(z.object({ q: nonEmpty, a: nonEmpty })).min(1) }).optional(),
      form: z.object({
        title: nonEmpty,
        note: z.string().optional(),
        submitLabel: nonEmpty,
      }),
      registrationClosed: z.object({ title: nonEmpty, text: z.string() }),
    }),
    registration: z.object({
      mode: z.enum(["free", "paid"]),
      paid: paidSettings.nullable().default(null),
      /** Optional separate consent checkboxes (no extra contact fields). */
      consents: z
        .array(
          z.object({
            id: slug,
            label: nonEmpty,
            required: z.boolean(),
            link: z.object({ label: nonEmpty, href: internalOrHttpsHref }).optional(),
          }),
        )
        .default([]),
    }),
    schedule: z.object({
      registrationClosesAt: localDateTime,
      /** null = portal never closes. */
      portalClosesAt: localDateTime.nullable(),
    }),
    days: z.array(day).min(1),
    thankYou: z.object({
      title: nonEmpty,
      text: z.string(),
      whatsappLabel: nonEmpty,
      portalLabel: nonEmpty,
      passwordLabel: nonEmpty,
      pendingPaymentTitle: nonEmpty,
      pendingPaymentText: z.string(),
      manualPendingTitle: nonEmpty,
      manualPendingText: z.string(),
      paymentFailedTitle: nonEmpty,
      paymentFailedText: z.string(),
    }),
    whatsapp: z.object({
      /** null = not provided yet (production blocker). */
      groupUrl: z
        .string()
        .regex(/^https:\/\/chat\.whatsapp\.com\/[A-Za-z0-9]+$/, "Must be a https://chat.whatsapp.com/... invite link")
        .nullable(),
    }),
    portal: z.object({
      title: nonEmpty,
      intro: z.string().optional(),
      loginTitle: nonEmpty,
      loginText: z.string().optional(),
      closed: z.object({ title: nonEmpty, text: z.string() }),
    }),
    analytics: z.object({
      ga4MeasurementId: z.string().regex(/^G-[A-Z0-9]+$/).nullable().default(null),
      metaPixelId: z.string().regex(/^\d{5,20}$/).nullable().default(null),
      /** When true, tracking tags load only after the visitor accepts. */
      consentRequired: z.boolean().default(true),
      consentText: z.string().default("אנחנו משתמשים בכלי מדידה כדי לשפר את האתר. אפשר לאשר או לדחות."),
    }),
    legal: z.object({
      privacy: legalDoc,
      terms: legalDoc,
      contactEmail: z.email().nullable().default(null),
    }),
    deployment: z.object({
      target: z.enum(["CLIENT_ACCOUNT", "OPERATOR_ACCOUNT", "NOT_YET_DECIDED"]),
      domain: z.string().nullable().default(null),
    }),
  })
  .superRefine((cfg, ctx) => {
    if (cfg.registration.mode === "paid" && !cfg.registration.paid) {
      ctx.addIssue({ code: "custom", path: ["registration", "paid"], message: "Paid mode requires registration.paid settings" });
    }
    if (cfg.registration.mode === "free" && cfg.registration.paid) {
      ctx.addIssue({ code: "custom", path: ["registration", "paid"], message: "Free mode must not define payment settings" });
    }
    if (cfg.registration.paid?.provider === "manual" && !cfg.registration.paid.manualCheckoutUrl) {
      ctx.addIssue({ code: "custom", path: ["registration", "paid", "manualCheckoutUrl"], message: "Manual provider requires manualCheckoutUrl" });
    }
    const ids = new Set<string>();
    cfg.days.forEach((d, i) => {
      if (ids.has(d.id)) ctx.addIssue({ code: "custom", path: ["days", i, "id"], message: `Duplicate day id "${d.id}"` });
      ids.add(d.id);
      const fileIds = new Set<string>();
      d.content.files.forEach((f, j) => {
        if (fileIds.has(f.id)) ctx.addIssue({ code: "custom", path: ["days", i, "content", "files", j, "id"], message: `Duplicate file id "${f.id}"` });
        fileIds.add(f.id);
      });
    });
  });

export type ClientConfigInput = z.input<typeof clientConfigSchema>;
export type ClientConfig = z.output<typeof clientConfigSchema>;

/** Type helper for client.config.ts files. */
export function defineClientConfig(config: ClientConfigInput): ClientConfigInput {
  return config;
}

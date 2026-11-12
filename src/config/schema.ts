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

/** v1.1: interactive exercises. Answers are saved ONLY in the participant's browser (localStorage), never on the server. */
const exerciseBase = { id: slug, title: nonEmpty, intro: z.array(z.string()).default([]) };
const exercisePrompt = z.object({ id: slug, label: nonEmpty, hint: z.string().optional() });
const exercise = z.discriminatedUnion("type", [
  /** Free-text answers, one textarea per question. */
  z.object({ type: z.literal("questions"), ...exerciseBase, questions: z.array(exercisePrompt).min(1) }),
  /** Ordered fields joined into a live preview (e.g. hook → problem → solution → CTA). */
  z.object({ type: z.literal("script"), ...exerciseBase, fields: z.array(exercisePrompt).min(1), previewTitle: nonEmpty }),
  /** Checkboxes. */
  z.object({ type: z.literal("checklist"), ...exerciseBase, items: z.array(z.object({ id: slug, label: nonEmpty })).min(1) }),
]);

/** v1.1: ordered day layout. When omitted, the v1.0 order is used (intro → videos → tasks → files → buttons). */
const dayBlock = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("text"),
    title: z.string().optional(),
    paragraphs: z.array(z.string()).min(1),
    /** "note" = soft box, "quote" = objection/answer style, "teaser" = tomorrow line */
    tone: z.enum(["default", "note", "quote", "teaser"]).default("default"),
  }),
  z.object({
    kind: z.literal("videos"),
    /** Shown when content.videos is empty (e.g. embed not verified yet). */
    placeholder: z.object({ title: nonEmpty, text: z.string() }).optional(),
  }),
  z.object({ kind: z.literal("exercise"), exercise }),
  z.object({ kind: z.literal("tasks"), title: z.string().optional() }),
  z.object({ kind: z.literal("files"), title: z.string().optional() }),
  z.object({ kind: z.literal("buttons") }),
]);

const dayContent = z.object({
  intro: z.array(z.string()).default([]),
  videos: z.array(z.object({ title: z.string().optional(), url: z.string() })).default([]),
  tasks: z.array(z.string()).default([]),
  files: z.array(z.object({ id: slug, label: nonEmpty, source: fileSource })).default([]),
  buttons: z.array(z.object({ label: nonEmpty, href: internalOrHttpsHref })).default([]),
  /** v1.1 optional ordered layout (see dayBlock). */
  blocks: z.array(dayBlock).optional(),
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
  /**
   * v1.5 — Grow fixed payment link ("manual" provider only): receive Grow's server notification
   * ("קישור לעדכון מערכות מידע (שרת)") at /api/payments/grow/notify/<GROW_NOTIFY_TOKEN>.
   * The notification is NOT signed, so it is recorded and linked to the registration for the business
   * to confirm — it never marks a row as paid and never grants access.
   */
  growNotify: z
    .object({
      enabled: z.boolean().default(false),
      /** Grow `paymentLinkProcessId` of the client's fixed link. When set, notifications for any other link are not linked to registrations. */
      paymentLinkProcessId: z.string().regex(/^\d+$/).nullable().default(null),
      /**
       * Automatic approval of a Grow notification that passes EVERY check: valid secret URL, source IP published by Grow
       * (read from Vercel-set headers only), status paid, exact price, the pinned paymentLinkProcessId, one unambiguous
       * pending registration (phone), first time this transaction is seen. The notification is NOT signed: this is not
       * cryptographic proof of payment. Anything else stays blocked for a person. Requires paymentLinkProcessId and purchaseDesk. Default false.
       */
      autoApprove: z.boolean().default(false),
    })
    .nullable()
    .default(null),
  /**
   * v1.6 — purchase desk ("manual" provider only): admin dashboard at /admin (accounts in ADMIN_ACCOUNTS),
   * append-only action ledger in the sheet, manual approval after checking the payment in the provider's
   * own dashboard, and a personal access page (/access/<token>) that opens ONLY after that approval.
   * A provider notification (e.g. Grow) is never proof of payment and never opens access by itself.
   */
  purchaseDesk: z
    .object({
      enabled: z.boolean().default(false),
      /**
       * WhatsApp/SMS welcome message the admin copies after approval. Placeholders: {name} (first name),
       * {link} (the buyer's personal access page). A default Hebrew text is used when null.
       */
      welcomeMessage: z.string().nullable().default(null),
    })
    .nullable()
    .default(null),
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
    /**
     * v1.3: false = this challenge has no participant portal (e.g. a live Zoom challenge run through WhatsApp).
     * /portal and every /api/portal/* route return 404, the thank-you page shows no portal link or password,
     * and PORTAL_PASSWORD is not needed. Default true (v1.2 behaviour, unchanged).
     */
    portalEnabled: z.boolean().default(true),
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
        /** v1.1 optional field copy and messages. */
        fields: z
          .object({
            fullName: z.object({ label: z.string().optional(), placeholder: z.string().optional() }).optional(),
            phone: z.object({ label: z.string().optional(), placeholder: z.string().optional() }).optional(),
            email: z.object({ label: z.string().optional(), placeholder: z.string().optional() }).optional(),
          })
          .optional(),
        messages: z
          .object({
            submitting: z.string().optional(),
            success: z.string().optional(),
            genericError: z.string().optional(),
            phoneInvalid: z.string().optional(),
            emailInvalid: z.string().optional(),
          })
          .optional(),
      }),
      registrationClosed: z.object({ title: nonEmpty, text: z.string() }),
    }),
    registration: z.object({
      mode: z.enum(["free", "paid"]),
      paid: paidSettings.nullable().default(null),
      /**
       * v1.4: pre-registration (waitlist) before the challenge opens for sale/registration.
       * enabled = the form collects leads only: rows are saved with payment_status "pre_registered",
       * no payment provider is called (checkout, mock and webhooks are closed), the portal is closed
       * (same as portalEnabled: false) and the thank-you page shows only thankYouTitle/thankYouText —
       * never portal or password, and no WhatsApp unless preRegistration.showWhatsapp is true (v1.6). The form ignores schedule.registrationClosesAt while enabled.
       * Turn it off to open the real registration; pre_registered rows stay in the sheet.
       */
      preRegistration: z
        .object({
          enabled: z.boolean(),
          thankYouTitle: nonEmpty,
          thankYouText: z.string(),
          /**
           * v1.6 (opt-in): also show the WhatsApp group button (whatsapp.groupUrl + thankYou.whatsappLabel)
           * on the pre-registration thank-you page. Portal, password and payments stay closed. Default false
           * keeps the v1.4 behaviour byte-for-byte (no WhatsApp anywhere in pre-registration).
           */
          showWhatsapp: z.boolean().default(false),
        })
        .nullable()
        .default(null),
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
      /**
       * v1.1: false = dates are placeholders not yet approved by the client. Unlocks are still enforced
       * by opensAt on the server, but no concrete date/time is shown anywhere public. Production blocker.
       */
      datesConfirmed: z.boolean().default(true),
      registrationClosesAt: localDateTime,
      /** null = portal never closes. */
      portalClosesAt: localDateTime.nullable(),
    }),
    days: z.array(day).min(1),
    thankYou: z.object({
      title: nonEmpty,
      text: z.string(),
      whatsappLabel: nonEmpty,
      /** Required when portalEnabled (default); unused and optional when portalEnabled: false. */
      portalLabel: nonEmpty.optional(),
      passwordLabel: nonEmpty.optional(),
      pendingPaymentTitle: nonEmpty,
      pendingPaymentText: z.string(),
      manualPendingTitle: nonEmpty,
      manualPendingText: z.string(),
      paymentFailedTitle: nonEmpty,
      paymentFailedText: z.string(),
      /** v1.1 optional copy. */
      whatsappText: z.string().optional(),
      /**
       * @deprecated since v1.1.2 — IGNORED. Telling a visitor that an email is already registered lets anyone
       * check whether an address signed up. Kept only so v1.1.0/v1.1.1 configs still type-check.
       */
      alreadyRegisteredText: z.string().optional(),
      /** Shown instead of the setup error while whatsapp.groupUrl is null. */
      whatsappPendingText: z.string().optional(),
      portalText: z.string().optional(),
      nextStep: z.object({ title: nonEmpty, text: z.string() }).optional(),
      signoff: z.string().optional(),
    }),
    whatsapp: z.object({
      /** null = not provided yet (production blocker). */
      groupUrl: z
        .string()
        // v1.3: optional share parameters (?s=…&p=…) as WhatsApp generates them; letters, digits, = & _ . - only.
        .regex(/^https:\/\/chat\.whatsapp\.com\/[A-Za-z0-9]+(\?[A-Za-z0-9_.\-]+=[A-Za-z0-9_.\-]*(&[A-Za-z0-9_.\-]+=[A-Za-z0-9_.\-]*)*)?$/, "Must be a https://chat.whatsapp.com/... invite link")
        .nullable(),
    }),
    portal: z.object({
      title: nonEmpty,
      intro: z.string().optional(),
      loginTitle: nonEmpty,
      loginText: z.string().optional(),
      closed: z.object({ title: nonEmpty, text: z.string() }),
      /** v1.1: shown above every interactive exercise. Must state that answers stay on this device only. */
      localSaveNotice: z
        .string()
        .default(
          "התשובות נשמרות רק בדפדפן הזה, במכשיר הזה. הן לא נשלחות לשרת ואף אחד אחר לא רואה אותן — אבל הן גם לא יופיעו במכשיר או בדפדפן אחר, ויימחקו אם ינוקו נתוני הגלישה. במחשב משותף, מי שמשתמש באותו דפדפן יוכל לראות אותן. מומלץ להוריד עותק.",
        ),
      /**
       * v1.2: day accordion. Omitted or enabled:false → v1.1 layout (every open day fully expanded).
       * Only days that already unlocked can open; locked days stay closed cards without content.
       */
      accordion: z
        .object({
          enabled: z.boolean().default(false),
          /** Which open day starts expanded until the participant chooses otherwise. */
          openByDefault: z.enum(["latest-open", "none", "all-open"]).default("latest-open"),
        })
        .optional(),
      /**
       * v1.2: personal progress, saved ONLY in this browser (per client + cohort). Omitted → no button, no meter.
       * Counts only days the participant marked done by hand (never video views or visits).
       */
      progress: z
        .object({
          /** "סיימתי את המשימה" button at the end of every open day (mark + undo). */
          completion: z.boolean().default(false),
          /** "X מתוך Y ימים הושלמו" meter at the top of the portal. Requires completion. */
          meter: z.boolean().default(false),
          labels: z
            .object({
              done: nonEmpty.default("סיימתי את המשימה"),
              undo: nonEmpty.default("ביטול הסימון"),
              doneState: nonEmpty.default("הושלם"),
              /** {x} and {y} are replaced with numbers. */
              meter: nonEmpty.default("{x} מתוך {y} ימים הושלמו"),
              reset: nonEmpty.default("איפוס ההתקדמות"),
              resetConfirm: nonEmpty.default("לאפס את כל הסימונים במכשיר הזה?"),
              resetYes: nonEmpty.default("כן, לאפס"),
              resetNo: nonEmpty.default("ביטול"),
              notice: nonEmpty.default("ההתקדמות נשמרת רק בדפדפן הזה, במכשיר הזה."),
              unavailable: nonEmpty.default("הדפדפן לא מאפשר שמירה, ולכן הסימונים יישמרו רק עד סגירת הדף."),
            })
            .default({
              done: "סיימתי את המשימה",
              undo: "ביטול הסימון",
              doneState: "הושלם",
              meter: "{x} מתוך {y} ימים הושלמו",
              reset: "איפוס ההתקדמות",
              resetConfirm: "לאפס את כל הסימונים במכשיר הזה?",
              resetYes: "כן, לאפס",
              resetNo: "ביטול",
              notice: "ההתקדמות נשמרת רק בדפדפן הזה, במכשיר הזה.",
              unavailable: "הדפדפן לא מאפשר שמירה, ולכן הסימונים יישמרו רק עד סגירת הדף.",
            }),
        })
        .optional(),
    }),
    /**
     * v1.6 — email notifications to the BUSINESS (never to participants), sent server-side after the sheet write
     * succeeded. Requires RESEND_API_KEY + NOTIFY_FROM (a sender on a domain verified in Resend). null = off.
     */
    notifications: z
      .object({
        /** One email per NEW registration (pre-registration, or a purchase registration before payment is verified). */
        registrationEmail: z
          .object({ enabled: z.boolean().default(false), to: z.array(z.email()).min(1).max(5), subject: z.string().max(150).nullable().default(null) })
          .nullable()
          .default(null),
        /** Prepared for later: one email after an owner approved a payment in the purchase desk. Keep disabled until wanted. */
        paymentApprovedEmail: z
          .object({ enabled: z.boolean().default(false), to: z.array(z.email()).min(1).max(5), subject: z.string().max(150).nullable().default(null) })
          .nullable()
          .default(null),
      })
      .nullable()
      .default(null),
    analytics: z.object({
      ga4MeasurementId: z.string().regex(/^G-[A-Z0-9]+$/).nullable().default(null),
      metaPixelId: z.string().regex(/^\d{5,20}$/).nullable().default(null),
      /** When true, tracking tags load only after the visitor accepts. */
      consentRequired: z.boolean().default(true),
      consentText: z.string().default("אנחנו משתמשים בכלי מדידה כדי לשפר את האתר. אפשר לאשר או לדחות."),
      /**
       * v1.5.1: send InitiateCheckout (Meta) / begin_checkout (GA4) when the server has saved a PAID registration and
       * the visitor is about to be redirected to the payment page. Never in pre-registration or free mode (no
       * checkout happens there). Off by default so existing sites are unchanged.
       */
      initiateCheckout: z.boolean().default(false),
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
    if (cfg.portalEnabled) {
      for (const k of ["portalLabel", "passwordLabel"] as const) {
        if (!cfg.thankYou[k]) ctx.addIssue({ code: "custom", path: ["thankYou", k], message: `thankYou.${k} is required while the portal is enabled` });
      }
    }
    if (cfg.registration.mode === "paid" && !cfg.registration.paid) {
      ctx.addIssue({ code: "custom", path: ["registration", "paid"], message: "Paid mode requires registration.paid settings" });
    }
    if (cfg.registration.mode === "free" && cfg.registration.paid) {
      ctx.addIssue({ code: "custom", path: ["registration", "paid"], message: "Free mode must not define payment settings" });
    }
    if (cfg.registration.paid?.purchaseDesk?.enabled && cfg.registration.paid.provider !== "manual") {
      ctx.addIssue({ code: "custom", path: ["registration", "paid", "purchaseDesk"], message: "purchaseDesk is only for the \"manual\" provider" });
    }
    const wm = cfg.registration.paid?.purchaseDesk?.welcomeMessage;
    if (wm && !wm.includes("{link}")) {
      ctx.addIssue({ code: "custom", path: ["registration", "paid", "purchaseDesk", "welcomeMessage"], message: "welcomeMessage must contain {link}" });
    }
    if (cfg.registration.paid?.growNotify?.enabled && cfg.registration.paid.provider !== "manual") {
      ctx.addIssue({ code: "custom", path: ["registration", "paid", "growNotify"], message: "growNotify is only for the \"manual\" provider (Grow fixed payment link)" });
    }
    if (cfg.registration.paid?.growNotify?.autoApprove && (!cfg.registration.paid.growNotify.paymentLinkProcessId || !cfg.registration.paid.purchaseDesk?.enabled || !cfg.registration.paid.growNotify.enabled)) {
      ctx.addIssue({ code: "custom", path: ["registration", "paid", "growNotify", "autoApprove"], message: "autoApprove requires growNotify.enabled, growNotify.paymentLinkProcessId and purchaseDesk.enabled" });
    }
    if (cfg.registration.paid?.provider === "manual" && !cfg.registration.paid.manualCheckoutUrl) {
      ctx.addIssue({ code: "custom", path: ["registration", "paid", "manualCheckoutUrl"], message: "Manual provider requires manualCheckoutUrl" });
    }
    if (cfg.portal.progress?.meter && !cfg.portal.progress.completion) {
      ctx.addIssue({ code: "custom", path: ["portal", "progress", "meter"], message: "progress.meter requires progress.completion (the meter counts days marked done by hand)" });
    }
    const ids = new Set<string>();
    cfg.days.forEach((d, i) => {
      if (ids.has(d.id)) ctx.addIssue({ code: "custom", path: ["days", i, "id"], message: `Duplicate day id "${d.id}"` });
      ids.add(d.id);
      const blocks = d.content.blocks;
      if (blocks) {
        const kinds = new Set(blocks.map((b) => b.kind));
        const need: [keyof typeof d.content, string][] = [["videos", "videos"], ["tasks", "tasks"], ["files", "files"], ["buttons", "buttons"]];
        for (const [field, kind] of need) {
          const v = d.content[field];
          if (Array.isArray(v) && v.length > 0 && !kinds.has(kind as never)) {
            ctx.addIssue({ code: "custom", path: ["days", i, "content", "blocks"], message: `content.${field} is set but blocks has no "${kind}" block, so it would never be shown` });
          }
        }
        if (d.content.intro.length > 0) {
          ctx.addIssue({ code: "custom", path: ["days", i, "content", "intro"], message: "With blocks, put intro paragraphs in a text block instead" });
        }
        const exIds = new Set<string>();
        blocks.forEach((b, j) => {
          if (b.kind !== "exercise") return;
          if (exIds.has(b.exercise.id)) ctx.addIssue({ code: "custom", path: ["days", i, "content", "blocks", j], message: `Duplicate exercise id "${b.exercise.id}"` });
          exIds.add(b.exercise.id);
        });
      }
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

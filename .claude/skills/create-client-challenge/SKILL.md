---
name: create-client-challenge
description: Build a new client's challenge site end-to-end from the latest Challenge Factory template tag, up to a protected, tested Vercel Preview. Use when Or writes "בונים אתגר חדש", "CREATE_CLIENT_CHALLENGE", "/create-client-challenge" or asks to set up a new client challenge with attached materials.
---

# CREATE_CLIENT_CHALLENGE — new client → protected Preview, in one run

Read first (all in this repo): `ops/AUTONOMY_POLICY.md` (what is automatic, what needs Or, what is forbidden),
`ops/KNOWLEDGE_BASE.md` (decisions, lessons), `ops/CLIENT_REGISTRY.md` (existing sites — never touch them),
`CLIENT_INTAKE.md`, `client/README.md`, `MASTER_PROMPT.md` (CREATE_CLIENT_SITE), `DEPLOY.md`.

**Mode:** work continuously. Do not stop to report progress or to re-confirm decisions listed in
AUTONOMY_POLICY §א. Keep a task list. Collect blockers in one list. Stop only for §ו stop conditions.

## Phase 0 — Preflight (silent, ~2 min)
1. `scripts/latest-tag.sh` → `TAG`. Record `main` SHA and the full tag list of the template
   (`git ls-remote --heads --tags origin`). Re-check both before any template-repo write; stop if changed.
2. Inventory tools: GitHub (can I create a repo? push?), Vercel MCP (team `or-6002`), Google Drive connector,
   browser. Note each missing capability as a blocker for Or — do not work around it.
3. Read `ops/CLIENT_REGISTRY.md`. If the client already exists → this is NEW_COHORT/UPDATE, not this skill.

## Phase 1 — Intake (read everything, infer, ask once)
1. Read every attached file and link (Drive docs, PDFs, transcripts, screenshots, existing pages).
2. Fill an internal intake map against `CLIENT_INTAKE.md` fields, each value tagged
   `source: <file/quote>` | `inferred: <reason>` | `demo` | `missing`.
3. Inference rules: clientId = latin kebab of the business/person name; cohortId = `YYYY-MM` of the first
   stated start date, else `pilot`; colors/fonts from supplied brand assets or the client's live page
   (measure, as in Tamar's brand audit); day count/titles from the materials.
   **Never infer:** dates, prices, results, testimonials, credentials, guarantees, legal approval.
4. Ask Or **one** message, only for items in AUTONOMY_POLICY §ה column 1 that cannot be inferred, plus the
   GitHub/Google actions only he can do (create empty private repo `<clientId>-challenge` if no tool can;
   create SA `sheets-<clientId>` + key → paste in Vercel; choose `PORTAL_PASSWORD`).
   Put the Or-only actions in the same message so they run in parallel with the build.
   If Or is not present: take the most reasonable reading, state it at the top of the report, continue.

## Phase 2 — Build (client layer only)
1. `scripts/bootstrap-client.sh <clientId> /home/claude` (or the working parent). Never clone a branch,
   the pilot or another client.
2. `client.config.ts` from `config/demos/demo-free.config.ts` (or `demo-manual` for paid):
   - `meta.isDemo: true` while any demo value is present; `schedule.datesConfirmed: false` unless dates are confirmed.
   - `copyStatus: "client_approved"` only if Or/the intake says so; otherwise `draft_pending_approval`.
   - v1.2 defaults ON: `portal.accordion: { enabled: true }`, `portal.progress: { completion: true, meter: true }`
     unless the intake says "לא".
   - Paid without provider: `provider: "mock"` (Preview only; production blocks it automatically).
   - Editorial notes for the client go in code comments, never in participant-facing text.
3. Landing `client/landing/`: a page designed for THIS client — own section order, copy (`copy.ts`, approved
   copy verbatim), CSS module, conversion strategy. Follow `client/README.md` contract. Use the
   `frontend-design` skill for direction. Images only from `public/<clientId>/`, pre-cropped, unaltered.
   If CommuniPass's 12-part registration-page structure is supplied, use it.
4. Shared pages: `client/theme.css` only. Portal days from materials; videos YouTube/Vimeo only; missing
   videos → `videos` block placeholder.
5. Commit on `main`: `<clientId>: client site from challenge-factory-template <TAG>` + what is demo/draft.

## Phase 3 — Local gate (fix until green)
`scripts/local-gate.sh` from the client repo. Fix failures in the client layer only. If a failure is in shared
code → do not patch it; record a one-line template issue in the report and continue with what is possible.
Also take mobile (Pixel 7 / 360px) and desktop screenshots of `/`, `/thank-you`, `/portal` with Playwright
and look at them. Fix visual problems before deploying.

## Phase 4 — Remote setup (protected from the first second)
Order matters — protection and the production block must exist **before** any Git link or deployment.
1. GitHub: repo `orharutz-png/<clientId>-challenge`, **private** (verify visibility). `git remote add origin …`;
   push `main` and `preview`.
2. Vercel — ONE `create_project` call (team `or-6002`) with:
   `name: <clientId>-challenge`, `framework: nextjs`,
   `ssoProtection: { deploymentType: "all" }`,
   `commandForIgnoringBuildStep: '[ "$VERCEL_ENV" = "production" ]'`,
   `environmentVariables`: non-secret only, all `target: ["preview"]`:
   `APP_ENV=preview`, `CONFIG_PROFILE=client`, `SHEETS_MODE=google` (or `mock` until the SA exists),
   `GOOGLE_SHEETS_SPREADSHEET_ID`, `GOOGLE_SERVICE_ACCOUNT_EMAIL`, `MOCK_PAYMENT_WEBHOOK_SECRET` (paid+mock only).
   Then `get_project` and assert `ssoProtection.deploymentType == "all"` and env targets = preview only
   (`filter_project_envs`, `hiddenProductionEnvCount == 0`). Only then link the Git repo
   (`gitRepository` / dashboard Connect — if the GitHub App lacks access, that is an Or action).
   Any deployment with `target: production` must end CANCELED — verify; if it built, STOP (§ו).
3. Google: when Or has created the SA — create the Sheet "<business> – הרשמות אתגר '<challenge>'" in Or's Drive,
   share with the SA email as **Editor only**, set the two non-secret env vars. Never touch other tabs/sheets.
4. Secrets: `PORTAL_PASSWORD` and `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY` → Or pastes in Vercel (Preview only, Sensitive).
   `SESSION_SECRET` → only via a pipe that never shows the value (AUTONOMY_POLICY §ב.7), else Or.
5. Deploy: push to `preview`. Never "Redeploy" from the env-change toast; never `--prod`; never Promote.

## Phase 5 — Live Preview checks
Preview URL: `https://<clientId>-challenge-git-preview-or-6002.vercel.app`.
1. Logged out (WebFetch or `scripts/check-protection.sh`): every path → Vercel login, never 200.
   Also the production URL `https://<clientId>-challenge-or-6002.vercel.app` → login or 404 DEPLOYMENT_NOT_FOUND.
2. Logged in (Or's browser session via Claude in Chrome, if available): landing renders, register with
   `preview-test-1@example.com` → thank-you; same email in other casing + other name/phone → same thank-you;
   check the Sheet tab has exactly one row (read via Drive). Locked days show no content; `/api/portal/days`
   without session → 401. Mobile: Playwright on the same commit (Chrome window resize is often blocked).
3. Portal login with the real password = Or (list what to look at: days, accordion, done button, meter).
4. Runtime errors: `get_runtime_errors` / build logs for the Preview deployment.

## Phase 6 — Report (Hebrew, short — MASTER_PROMPT report format) + bookkeeping
- **מצב**, **קישור Preview** (only if verified), **מה נבדק** (commands + live checks with results),
  **ערכי דמו וטיוטות** (exact list), **פעולות של אור** (numbered, one line each),
  **חוסמי פרסום** (`check:readiness` output), **שורות בדיקה לניקוי בגיליון**.
- Add the client row to `ops/CLIENT_REGISTRY.md` on a branch of the template repo (`ops/registry-<clientId>`),
  push the branch; merging to `main` is Or's call.
- Never claim Production, payment, or a passing test that was not actually run.

## Never (summary — full list in AUTONOMY_POLICY §ד)
Production / domain / loosening protection · secrets in chat, files, commits or tool parameters ·
edits outside the client layer · touching existing client sites or the shared template · invented facts ·
bypassing a permission prompt or classifier block.

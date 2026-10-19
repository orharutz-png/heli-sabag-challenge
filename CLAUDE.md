# Project rules - Challenge Factory

## Mission
Create a reusable, production-oriented code template for one independent challenge website per client. Never regenerate a bespoke website from scratch if the base template exists.

## Default architecture
- Prefer Next.js + TypeScript, RTL-first Hebrew UI, and typed/config-validated client settings.
- Keep content and theme in a single validated client configuration file.
- Keep account-specific secrets in server-side environment variables only.
- No CMS, client admin panel, participant accounts, built-in payment processing, or automated welcome emails.
- One shared portal password; authenticate on server and create a secure session.
- All day unlocks and access closures must be server-enforced with timezone Asia/Jerusalem.
- Never send future-day private payloads or video URLs to the browser before unlock.
- Google Sheets is per client, with one separate worksheet per cohort. Never erase prior cohorts.
- Support optional GA4 and Meta Pixel without hard-failing when not configured.

## Payments
- Free: successful server-side registration -> authorized thank-you page.
- Paid: capture lead before checkout; verify payment server-to-server before providing access.
- Manual provider fallback: mark pending, show waiting state, business manually verifies and sends credentials.
- Do not pretend an arbitrary payment URL has webhook support. Mark unsupported providers as setup blockers for automatic mode.
- Enforce unique registration/payment identifiers and idempotency.

## Copy and branding
- Preserve user-approved text verbatim unless explicitly asked to edit.
- Draft missing sections only, using supplied facts. No invented results, testimonials or guarantees.
- Reuse the tested shared pages (thank-you, portal, legal) and platform; the landing page is custom per client in `client/landing/`.
- Every new client must have its own project/deployment, secrets and Sheet.

## Template v1 (stable base) — shared platform + client layer (v1.1+)
- The base is `challenge-factory-template` at its latest v1.x tag. A new client is ALWAYS cloned from it — never from `challenge-pilot`, another client's repo or a local copy.
- The template is shared INFRASTRUCTURE, not a fixed landing page. Every client gets its own landing page: unique copy, section structure, visual design, layout and conversion strategy, built in the client layer.
- In a client repo, change only: `client.config.ts`, `client/**` (the landing page in `client/landing/`, optional `client/theme.css`), `public/<clientId>/` and `private-files/<clientId>/`. Check with `npm run check:scope`.
- Shared and versioned centrally (never edited in a client repo): registration, Sheets, thank-you, portal, unlocks, sessions, exercises/progress, analytics, legal pages, security. A missing reusable capability = template change: make it here, test it, tag a new version.
- Client landing rules: import the template only via `@/platform` / `@/platform/client` (lint-enforced); render `<Registration />` once; all CTAs → `#register`; pass `tests/e2e/client.contract.spec.ts`. See `client/README.md`.
- Do not force a client's content into another client's page structure or the default layout. The default `client/landing` is only a fallback/demo.
- Each client gets its own private repo, Vercel project, fresh secrets (portal password, session secret), Google service account and Sheet.

## Operational rules
- Read MASTER_PROMPT.md, TECH_SPEC.md and QA_CHECKLIST.md before significant changes.
- Do not ask repetitive questions. Ask only about critical missing inputs that prevent the requested action.
- Never announce deployment, payment verification, integration, or passing tests without actually performing and verifying it.
- Never publish to production, move domains or transfer ownership without explicit user approval.
- After every change run typecheck, lint and applicable tests. Report test failures honestly.
- Keep `.env.example`, SETUP.md and DEPLOY.md current and safe to share.

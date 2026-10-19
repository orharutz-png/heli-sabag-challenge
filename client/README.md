# Client layer (`client/`)

The only code a client repo may change. Everything else (registration, Sheets, portal, unlocks,
sessions, analytics, exercises, security) is shared platform code, versioned in the template.

| Path | Purpose |
|---|---|
| `client/landing/index.tsx` | The landing page (`CONFIG_PROFILE=client`). Template default re-exports the platform `DefaultLanding`. A client replaces it entirely: own sections, copy, design, conversion strategy. Demo profiles always render `DefaultLanding`, so platform tests never depend on a client design. |
| `client/landing/*.module.css` | Scoped styles for the landing (CSS Modules). |
| `client/landing/*` | Any extra components/copy files the landing needs. |
| `client/theme.css` | Optional global touches for the shared pages. |

## Contract (checked by lint + `tests/e2e/client.contract.spec.ts`)
1. `client/landing/index.tsx` default-exports a component receiving `LandingProps` (public data only).
2. It renders `<Registration />` exactly once. Every CTA points to `#register` (use `CtaLink` / `StickyCta`).
3. Imports from the template only through `@/platform` (server components) or `@/platform/client`
   (client components). No `@/server/*`, no `client.config`, no Node APIs, no secrets, no fetch to private APIs.
4. Exactly one `<h1>`, Hebrew RTL, no horizontal scroll on mobile.
5. No invented facts, results, testimonials, countdowns or scarcity. No dates when `schedule.datesConfirmed` is false.
6. Images from `public/<clientId>/` only.

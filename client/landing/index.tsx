/**
 * CLIENT LAYER — the landing page.
 *
 * Template default: the standard layout. A client repo REPLACES this file (and may add components,
 * copy files and *.module.css next to it) with its own landing — its own structure, copy, layout and
 * design — as long as it:
 *   - default-exports a component that receives LandingProps,
 *   - renders <Registration /> exactly once (all CTAs point to #register),
 *   - imports from the template only via "@/platform" (enforced by ESLint),
 *   - passes the landing contract tests (tests/e2e/client.contract.spec.ts).
 */
export { DefaultLanding as default } from "@/platform";

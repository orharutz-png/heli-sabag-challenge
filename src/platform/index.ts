/**
 * Challenge Factory platform API for the client layer (client/**).
 * This is the ONLY module client code may import from the template (enforced by ESLint).
 * Everything here is versioned with the template; breaking changes => new major version.
 */
export type { LandingProps, PublicDay } from "./types";
export { Registration } from "./Registration";
export { CtaLink, StickyCta } from "./Cta";
export { DefaultLanding } from "./DefaultLanding";
export { formatHebrewDate, formatHebrewDateTime } from "@/lib/time";

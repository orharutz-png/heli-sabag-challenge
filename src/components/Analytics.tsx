"use client";

import { useEffect, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";

type Props = { ga4Id: string | null; pixelId: string | null; consentRequired: boolean; consentText: string };
type QueuedEvent = { name: "registration" | "lead" | "purchase" | "initiate_checkout"; params: Record<string, string | number> };

/**
 * v1.5.1: pages where no tag ever loads — the admin desk, personal access pages (token in the URL) and the
 * test checkout (registration id in the URL).
 */
const NO_TAGS_PATH = /^\/(admin|access|mock-checkout)(\/|$)/;
/** v1.5.1: the only query parameters tags may see. Anything else (e.g. what a payment page appends on return) is removed first. */
const ALLOWED_QUERY = /^(utm_(source|medium|campaign|content|term|id)|fbclid|gclid|gbraid|wbraid|ttclid|msclkid)$/;
type W = Window & {
  __cfq?: QueuedEvent[];
  __cfReady?: boolean;
  __cfFlush?: () => void;
  gtag?: (...a: unknown[]) => void;
  dataLayer?: unknown[];
  fbq?: ((...a: unknown[]) => void) & { queue?: unknown[]; callMethod?: unknown; loaded?: boolean; version?: string; push?: unknown };
};

const KEY = "cf_consent";
/**
 * v1.6.1: when the browser blocks storage (some in-app browsers / privacy settings), the visitor's choice is kept in
 * memory for this page view. Before, "אישור" did nothing there: the banner never closed and no tag could start.
 */
let memChoice: string | null = null;
const read = () => {
  try {
    const v = localStorage.getItem(KEY);
    if (v) return v;
  } catch {
    /* storage unavailable */
  }
  return memChoice;
};
const write = (v: string) => {
  memChoice = v;
  try {
    localStorage.setItem(KEY, v);
  } catch {
    /* storage unavailable — choice applies to this page view only */
  }
};

function loadScript(src: string) {
  const s = document.createElement("script");
  s.async = true;
  s.src = src;
  document.head.appendChild(s);
}

/** v1.5.1: an event id is sent at most once per browser (localStorage, sessionStorage as fallback; v1.6.1: memory as last resort). */
const sentKey = (e: QueuedEvent) => `cf_ev:v1:${e.name}:${e.params.id}`;
const sentMem = new Set<string>();
function alreadySent(e: QueuedEvent) {
  if (sentMem.has(sentKey(e))) return true;
  for (const s of [() => localStorage, () => sessionStorage]) {
    try {
      if (s().getItem(sentKey(e))) return true;
    } catch {
      /* storage unavailable */
    }
  }
  return false;
}
function markSent(e: QueuedEvent) {
  sentMem.add(sentKey(e));
  for (const s of [() => localStorage, () => sessionStorage]) {
    try {
      s().setItem(sentKey(e), "1");
    } catch {
      /* storage unavailable */
    }
  }
}

/** v1.5.1: strip every query parameter except UTM / click ids before any tag reads the page URL. */
function sanitizeUrl() {
  try {
    const u = new URL(window.location.href);
    let changed = false;
    for (const k of [...u.searchParams.keys()]) {
      if (!ALLOWED_QUERY.test(k)) {
        u.searchParams.delete(k);
        changed = true;
      }
    }
    if (changed) window.history.replaceState(window.history.state, "", u.pathname + (u.searchParams.toString() ? `?${u.searchParams}` : "") + u.hash);
  } catch {
    /* ignore */
  }
}

function send(w: W, e: QueuedEvent) {
  if (alreadySent(e)) return;
  markSent(e);
  const p = e.params;
  if (w.gtag) {
    if (e.name === "registration") w.gtag("event", "sign_up");
    if (e.name === "lead") w.gtag("event", "generate_lead");
    if (e.name === "purchase") w.gtag("event", "purchase", { transaction_id: p.id, value: p.value, currency: p.currency });
    if (e.name === "initiate_checkout") w.gtag("event", "begin_checkout", { value: p.value, currency: p.currency });
  }
  if (w.fbq) {
    if (e.name === "registration") w.fbq("track", "CompleteRegistration", {}, { eventID: p.id });
    if (e.name === "lead") w.fbq("track", "Lead", {}, { eventID: p.id });
    if (e.name === "purchase") w.fbq("track", "Purchase", { value: p.value, currency: p.currency }, { eventID: p.id });
    if (e.name === "initiate_checkout") w.fbq("track", "InitiateCheckout", { value: p.value, currency: p.currency }, { eventID: p.id });
  }
}

function startTags(ga4Id: string | null, pixelId: string | null) {
  const w = window as W;
  if (w.__cfReady) return;
  sanitizeUrl();
  if (ga4Id) {
    w.dataLayer = w.dataLayer || [];
    w.gtag = function gtag() {
      // eslint-disable-next-line prefer-rest-params
      w.dataLayer!.push(arguments);
    };
    w.gtag("js", new Date());
    w.gtag("config", ga4Id);
    loadScript(`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(ga4Id)}`);
  }
  if (pixelId) {
    const fbq = function (...args: unknown[]) {
      const f = fbq as unknown as { callMethod?: (...a: unknown[]) => void; queue: unknown[] };
      if (f.callMethod) f.callMethod(...args);
      else f.queue.push(args);
    } as W["fbq"] & { queue: unknown[] };
    fbq!.queue = [];
    fbq!.loaded = true;
    fbq!.version = "2.0";
    w.fbq = fbq;
    loadScript("https://connect.facebook.net/en_US/fbevents.js");
    // v1.5.1: no automatic event detection (button texts, page metadata). Events are only the ones this site sends.
    w.fbq!("set", "autoConfig", false, pixelId);
    w.fbq!("init", pixelId);
    w.fbq!("track", "PageView");
  }
  w.__cfReady = true;
  w.__cfFlush = () => {
    const q = w.__cfq ?? [];
    w.__cfq = [];
    q.forEach((e) => send(w, e));
  };
  w.__cfFlush();
}

const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
function choose(v: "granted" | "denied") {
  write(v);
  listeners.forEach((fn) => fn());
}

/** Optional GA4 / Meta Pixel. Nothing loads if no IDs are configured, or before consent when required. */
export function Analytics({ ga4Id, pixelId, consentRequired, consentText }: Props) {
  const path = usePathname() ?? "";
  const enabled = Boolean(ga4Id || pixelId) && !NO_TAGS_PATH.test(path);
  // "ssr" on the server; the stored choice (or null) in the browser.
  const choice = useSyncExternalStore(subscribe, () => read() ?? "none", () => "ssr");

  useEffect(() => {
    if (enabled && (!consentRequired || choice === "granted")) startTags(ga4Id, pixelId);
  }, [enabled, consentRequired, choice, ga4Id, pixelId]);

  if (!enabled || !consentRequired || choice !== "none") return null;
  return (
    <div className="consent" role="dialog" aria-label="הסכמה לכלי מדידה">
      <p>
        {consentText} <a href="/privacy">מדיניות הפרטיות</a>
      </p>
      <div className="btn-row">
        <button className="btn btn-primary" onClick={() => choose("granted")}>אישור</button>
        <button className="btn btn-secondary" onClick={() => choose("denied")}>דחייה</button>
      </div>
    </div>
  );
}

/**
 * v1.5.1: on the privacy page — lets a visitor withdraw (or give) consent at any time. Withdrawing stores "denied"
 * and reloads, so no tag runs from the next page view on. Rendered only when a tag is configured.
 */
export function ConsentSettings() {
  const choice = useSyncExternalStore(subscribe, read, () => "ssr");
  if (choice === "ssr") return null;
  const granted = choice === "granted";
  return (
    <div className="consent-settings" data-testid="consent-settings">
      <p>
        {granted ? "אישרת שימוש בכלי מדידה באתר." : choice === "denied" ? "דחית שימוש בכלי מדידה באתר." : "עדיין לא בחרת אם לאשר כלי מדידה באתר."}
      </p>
      <button
        type="button"
        className="btn btn-secondary"
        onClick={() => {
          choose(granted ? "denied" : "granted");
          window.location.reload();
        }}
      >
        {granted ? "ביטול ההסכמה לכלי מדידה" : "אישור כלי מדידה"}
      </button>
    </div>
  );
}

/** Fire a conversion once per id (the server decides whether this component renders at all). */
export function TrackEvent({ name, id, value, currency }: { name: QueuedEvent["name"]; id: string; value?: number; currency?: string }) {
  useEffect(() => {
    const w = window as W;
    const e: QueuedEvent = { name, params: { id, ...(value !== undefined ? { value } : {}), ...(currency ? { currency } : {}) } };
    // v1.5.1: deduplicated when SENT (not when queued): a refresh, the back button, a second tab or a later visit
    // never resends; an event queued while consent is pending is sent once, after consent, or never.
    if (alreadySent(e) || (w.__cfq ?? []).some((q) => sentKey(q) === sentKey(e))) return;
    (w.__cfq ??= []).push(e);
    w.__cfFlush?.();
  }, [name, id, value, currency]);
  return null;
}

/**
 * v1.5.1: send an event right before leaving the site (e.g. to a payment page). Only if tags are already running
 * (consent given); otherwise nothing is sent. Waits up to 400 ms so the request can leave the browser.
 */
export async function trackBeforeNavigation(e: QueuedEvent) {
  const w = window as W;
  if (!w.__cfReady || alreadySent(e)) return;
  send(w, e);
  await new Promise((r) => setTimeout(r, 400));
}

"use client";

import { useEffect, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";

/** v1.6: no tracking tags on the admin desk or on personal access pages (their URLs carry a personal token). */
const PRIVATE_PATH = /^\/(admin|access)(\/|$)/;

type Props = { ga4Id: string | null; pixelId: string | null; consentRequired: boolean; consentText: string };
type QueuedEvent = { name: "registration" | "lead" | "purchase"; params: Record<string, string | number> };
type W = Window & {
  __cfq?: QueuedEvent[];
  __cfReady?: boolean;
  __cfFlush?: () => void;
  gtag?: (...a: unknown[]) => void;
  dataLayer?: unknown[];
  fbq?: ((...a: unknown[]) => void) & { queue?: unknown[]; callMethod?: unknown; loaded?: boolean; version?: string; push?: unknown };
};

const KEY = "cf_consent";
const read = () => {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
};
const write = (v: string) => {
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

function send(w: W, e: QueuedEvent) {
  const p = e.params;
  if (w.gtag) {
    if (e.name === "registration") w.gtag("event", "sign_up");
    if (e.name === "lead") w.gtag("event", "generate_lead");
    if (e.name === "purchase") w.gtag("event", "purchase", { transaction_id: p.id, value: p.value, currency: p.currency });
  }
  if (w.fbq) {
    if (e.name === "registration") w.fbq("track", "CompleteRegistration", {}, { eventID: p.id });
    if (e.name === "lead") w.fbq("track", "Lead", {}, { eventID: p.id });
    if (e.name === "purchase") w.fbq("track", "Purchase", { value: p.value, currency: p.currency }, { eventID: p.id });
  }
}

function startTags(ga4Id: string | null, pixelId: string | null) {
  const w = window as W;
  if (w.__cfReady) return;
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
  const enabled = Boolean(ga4Id || pixelId) && !PRIVATE_PATH.test(path);
  // "ssr" on the server; the stored choice (or null) in the browser.
  const choice = useSyncExternalStore(subscribe, () => read() ?? "none", () => "ssr");

  useEffect(() => {
    if (enabled && (!consentRequired || choice === "granted")) startTags(ga4Id, pixelId);
  }, [enabled, consentRequired, choice, ga4Id, pixelId]);

  if (!enabled || !consentRequired || choice !== "none") return null;
  return (
    <div className="consent" role="dialog" aria-label="הסכמה לכלי מדידה">
      <p>{consentText}</p>
      <div className="btn-row">
        <button className="btn btn-primary" onClick={() => choose("granted")}>אישור</button>
        <button className="btn btn-secondary" onClick={() => choose("denied")}>דחייה</button>
      </div>
    </div>
  );
}

/** Fire a conversion once per id (the server decides whether this component renders at all). */
export function TrackEvent({ name, id, value, currency }: { name: QueuedEvent["name"]; id: string; value?: number; currency?: string }) {
  useEffect(() => {
    const key = `cf_ev_${name}_${id}`;
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, "1");
    } catch {
      /* ignore */
    }
    const w = window as W;
    const e: QueuedEvent = { name, params: { id, ...(value !== undefined ? { value } : {}), ...(currency ? { currency } : {}) } };
    (w.__cfq ??= []).push(e);
    w.__cfFlush?.();
  }, [name, id, value, currency]);
  return null;
}

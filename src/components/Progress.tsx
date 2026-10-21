"use client";

import { useEffect, useId, useState, useSyncExternalStore } from "react";

/**
 * v1.2 — personal progress (portal.progress) and accordion memory (portal.accordion).
 *
 * Saved ONLY in this browser's localStorage, namespaced by client + cohort (`scope` = "<clientId>:<cohortId>"),
 * exactly like v1.1 exercises. Nothing is sent to the server or to analytics. Progress counts only days the
 * participant marked done by hand. It never unlocks or reveals anything: the server decides which days are open.
 */

export type ProgressLabels = {
  done: string;
  undo: string;
  doneState: string;
  meter: string;
  reset: string;
  resetConfirm: string;
  resetYes: string;
  resetNo: string;
  notice: string;
  unavailable: string;
};

export const progressKey = (scope: string) => `cf_progress:v1:${scope}`;
export const accordionKey = (scope: string) => `cf_accordion:v1:${scope}`;

/* ── storage (exported for tests) ─────────────────────────────────────────── */

/** In-memory fallback when localStorage is unavailable (private mode, blocked site data). */
const memory = new Map<string, string>();
let storageBroken = false;

function getRaw(key: string): string | null {
  try {
    const v = window.localStorage.getItem(key);
    return v ?? memory.get(key) ?? null;
  } catch {
    storageBroken = true;
    return memory.get(key) ?? null;
  }
}

function setRaw(key: string, value: string | null): boolean {
  if (value === null) memory.delete(key);
  else memory.set(key, value);
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
    return true;
  } catch {
    storageBroken = true;
    return false;
  }
}

/** Parses stored progress; tolerant of corrupt or foreign data. Only ids in `validIds` count. */
export function parseDone(raw: string | null, validIds?: readonly string[]): string[] {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw) as { v?: unknown; done?: unknown };
    if (v?.v !== 1 || !Array.isArray(v.done)) return [];
    const ids = v.done.filter((x): x is string => typeof x === "string");
    const unique = [...new Set(ids)];
    return validIds ? unique.filter((id) => validIds.includes(id)) : unique;
  } catch {
    return [];
  }
}

export const serializeDone = (done: readonly string[]) => JSON.stringify({ v: 1, done: [...new Set(done)], at: new Date().toISOString() });

/* ── tiny store: one source of truth for every button + the meter on the page ── */

const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function subscribe(cb: () => void) {
  listeners.add(cb);
  const onStorage = (e: StorageEvent) => {
    if (e.key === null || e.key.startsWith("cf_progress:")) cb(); // other tabs
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", onStorage);
  };
}

/** null while server-rendering / hydrating → components render a same-size placeholder (no flash, no mismatch). */
function useDoneRaw(scope: string): string | null {
  return useSyncExternalStore(
    subscribe,
    () => getRaw(progressKey(scope)) ?? "",
    () => null,
  );
}

function setDone(scope: string, dayId: string, done: boolean) {
  const current = parseDone(getRaw(progressKey(scope)));
  const next = done ? [...current, dayId] : current.filter((d) => d !== dayId);
  setRaw(progressKey(scope), serializeDone(next));
  emit();
}

/* ── components ──────────────────────────────────────────────────────────── */

/** Bottom of every OPEN day: mark done / undo. */
export function DayDoneButton({ scope, dayId, labels }: { scope: string; dayId: string; labels: ProgressLabels }) {
  const raw = useDoneRaw(scope);
  const ready = raw !== null;
  const done = ready && parseDone(raw).includes(dayId);
  return (
    <div className="day-done" data-testid={`day-done-${dayId}`}>
      <button
        type="button"
        className={`btn ${done ? "btn-secondary" : "btn-primary"} day-done-btn`}
        aria-pressed={done}
        disabled={!ready}
        onClick={() => setDone(scope, dayId, !done)}
      >
        {done ? `✓ ${labels.doneState} · ${labels.undo}` : labels.done}
      </button>
    </div>
  );
}

/** Small "הושלם" mark in the day header (visible in the collapsed accordion too). */
export function DayDoneMark({ scope, dayId, label }: { scope: string; dayId: string; label: string }) {
  const raw = useDoneRaw(scope);
  if (raw === null || !parseDone(raw).includes(dayId)) return null;
  return (
    <span className="pill done" data-testid={`day-done-mark-${dayId}`}>
      ✓ {label}
    </span>
  );
}

/** "X מתוך Y ימים הושלמו" — Y = all days of the challenge; X = days marked done by hand. */
export function ProgressMeter({ scope, dayIds, labels }: { scope: string; dayIds: string[]; labels: ProgressLabels }) {
  const raw = useDoneRaw(scope);
  const [confirming, setConfirming] = useState(false);
  const labelId = useId();
  const ready = raw !== null;
  const x = ready ? parseDone(raw, dayIds).length : 0;
  const y = dayIds.length;
  const text = labels.meter.replace("{x}", String(x)).replace("{y}", String(y));
  // storageBroken is set while reading the snapshot above, so it is current for this render.
  const unavailable = ready && storageBroken;

  return (
    <section className="progress" data-testid="progress-meter" aria-labelledby={labelId}>
      <div className="progress-row">
        <span id={labelId} className="progress-text" aria-live="polite">
          {ready ? text : " "}
        </span>
        {ready && x > 0 && !confirming && (
          <button type="button" className="link-btn" onClick={() => setConfirming(true)}>
            {labels.reset}
          </button>
        )}
      </div>
      <div
        className="progress-track"
        role="progressbar"
        aria-labelledby={labelId}
        aria-valuemin={0}
        aria-valuemax={y}
        aria-valuenow={x}
        aria-valuetext={ready ? text : undefined}
      >
        <span className="progress-fill" style={{ inlineSize: `${y ? (x / y) * 100 : 0}%` }} />
      </div>
      {confirming && (
        <div className="progress-confirm" role="group" aria-label={labels.reset}>
          <span>{labels.resetConfirm}</span>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => {
              setRaw(progressKey(scope), null);
              emit();
              setConfirming(false);
            }}
          >
            {labels.resetYes}
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setConfirming(false)} autoFocus>
            {labels.resetNo}
          </button>
        </div>
      )}
      <p className="form-note progress-note">{unavailable ? labels.unavailable : labels.notice}</p>
    </section>
  );
}

/**
 * Accordion memory. The server opens the default day (e.g. the latest unlocked one). Once the participant
 * opens or closes a day, that choice is remembered for this client + cohort — until a NEW day unlocks,
 * which makes the new day the relevant default again.
 */
export function AccordionMemory({ scope, latestOpenId }: { scope: string; latestOpenId: string | null }) {
  useEffect(() => {
    const key = accordionKey(scope);
    const all = () => Array.from(document.querySelectorAll<HTMLDetailsElement>("details[data-day-id]"));
    try {
      const saved = JSON.parse(getRaw(key) ?? "null") as { latest?: string | null; open?: unknown } | null;
      if (saved && saved.latest === latestOpenId && Array.isArray(saved.open)) {
        // Restoring fires `toggle` events too; they just re-save this same state, which is harmless.
        for (const d of all()) d.open = saved.open.includes(d.dataset.dayId);
      }
    } catch {
      /* corrupt state → keep the server default */
    }

    const onToggle = () => {
      const open = all().filter((d) => d.open).map((d) => d.dataset.dayId);
      setRaw(key, JSON.stringify({ latest: latestOpenId, open }));
    };
    const els = all();
    els.forEach((d) => d.addEventListener("toggle", onToggle));
    return () => els.forEach((d) => d.removeEventListener("toggle", onToggle));
  }, [scope, latestOpenId]);
  return null;
}

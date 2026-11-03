"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/**
 * When the next day (or closure) is due, ask the SERVER again (router.refresh).
 * The browser never holds locked content; it only knows the public time.
 */
export function RefreshAt({ at }: { at: string | null }) {
  const router = useRouter();
  useEffect(() => {
    if (!at) return;
    const ms = Date.parse(at) - Date.now();
    const delay = Math.min(Math.max(ms + 1500, 1000), 2_147_000_000);
    const t = setTimeout(() => router.refresh(), delay);
    return () => clearTimeout(t);
  }, [at, router]);
  return null;
}

/**
 * Used when schedule.datesConfirmed is false: re-asks the server every `ms` while something is still
 * pending, WITHOUT the browser knowing when. `null` = nothing pending, no polling.
 */
export function RefreshEvery({ ms }: { ms: number | null }) {
  const router = useRouter();
  useEffect(() => {
    if (!ms) return;
    const t = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, ms);
    return () => clearInterval(t);
  }, [ms, router]);
  return null;
}

/** Thank-you page while a payment is pending: poll status only, reload when it changes. */
export function PaymentStatusPoller({ until, everyMs = 4000, maxPolls = 30 }: { until?: string; everyMs?: number; maxPolls?: number } = {}) {
  useEffect(() => {
    let n = 0;
    const t = setInterval(async () => {
      n += 1;
      if (n > maxPolls) return clearInterval(t);
      try {
        const res = await fetch("/api/registration/status", { cache: "no-store" });
        const data = (await res.json()) as { status?: string };
        if (data.status && (until ? data.status === until : data.status !== "pending_payment")) {
          clearInterval(t);
          window.location.reload();
        }
      } catch {
        /* keep waiting */
      }
    }, everyMs);
    return () => clearInterval(t);
  }, [until, everyMs, maxPolls]);
  return null;
}

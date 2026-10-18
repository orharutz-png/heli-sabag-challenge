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

/** Thank-you page while a payment is pending: poll status only, reload when it changes. */
export function PaymentStatusPoller() {
  useEffect(() => {
    let n = 0;
    const t = setInterval(async () => {
      n += 1;
      if (n > 30) return clearInterval(t);
      try {
        const res = await fetch("/api/registration/status", { cache: "no-store" });
        const data = (await res.json()) as { status?: string };
        if (data.status && data.status !== "pending_payment") {
          clearInterval(t);
          window.location.reload();
        }
      } catch {
        /* keep waiting */
      }
    }, 4000);
    return () => clearInterval(t);
  }, []);
  return null;
}

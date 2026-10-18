"use client";

import { useState } from "react";

export function LoginForm() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const password = String(new FormData(e.currentTarget).get("password") ?? "");
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/portal/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ password }) });
      if (res.ok) {
        window.location.reload();
        return;
      }
      const data = (await res.json().catch(() => ({}))) as { message?: string };
      setError(data.message ?? "הכניסה נכשלה");
    } catch {
      setError("החיבור נכשל, נסו שוב");
    }
    setBusy(false);
  }

  return (
    <form onSubmit={onSubmit}>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      <div className="field">
        <label htmlFor="password">סיסמה</label>
        <input id="password" name="password" type="password" autoComplete="current-password" required />
      </div>
      <button className="btn btn-primary btn-block" disabled={busy} aria-busy={busy}>{busy ? "בודק…" : "כניסה"}</button>
    </form>
  );
}

export function LogoutButton() {
  return (
    <button
      className="btn btn-secondary"
      onClick={async () => {
        await fetch("/api/portal/logout", { method: "POST" });
        window.location.reload();
      }}
    >
      יציאה
    </button>
  );
}

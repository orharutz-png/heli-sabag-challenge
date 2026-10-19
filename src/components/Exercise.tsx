"use client";

import { useEffect, useId, useState } from "react";
import type { Exercise as ExerciseConfig } from "@/lib/schedule";

/**
 * Interactive exercise (v1.1). Answers are stored ONLY in this browser's localStorage, namespaced by
 * client + cohort + day + exercise. Nothing is sent to the server, so participants never see each
 * other's answers — and answers do not follow the participant to another device or browser.
 */

type Values = Record<string, string | boolean>;
type StorageState = "loading" | "ok" | "unavailable";

export function storageKey(scope: string, dayId: string, exerciseId: string) {
  return `cf_ex:v1:${scope}:${dayId}:${exerciseId}`;
}

function load(key: string): { values: Values; ok: boolean } {
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? (JSON.parse(raw) as unknown) : {};
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return { values: {}, ok: true };
    const values: Values = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === "string") values[k] = v.slice(0, 5000);
      else if (typeof v === "boolean") values[k] = v;
    }
    return { values, ok: true };
  } catch {
    return { values: {}, ok: false };
  }
}

function save(key: string, values: Values): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(values));
    return true;
  } catch {
    return false;
  }
}

function asText(ex: ExerciseConfig, values: Values): string {
  const lines: string[] = [ex.title, ""];
  if (ex.type === "questions") {
    ex.questions.forEach((q, i) => lines.push(`${i + 1}. ${q.label}`, String(values[q.id] ?? "").trim() || "—", ""));
  } else if (ex.type === "script") {
    ex.fields.forEach((f) => lines.push(`${f.label}`, String(values[f.id] ?? "").trim() || "—", ""));
    lines.push(ex.previewTitle, scriptPreview(ex, values) || "—");
  } else {
    ex.items.forEach((it) => lines.push(`${values[it.id] === true ? "[✓]" : "[ ]"} ${it.label}`));
  }
  return lines.join("\n");
}

function scriptPreview(ex: Extract<ExerciseConfig, { type: "script" }>, values: Values) {
  return ex.fields
    .map((f) => String(values[f.id] ?? "").trim())
    .filter(Boolean)
    .join("\n\n");
}

function download(filename: string, text: string) {
  const blob = new Blob(["﻿" + text], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function Exercise({ exercise: ex, dayId, scope, notice }: { exercise: ExerciseConfig; dayId: string; scope: string; notice: string }) {
  const key = storageKey(scope, dayId, ex.id);
  const uid = useId();
  const [values, setValues] = useState<Values>({});
  const [storage, setStorage] = useState<StorageState>("loading");
  const [saved, setSaved] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const r = load(key);
    // Hydrate from browser storage after mount (not available during server render).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setValues(r.values);
    setStorage(r.ok ? "ok" : "unavailable");
  }, [key]);

  // Saved synchronously on every change: nothing is lost if the tab closes right after typing.
  function update(id: string, v: string | boolean) {
    const next = { ...values, [id]: v };
    setValues(next);
    if (save(key, next)) setSaved(true);
    else setStorage("unavailable");
  }

  function clearAll() {
    setValues({});
    try {
      localStorage.removeItem(key);
    } catch {
      /* ignore */
    }
    setSaved(false);
  }

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  // ASCII file name: Chromium ignores non-ASCII names on blob downloads. The Hebrew title is inside the file.
  const filename = `${dayId}-${ex.id}.txt`;
  const filled = Object.values(values).some((v) => (typeof v === "string" ? v.trim() !== "" : v));

  return (
    <section className="exercise" data-testid={`exercise-${ex.id}`} aria-labelledby={`${uid}-t`}>
      <h3 id={`${uid}-t`}>{ex.title}</h3>
      {ex.intro.map((p, i) => <p key={i}>{p}</p>)}

      <p className="ex-notice" role="note" data-testid="local-save-notice">{notice}</p>
      {storage === "unavailable" && (
        <div className="alert alert-error" role="alert" data-testid="storage-unavailable">
          השמירה בדפדפן לא זמינה כאן (למשל בגלישה פרטית). התשובות יימחקו כשהדף ייסגר — כדאי להוריד עותק.
        </div>
      )}

      {ex.type === "questions" && (
        <ol className="ex-fields">
          {ex.questions.map((q) => (
            <li key={q.id} className="field">
              <label htmlFor={`${uid}-${q.id}`}>{q.label}</label>
              {q.hint && <span className="form-note" id={`${uid}-${q.id}-h`}>{q.hint}</span>}
              <textarea
                id={`${uid}-${q.id}`}
                rows={3}
                maxLength={5000}
                value={String(values[q.id] ?? "")}
                disabled={storage === "loading"}
                onChange={(e) => update(q.id, e.target.value)}
                aria-describedby={q.hint ? `${uid}-${q.id}-h` : undefined}
              />
            </li>
          ))}
        </ol>
      )}

      {ex.type === "script" && (
        <>
          <ol className="ex-fields">
            {ex.fields.map((f) => (
              <li key={f.id} className="field">
                <label htmlFor={`${uid}-${f.id}`}>{f.label}</label>
                {f.hint && <span className="form-note" id={`${uid}-${f.id}-h`}>{f.hint}</span>}
                <textarea
                  id={`${uid}-${f.id}`}
                  rows={3}
                  maxLength={5000}
                  value={String(values[f.id] ?? "")}
                  disabled={storage === "loading"}
                  onChange={(e) => update(f.id, e.target.value)}
                  aria-describedby={f.hint ? `${uid}-${f.id}-h` : undefined}
                />
              </li>
            ))}
          </ol>
          <div className="ex-preview" aria-live="polite">
            <h4>{ex.previewTitle}</h4>
            <p data-testid="script-preview">{scriptPreview(ex, values) || "התסריט יופיע כאן תוך כדי כתיבה."}</p>
          </div>
        </>
      )}

      {ex.type === "checklist" && (
        <ul className="ex-checklist">
          {ex.items.map((it) => (
            <li key={it.id}>
              <label className="check">
                <input type="checkbox" disabled={storage === "loading"} checked={values[it.id] === true} onChange={(e) => update(it.id, e.target.checked)} />
                <span>{it.label}</span>
              </label>
            </li>
          ))}
        </ul>
      )}

      <div className="ex-actions">
        <span className="form-note" role="status" data-testid="save-status">
          {storage === "ok" && saved ? "נשמר בדפדפן הזה" : storage === "ok" && filled ? "נטען מהדפדפן הזה" : ""}
        </span>
        <div className="btn-row">
          {ex.type !== "checklist" && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => copy(asText(ex, values))}>
              {copied ? "הועתק" : "העתקה"}
            </button>
          )}
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => download(filename, asText(ex, values))}>
            הורדת עותק
          </button>
          {filled && (
            <button type="button" className="btn btn-link btn-sm" onClick={clearAll}>
              ניקוי
            </button>
          )}
        </div>
      </div>
    </section>
  );
}

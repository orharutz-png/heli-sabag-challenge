import "server-only";
import { createSign } from "node:crypto";
import { SHEET_COLUMNS, SheetError, rowToValues, valuesToRow, type PaymentUpdate, type RegistrationSheet } from "./types";

/**
 * Google Sheets via the REST API + a service account (no SDK dependency).
 * Values are written with valueInputOption=RAW so user input is never evaluated as a formula.
 * Never deletes or clears anything.
 */
export class GoogleSheet implements RegistrationSheet {
  private token: { value: string; exp: number } | null = null;
  /** Tabs already verified by this instance (saves API calls). */
  private readyTabs = new Set<string>();

  constructor(
    private readonly spreadsheetId: string,
    private readonly clientEmail: string,
    private readonly privateKey: string,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  private async accessToken(): Promise<string> {
    const now = Math.floor(Date.now() / 1000);
    if (this.token && this.token.exp - 60 > now) return this.token.value;
    const enc = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
    const unsigned = `${enc({ alg: "RS256", typ: "JWT" })}.${enc({
      iss: this.clientEmail,
      scope: "https://www.googleapis.com/auth/spreadsheets",
      aud: "https://oauth2.googleapis.com/token",
      iat: now,
      exp: now + 3600,
    })}`;
    const signature = createSign("RSA-SHA256").update(unsigned).sign(this.privateKey, "base64url");
    const res = await this.fetchImpl("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${unsigned}.${signature}` }),
    });
    if (!res.ok) {
      // Google's error code (e.g. invalid_grant) is not secret and tells the operator what to fix.
      const code = await res.json().then((j: { error?: unknown }) => (typeof j.error === "string" ? j.error : ""), () => "");
      throw new SheetError(`Google auth failed (${res.status}${code ? ` ${code}` : ""})`);
    }
    const json = (await res.json()) as { access_token: string; expires_in: number };
    this.token = { value: json.access_token, exp: now + json.expires_in };
    return json.access_token;
  }

  /** Test hook: how long to wait before retrying a 429 (Google quota). */
  retryDelaysMs = [1200, 3000];

  private async api<T>(pathAndQuery: string, init: RequestInit = {}): Promise<T> {
    let res: Response;
    for (let attempt = 0; ; attempt++) {
      res = await this.fetchImpl(`https://sheets.googleapis.com/v4/spreadsheets/${this.spreadsheetId}${pathAndQuery}`, {
        ...init,
        headers: { authorization: `Bearer ${await this.accessToken()}`, "content-type": "application/json", ...(init.headers ?? {}) },
        signal: AbortSignal.timeout(10_000),
      });
      // v1.6: Sheets quota (429) is per minute — wait briefly and retry instead of failing the request.
      if (res.status !== 429 || attempt >= this.retryDelaysMs.length) break;
      await new Promise((r) => setTimeout(r, this.retryDelaysMs[attempt]));
    }
    if (!res.ok) {
      const status = await res.json().then((j: { error?: { status?: unknown } }) => (typeof j.error?.status === "string" ? j.error.status : ""), () => "");
      throw new SheetError(`Google Sheets API error ${res.status}${status ? ` ${status}` : ""}`);
    }
    return (await res.json()) as T;
  }

  private range(tab: string, a1: string) {
    return encodeURIComponent(`'${tab.replace(/'/g, "''")}'!${a1}`);
  }

  private async tabExists(tab: string) {
    const meta = await this.api<{ sheets: { properties: { title: string } }[] }>("?fields=sheets.properties.title");
    return meta.sheets.some((s) => s.properties.title === tab);
  }

  async ensureTab(tab: string) {
    if (this.readyTabs.has(tab)) return;
    if (!(await this.tabExists(tab))) {
      try {
        await this.api(":batchUpdate", { method: "POST", body: JSON.stringify({ requests: [{ addSheet: { properties: { title: tab } } }] }) });
      } catch (e) {
        // Another instance may have created it a moment ago — that's fine, anything else is an error.
        if (!(await this.tabExists(tab))) throw e;
      }
    }
    const head = await this.api<{ values?: string[][] }>(`/values/${this.range(tab, "A1:L1")}`);
    const headers = head.values?.[0] ?? [];
    if (headers.length === 0) {
      // Empty existing tab: write headers only (nothing to overwrite).
      await this.api(`/values/${this.range(tab, "A1:L1")}?valueInputOption=RAW`, { method: "PUT", body: JSON.stringify({ values: [[...SHEET_COLUMNS]] }) });
    } else if (headers.join() !== SHEET_COLUMNS.join()) {
      throw new SheetError(`Tab "${tab}" exists with unexpected headers — refusing to write`);
    }
    this.readyTabs.add(tab);
  }

  private async allRows(tab: string) {
    const r = await this.api<{ values?: string[][] }>(`/values/${this.range(tab, "A2:L")}`);
    return (r.values ?? []).map(valuesToRow);
  }

  async findAllByEmail(tab: string, email: string) {
    return (await this.allRows(tab)).filter((r) => r.email.toLowerCase() === email.toLowerCase());
  }

  async listAll(tab: string) {
    return this.allRows(tab);
  }

  async findById(tab: string, id: string) {
    return (await this.allRows(tab)).find((r) => r.registration_id === id) ?? null;
  }

  async append(tab: string, row: Parameters<RegistrationSheet["append"]>[1]) {
    await this.api(`/values/${this.range(tab, "A1")}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, {
      method: "POST",
      body: JSON.stringify({ values: [rowToValues(row)] }),
    });
  }

  async linkTransaction(tab: string, id: string, transactionId: string) {
    // Re-read the row right before writing; then write column J only (H status / K verified_at are never sent).
    const all = await this.api<{ values?: string[][] }>(`/values/${this.range(tab, "A:L")}`);
    const values = all.values ?? [];
    const idx = values.findIndex((v) => v[0] === id);
    if (idx < 1) return false;
    const row = valuesToRow(values[idx]!);
    if (row.payment_status !== "pending_manual_verification" || row.transaction_id) return false;
    await this.api(`/values/${this.range(tab, `J${idx + 1}`)}?valueInputOption=RAW`, {
      method: "PUT",
      body: JSON.stringify({ values: [[transactionId]] }),
    });
    return true;
  }

  private readyLogs = new Set<string>();

  async readTabs(tab: string, logs: { tab: string; headers: readonly string[] }[]) {
    // 1) create missing log tabs (only on a cold instance; then cached in readyLogs)
    const missing = logs.filter((l) => !this.readyLogs.has(l.tab));
    if (missing.length) {
      const meta = await this.api<{ sheets: { properties: { title: string } }[] }>("?fields=sheets.properties.title");
      const titles = new Set(meta.sheets.map((s) => s.properties.title));
      const toCreate = missing.filter((l) => !titles.has(l.tab));
      if (toCreate.length) {
        try {
          await this.api(":batchUpdate", { method: "POST", body: JSON.stringify({ requests: toCreate.map((l) => ({ addSheet: { properties: { title: l.tab } } })) }) });
        } catch (e) {
          // Another instance may have created them a moment ago.
          const again = await this.api<{ sheets: { properties: { title: string } }[] }>("?fields=sheets.properties.title");
          if (toCreate.some((l) => !again.sheets.some((s) => s.properties.title === l.tab))) throw e;
        }
      }
    }
    // 2) one read for everything
    const ranges = [`'${tab.replace(/'/g, "''")}'!A1:L`, ...logs.map((l) => `'${l.tab.replace(/'/g, "''")}'!A1:${this.col(l.headers.length)}`)];
    const r = await this.api<{ valueRanges?: { values?: string[][] }[] }>(`/values:batchGet?${ranges.map((x) => `ranges=${encodeURIComponent(x)}`).join("&")}`);
    const vr = r.valueRanges ?? [];
    const regValues = vr[0]?.values ?? [];
    if (regValues.length && regValues[0]!.join() !== SHEET_COLUMNS.join()) throw new SheetError(`Tab "${tab}" exists with unexpected headers`);
    const out: string[][][] = [];
    const headerWrites: { range: string; values: string[][] }[] = [];
    logs.forEach((l, i) => {
      const values = vr[i + 1]?.values ?? [];
      const head = values[0] ?? [];
      if (head.length === 0) headerWrites.push({ range: `'${l.tab.replace(/'/g, "''")}'!A1:${this.col(l.headers.length)}1`, values: [[...l.headers]] });
      else if (head.join() !== l.headers.join()) throw new SheetError(`Tab "${l.tab}" exists with unexpected headers — refusing to write`);
      out.push(values.slice(1));
    });
    if (headerWrites.length) await this.api("/values:batchUpdate", { method: "POST", body: JSON.stringify({ valueInputOption: "RAW", data: headerWrites }) });
    logs.forEach((l) => this.readyLogs.add(l.tab));
    return { rows: regValues.slice(1).map(valuesToRow), logs: out };
  }

  /** Column letter for a 1-based index (1 → A, 27 → AA). */
  private col(n: number) {
    let out = "";
    for (let x = n; x > 0; x = Math.floor((x - 1) / 26)) out = String.fromCharCode(65 + ((x - 1) % 26)) + out;
    return out;
  }

  async ensureLogTab(tab: string, headers: readonly string[]) {
    if (this.readyLogs.has(tab)) return;
    if (!(await this.tabExists(tab))) {
      try {
        await this.api(":batchUpdate", { method: "POST", body: JSON.stringify({ requests: [{ addSheet: { properties: { title: tab } } }] }) });
      } catch (e) {
        if (!(await this.tabExists(tab))) throw e;
      }
    }
    const last = this.col(headers.length);
    const head = await this.api<{ values?: string[][] }>(`/values/${this.range(tab, `A1:${last}1`)}`);
    const current = head.values?.[0] ?? [];
    if (current.length === 0) {
      await this.api(`/values/${this.range(tab, `A1:${last}1`)}?valueInputOption=RAW`, { method: "PUT", body: JSON.stringify({ values: [[...headers]] }) });
    } else if (current.join() !== headers.join()) {
      throw new SheetError(`Tab "${tab}" exists with unexpected headers — refusing to write`);
    }
    this.readyLogs.add(tab);
  }

  async listLog(tab: string) {
    const r = await this.api<{ values?: string[][] }>(`/values/${this.range(tab, "A2:ZZ")}`);
    return r.values ?? [];
  }

  async appendLog(tab: string, values: string[]) {
    await this.api(`/values/${this.range(tab, "A1")}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, {
      method: "POST",
      body: JSON.stringify({ values: [values] }),
    });
  }

  async updatePayment(tab: string, id: string, u: PaymentUpdate) {
    const ids = await this.api<{ values?: string[][] }>(`/values/${this.range(tab, "A:A")}`);
    const idx = (ids.values ?? []).findIndex((v) => v[0] === id);
    if (idx < 1) throw new SheetError("Registration not found");
    const rowNum = idx + 1;
    // Columns H (payment_status), J (transaction_id), K (payment_verified_at)
    await this.api("/values:batchUpdate", {
      method: "POST",
      body: JSON.stringify({
        valueInputOption: "RAW",
        data: [
          { range: `'${tab.replace(/'/g, "''")}'!H${rowNum}`, values: [[u.payment_status]] },
          { range: `'${tab.replace(/'/g, "''")}'!J${rowNum}:K${rowNum}`, values: [[u.transaction_id, u.payment_verified_at]] },
        ],
      }),
    });
  }
}

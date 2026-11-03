import "server-only";
import fs from "node:fs";
import path from "node:path";
import { SHEET_COLUMNS, SheetError, type PaymentUpdate, type RegistrationRow, type RegistrationSheet } from "./types";

type Book = Record<string, { headers: string[]; rows: RegistrationRow[] }>;
type LogBook = Record<string, { headers: string[]; rows: string[][] }>;

/**
 * Local stand-in for Google Sheets (development/tests only — never production).
 * Keeps tabs in memory and mirrors them to <DATA_DIR>/mock-sheet.json for inspection.
 * Set MOCK_SHEETS_FAIL=1 to simulate a write failure.
 */
export class MockSheet implements RegistrationSheet {
  private book: Book;
  constructor(private readonly file: string | null) {
    this.book = file && fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, "utf8")) as Book) : {};
  }
  private persist() {
    if (!this.file) return;
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    fs.writeFileSync(this.file, JSON.stringify(this.book, null, 2));
  }
  private failIfAsked() {
    if (process.env.MOCK_SHEETS_FAIL === "1") throw new SheetError("Simulated sheet failure");
  }
  async ensureTab(tab: string) {
    this.failIfAsked();
    if (!this.book[tab]) {
      this.book[tab] = { headers: [...SHEET_COLUMNS], rows: [] };
      this.persist();
    } else if (this.book[tab].headers.join() !== SHEET_COLUMNS.join()) {
      throw new SheetError(`Tab "${tab}" exists with unexpected headers`);
    }
  }
  private tab(tab: string) {
    const t = this.book[tab];
    if (!t) throw new SheetError(`Tab "${tab}" missing`);
    return t;
  }
  async findAllByEmail(tab: string, email: string) {
    return this.tab(tab).rows.filter((r) => r.email.toLowerCase() === email.toLowerCase()).map((r) => ({ ...r }));
  }
  async listAll(tab: string) {
    return (this.book[tab]?.rows ?? []).map((r) => ({ ...r }));
  }
  async findById(tab: string, id: string) {
    return this.book[tab]?.rows.find((r) => r.registration_id === id) ?? null;
  }
  async append(tab: string, row: RegistrationRow) {
    this.failIfAsked();
    this.tab(tab).rows.push({ ...row });
    this.persist();
  }
  async updatePayment(tab: string, id: string, u: PaymentUpdate) {
    this.failIfAsked();
    const r = this.tab(tab).rows.find((x) => x.registration_id === id);
    if (!r) throw new SheetError("Registration not found");
    Object.assign(r, u);
    this.persist();
  }
  async linkTransaction(tab: string, id: string, transactionId: string) {
    this.failIfAsked();
    const r = this.tab(tab).rows.find((x) => x.registration_id === id);
    if (!r || r.payment_status !== "pending_manual_verification" || r.transaction_id) return false;
    r.transaction_id = transactionId;
    this.persist();
    return true;
  }
  private logs: LogBook = {};
  async ensureLogTab(tab: string, headers: readonly string[]) {
    this.failIfAsked();
    if (this.book[tab]) throw new SheetError(`Tab "${tab}" is a registration tab`);
    if (!this.logs[tab]) this.logs[tab] = { headers: [...headers], rows: [] };
    else if (this.logs[tab].headers.join() !== headers.join()) throw new SheetError(`Tab "${tab}" exists with unexpected headers`);
  }
  async listLog(tab: string) {
    return (this.logs[tab]?.rows ?? []).map((r) => [...r]);
  }
  async appendLog(tab: string, values: string[]) {
    this.failIfAsked();
    const t = this.logs[tab];
    if (!t) throw new SheetError(`Tab "${tab}" missing`);
    t.rows.push([...values]);
  }
  async readTabs(tab: string, logs: { tab: string; headers: readonly string[] }[]) {
    for (const l of logs) await this.ensureLogTab(l.tab, l.headers);
    return { rows: await this.listAll(tab), logs: await Promise.all(logs.map((l) => this.listLog(l.tab))) };
  }
  /** Test helper. */
  logSnapshot(): LogBook {
    return JSON.parse(JSON.stringify(this.logs)) as LogBook;
  }
  /** Test helper. */
  snapshot(): Book {
    return JSON.parse(JSON.stringify(this.book)) as Book;
  }
}

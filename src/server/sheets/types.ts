export const SHEET_COLUMNS = [
  "registration_id",
  "cohort_id",
  "created_at",
  "full_name",
  "phone",
  "email",
  "challenge_type",
  "payment_status",
  "payment_provider",
  "transaction_id",
  "payment_verified_at",
  "consent_record",
] as const;

export type PaymentStatus =
  | "free"
  /** v1.4: lead collected while registration.preRegistration is enabled. No payment, no access. */
  | "pre_registered"
  | "pending_payment"
  | "pending_manual_verification"
  | "paid"
  | "failed"
  /** A second row for an email already registered in this cohort (cross-instance race). Kept, never deleted. */
  | "duplicate"
  /** v1.6 purchase desk projections (the ledger tab is the source of truth; these keep the sheet readable). */
  | "payment_rejected"
  | "refund_pending"
  | "refunded";

export type RegistrationRow = {
  registration_id: string;
  cohort_id: string;
  created_at: string;
  full_name: string;
  phone: string;
  email: string;
  challenge_type: "free" | "paid";
  payment_status: PaymentStatus;
  payment_provider: string;
  transaction_id: string;
  payment_verified_at: string;
  consent_record: string;
};

export type PaymentUpdate = Pick<RegistrationRow, "payment_status" | "transaction_id" | "payment_verified_at">;

/**
 * One client = one spreadsheet. One cohort = one tab (worksheet).
 * Implementations must NEVER delete or clear tabs or rows.
 */
export interface RegistrationSheet {
  /** Create the cohort tab with headers if missing; verify headers if present. */
  ensureTab(tab: string): Promise<void>;
  /** All rows for this email, in sheet order (oldest first). */
  findAllByEmail(tab: string, email: string): Promise<RegistrationRow[]>;
  findById(tab: string, registrationId: string): Promise<RegistrationRow | null>;
  /** v1.1.2: read-only, all rows of the tab in sheet order (used by the duplicate report). */
  listAll(tab: string): Promise<RegistrationRow[]>;
  append(tab: string, row: RegistrationRow): Promise<void>;
  updatePayment(tab: string, registrationId: string, update: PaymentUpdate): Promise<void>;
  /**
   * v1.5: write ONLY the transaction_id cell of one row, and only while that row is still
   * `pending_manual_verification` with an empty transaction_id. Returns false (and writes nothing) otherwise.
   * Never changes payment_status or payment_verified_at.
   */
  linkTransaction(tab: string, registrationId: string, transactionId: string): Promise<boolean>;
  /**
   * v1.5: append-only log tabs (e.g. Grow payment notifications) next to the cohort tab.
   * Create with these headers if missing; refuse to write if the tab has different headers.
   */
  ensureLogTab(tab: string, headers: readonly string[]): Promise<void>;
  /** All data rows of a log tab (header excluded), in sheet order. */
  listLog(tab: string): Promise<string[][]>;
  appendLog(tab: string, values: string[]): Promise<void>;
  /**
   * v1.6: read the registrations tab and several log tabs in ONE request (Google: values:batchGet), creating
   * missing log tabs with their headers. Keeps the admin desk and status checks well under the Sheets
   * read quota (60 reads/minute per user).
   */
  readTabs(tab: string, logs: { tab: string; headers: readonly string[] }[]): Promise<{ rows: RegistrationRow[]; logs: string[][][] }>;
}

export class SheetError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SheetError";
  }
}

export const rowToValues = (r: RegistrationRow) => SHEET_COLUMNS.map((c) => r[c]);

export function valuesToRow(values: string[]): RegistrationRow {
  const o: Record<string, string> = {};
  SHEET_COLUMNS.forEach((c, i) => (o[c] = values[i] ?? ""));
  return o as RegistrationRow;
}

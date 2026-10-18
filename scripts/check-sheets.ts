/**
 * Real Google Sheets connection check (run on a machine with internet access):
 *
 *   npm run check:sheets
 *
 * Reads GOOGLE_* variables from the environment (.env.local works via --env-file).
 * Writes to a SEPARATE tab named "בדיקת-חיבור" — never touches cohort tabs and never deletes anything.
 * Steps: create/verify tab → append a test row → read it back → update its payment columns → read again.
 */
import { randomUUID } from "node:crypto";
import { GoogleSheet } from "../src/server/sheets/google";
import type { RegistrationRow } from "../src/server/sheets/types";

const TAB = "בדיקת-חיבור";
const { GOOGLE_SHEETS_SPREADSHEET_ID: id, GOOGLE_SERVICE_ACCOUNT_EMAIL: email, GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY: key } = process.env;

async function main() {
  if (!id || !email || !key) {
    console.error("✗ Missing GOOGLE_SHEETS_SPREADSHEET_ID / GOOGLE_SERVICE_ACCOUNT_EMAIL / GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY");
    process.exit(1);
  }
  const sheet = new GoogleSheet(id, email, key.replace(/\\n/g, "\n"));
  const step = async (name: string, fn: () => Promise<unknown>) => {
    try {
      const r = await fn();
      console.log(`✓ ${name}`);
      return r;
    } catch (e) {
      console.error(`✗ ${name}: ${e instanceof Error ? e.message : String(e)}`);
      process.exit(1);
    }
  };

  const rid = randomUUID();
  const now = new Date().toISOString();
  const row: RegistrationRow = {
    registration_id: rid, cohort_id: "connection-check", created_at: now, full_name: "בדיקת חיבור",
    phone: "0000000000", email: `check+${rid.slice(0, 8)}@example.com`, challenge_type: "free",
    payment_status: "free", payment_provider: "", transaction_id: "", payment_verified_at: "", consent_record: "",
  };

  await step(`Auth + create/verify tab "${TAB}"`, () => sheet.ensureTab(TAB));
  await step("Append test row (RAW)", () => sheet.append(TAB, row));
  await step("Read row back by id", async () => {
    const r = await sheet.findById(TAB, rid);
    if (!r || r.email !== row.email || r.full_name !== row.full_name) throw new Error("row not found or Hebrew text changed");
  });
  await step("Update payment columns", () => sheet.updatePayment(TAB, rid, { payment_status: "paid", transaction_id: "check", payment_verified_at: now }));
  await step("Read updated row", async () => {
    const r = await sheet.findById(TAB, rid);
    if (r?.payment_status !== "paid" || r.transaction_id !== "check") throw new Error("update not visible");
  });
  console.log(`\nConnection verified. A test row (${rid}) was left in tab "${TAB}" — delete that tab manually if you wish.`);
}

main();

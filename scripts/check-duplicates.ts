/**
 * Read-only duplicate report for the active cohort tab (paid challenges):
 *
 *   npm run check:duplicates          (uses .env.local: SHEETS_MODE=google + GOOGLE_* , or the local mock)
 *
 * Never writes, never deletes. Prints registration ids and masked emails only.
 * Exit code 1 when a DOUBLE PAYMENT is found (refund review needed).
 */
import { getConfig } from "../src/server/config";
import { getSheet } from "../src/server/sheets";
import { findDuplicates } from "../src/server/duplicates";

async function main() {
  const cfg = getConfig(); // same config + CONFIG_PROFILE the server uses
  const tab = cfg.challenge.sheetTabName;
  if (cfg.registration.mode !== "paid") {
    console.log(`Cohort ${cfg.challenge.cohortId}: free challenge — duplicates are merged automatically (one row per email).`);
    return;
  }
  const rows = await getSheet().listAll(tab);
  const findings = findDuplicates(rows);
  console.log(`Cohort ${cfg.challenge.cohortId} · tab "${tab}" · ${rows.length} row(s)`);
  if (!findings.length) return console.log("✓ No repeat payments or repeat attempts.");
  const label = { double_paid: "✗ DOUBLE PAYMENT — refund review", attempt_after_paid: "! Attempt after a paid row — do not approve / refund if paid", repeat_attempts: "· Several unpaid attempts (info)" };
  for (const f of findings) console.log(`${label[f.kind]}\n   ${f.maskedEmail}  paid: ${f.paidIds.join(", ") || "-"}  other: ${f.otherIds.join(", ") || "-"}`);
  if (findings.some((f) => f.kind === "double_paid")) process.exit(1);
}
main().catch((e) => {
  console.error(`✗ ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
});

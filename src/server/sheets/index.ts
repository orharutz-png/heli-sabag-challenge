import "server-only";
import path from "node:path";
import { env, SetupBlockedError } from "../env";
import { MockSheet } from "./mock";
import { GoogleSheet } from "./google";
import type { RegistrationSheet } from "./types";
import { normalizePrivateKey } from "./private-key";

const g = globalThis as unknown as { __cfSheet?: { key: string; sheet: RegistrationSheet } };

export function getSheet(): RegistrationSheet {
  const e = env();
  const key = `${e.SHEETS_MODE}:${e.CONFIG_PROFILE}:${e.DATA_DIR}`;
  if (g.__cfSheet?.key === key) return g.__cfSheet.sheet;
  let sheet: RegistrationSheet;
  if (e.SHEETS_MODE === "google") {
    if (!e.GOOGLE_SHEETS_SPREADSHEET_ID || !e.GOOGLE_SERVICE_ACCOUNT_EMAIL || !e.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY) {
      throw new SetupBlockedError("sheets", "Google Sheets credentials are not configured");
    }
    sheet = new GoogleSheet(e.GOOGLE_SHEETS_SPREADSHEET_ID, e.GOOGLE_SERVICE_ACCOUNT_EMAIL, normalizePrivateKey(e.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY));
  } else {
    if (e.APP_ENV === "production") throw new SetupBlockedError("sheets", "Mock sheet cannot be used in production");
    sheet = new MockSheet(e.APP_ENV === "test" ? null : path.join(e.DATA_DIR, `mock-sheet.${e.CONFIG_PROFILE}.json`));
  }
  g.__cfSheet = { key, sheet };
  return sheet;
}

/** Tests only. */
export function setSheetForTests(sheet: RegistrationSheet | null) {
  g.__cfSheet = sheet ? { key: (() => { const e = env(); return `${e.SHEETS_MODE}:${e.CONFIG_PROFILE}:${e.DATA_DIR}`; })(), sheet } : undefined;
}

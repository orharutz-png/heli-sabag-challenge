import { createPrivateKey } from "node:crypto";
import { SheetError } from "./types";

/**
 * Accepts the service-account private key in the forms people actually paste into a host's env UI:
 *  - the PEM itself, with real newlines or with literal "\n" escapes
 *  - the PEM wrapped in quotes (copied straight out of the JSON file)
 *  - the whole service-account JSON file
 * Throws a SheetError with a non-secret reason when it still isn't a usable key.
 * Never includes any part of the key in an error message.
 */
export function normalizePrivateKey(raw: string): string {
  let v = raw.trim();
  if (v.startsWith("{")) {
    try {
      const json = JSON.parse(v) as { private_key?: unknown };
      if (typeof json.private_key === "string") v = json.private_key;
    } catch {
      throw new SheetError("GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY looks like JSON but could not be parsed");
    }
  }
  v = v.trim();
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
  v = v.replace(/\\r/g, "").replace(/\\n/g, "\n").replace(/\r/g, "").trim();
  // Some UIs collapse newlines into spaces: rebuild the PEM body if so.
  const m = /^-----BEGIN PRIVATE KEY-----\s*([\s\S]*?)\s*-----END PRIVATE KEY-----$/.exec(v);
  if (!m) {
    throw new SheetError("GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY is not a PEM private key (missing BEGIN/END PRIVATE KEY lines)");
  }
  const body = m[1]!.replace(/\s+/g, "");
  const lines = body.match(/.{1,64}/g) ?? [];
  const pem = `-----BEGIN PRIVATE KEY-----\n${lines.join("\n")}\n-----END PRIVATE KEY-----\n`;
  try {
    createPrivateKey(pem);
  } catch {
    throw new SheetError("GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY could not be parsed (the value is incomplete or corrupted)");
  }
  return pem;
}

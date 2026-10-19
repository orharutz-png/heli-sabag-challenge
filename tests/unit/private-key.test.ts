import { describe, expect, it } from "vitest";
import { generateKeyPairSync } from "node:crypto";
import { normalizePrivateKey } from "@/server/sheets/private-key";

const { privateKey: pem } = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs8", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } });
const escaped = pem.replace(/\n/g, "\\n");

describe("service-account private key normalization", () => {
  it.each([
    ["real newlines", pem],
    ["literal \\n escapes (as in the JSON file)", escaped],
    ["wrapped in double quotes", `"${escaped}"`],
    ["surrounding whitespace", `  \n${pem}\n  `],
    ["newlines collapsed into spaces", pem.replace(/\n/g, " ")],
    ["whole service-account JSON pasted", JSON.stringify({ type: "service_account", client_email: "x@y", private_key: pem })],
    ["Windows line endings", pem.replace(/\n/g, "\r\n")],
  ])("accepts %s", (_label, input) => {
    const out = normalizePrivateKey(input);
    expect(out.startsWith("-----BEGIN PRIVATE KEY-----\n")).toBe(true);
    expect(out.trim().endsWith("-----END PRIVATE KEY-----")).toBe(true);
  });

  it("rejects a value without PEM markers, without echoing it", () => {
    try {
      normalizePrivateKey("SECRET-LOOKING-VALUE-123");
      throw new Error("should throw");
    } catch (e) {
      expect((e as Error).message).toMatch(/missing BEGIN\/END/);
      expect((e as Error).message).not.toContain("SECRET-LOOKING-VALUE-123");
    }
  });

  it("rejects a truncated key with a clear reason", () => {
    const truncated = pem.slice(0, 200) + "\n-----END PRIVATE KEY-----\n";
    expect(() => normalizePrivateKey(truncated)).toThrow(/incomplete or corrupted/);
  });
});

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createPortalSession, createRegistrationReceipt, hasPortalSession, readRegistrationReceipt } from "@/server/session";
import { signToken, verifyToken } from "@/server/signing";

const NOW = Date.parse("2026-10-18T09:00:00Z");

beforeEach(() => {
  process.env.PORTAL_PASSWORD = "first-password";
  process.env.SESSION_SECRET = "x".repeat(40);
});
afterEach(() => {
  delete process.env.PORTAL_PASSWORD;
  delete process.env.SESSION_SECRET;
});

describe("signed tokens", () => {
  it("reject tampering and expiry", () => {
    const t = signToken({ a: 1, exp: NOW + 1000 }, "secret");
    expect(verifyToken(t, "secret", NOW)).toMatchObject({ a: 1 });
    expect(verifyToken(t, "other", NOW)).toBeNull();
    const [body, sig] = t.split(".");
    const forged = Buffer.from(JSON.stringify({ a: 2, exp: NOW + 1000 })).toString("base64url");
    expect(verifyToken(`${forged}.${sig}`, "secret", NOW)).toBeNull();
    expect(verifyToken(`${body}.`, "secret", NOW)).toBeNull();
    expect(verifyToken(t, "secret", NOW + 1000)).toBeNull();
  });
});

describe("portal session", () => {
  it("is valid for the same cohort and password", () => {
    const s = createPortalSession("c1", NOW);
    expect(hasPortalSession(s.value, "c1", NOW)).toBe(true);
  });
  it("is invalidated by a new cohort", () => {
    const s = createPortalSession("c1", NOW);
    expect(hasPortalSession(s.value, "c2", NOW)).toBe(false);
  });
  it("is invalidated by changing the shared password", () => {
    const s = createPortalSession("c1", NOW);
    process.env.PORTAL_PASSWORD = "second-password";
    expect(hasPortalSession(s.value, "c1", NOW)).toBe(false);
  });
  it("refuses to work without secrets configured", () => {
    delete process.env.SESSION_SECRET;
    expect(() => createPortalSession("c1", NOW)).toThrow(/SESSION_SECRET/);
  });
});

describe("registration receipt", () => {
  it("binds to cohort and cannot be used as a portal session", () => {
    const r = createRegistrationReceipt("rid-1", "c1", "free", NOW);
    expect(readRegistrationReceipt(r.value, "c1", NOW)?.rid).toBe("rid-1");
    expect(readRegistrationReceipt(r.value, "c2", NOW)).toBeNull();
    expect(hasPortalSession(r.value, "c1", NOW)).toBe(false);
  });
});

describe("v1.1 registration receipt", () => {
  it("carries the signed existing flag only when set", () => {
    const plain = createRegistrationReceipt("rid-1", "c1", "free", NOW);
    expect(readRegistrationReceipt(plain.value, "c1", NOW)?.x).toBeUndefined();
    const existing = createRegistrationReceipt("rid-1", "c1", "free", NOW, true);
    expect(readRegistrationReceipt(existing.value, "c1", NOW)?.x).toBe(1);
  });
});

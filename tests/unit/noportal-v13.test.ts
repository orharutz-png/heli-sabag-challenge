import { describe, expect, it } from "vitest";
import { resolveConfig } from "@/config/resolve";
import { raw, withChanges } from "../helpers/config";

describe("v1.3 portalEnabled: optional, ON by default", () => {
  it("every existing config keeps the portal (default true)", () => {
    for (const c of [raw.free, raw.paid, raw.manual, raw.blocks, raw.progress]) {
      expect(resolveConfig(c).portalEnabled).toBe(true);
    }
  });
  it("demo-noportal turns it off and needs no portal labels", () => {
    const r = resolveConfig(raw.noPortal);
    expect(r.portalEnabled).toBe(false);
    expect(r.thankYou.portalLabel).toBeUndefined();
    expect(r.thankYou.passwordLabel).toBeUndefined();
  });
  it("with the portal enabled, portalLabel and passwordLabel stay required", () => {
    const missing = withChanges(raw.free, (c) => {
      delete (c.thankYou as { portalLabel?: string }).portalLabel;
      delete (c.thankYou as { passwordLabel?: string }).passwordLabel;
    });
    expect(() => resolveConfig(missing)).toThrow(/thankYou\.portalLabel is required while the portal is enabled/);
    expect(() => resolveConfig(missing)).toThrow(/thankYou\.passwordLabel is required/);
  });
});

describe("v1.3 WhatsApp invite link", () => {
  const ok = (url: string) => () => resolveConfig(withChanges(raw.free, (c) => { c.whatsapp = { groupUrl: url }; }));
  it("accepts the bare invite and WhatsApp's share parameters", () => {
    expect(ok("https://chat.whatsapp.com/AbC123")).not.toThrow();
    expect(ok("https://chat.whatsapp.com/GHpaARXMlhIIuNRQf79is2?s=cl&p=i&mlu=4&ilr=4&iam=2")).not.toThrow();
    expect(ok("https://chat.whatsapp.com/AbC123?mode=r_c")).not.toThrow();
  });
  it("still rejects anything that is not a plain chat.whatsapp.com invite", () => {
    for (const bad of [
      "http://chat.whatsapp.com/AbC123",
      "https://chat.whatsapp.com.evil.example/AbC123",
      "https://evil.example/?u=https://chat.whatsapp.com/AbC123",
      "https://chat.whatsapp.com/AbC123?x=<script>",
      "https://chat.whatsapp.com/AbC123?x=1&y=\"onload",
      "https://chat.whatsapp.com/AbC123#frag",
      "https://chat.whatsapp.com/AbC123?",
      "https://chat.whatsapp.com/AbC123?=1",
      "javascript:alert(1)//chat.whatsapp.com/AbC123",
      "https://chat.whatsapp.com/",
    ]) {
      expect(ok(bad), bad).toThrow(/invite link/);
    }
  });
});

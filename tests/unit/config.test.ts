import { describe, expect, it } from "vitest";
import { resolveConfig, ConfigError } from "@/config/resolve";
import { raw, withChanges } from "../helpers/config";

const expectIssue = (input: Parameters<typeof resolveConfig>[0], text: RegExp) => {
  try {
    resolveConfig(input);
  } catch (e) {
    expect(e).toBeInstanceOf(ConfigError);
    expect((e as ConfigError).issues.join("\n")).toMatch(text);
    return;
  }
  throw new Error("expected ConfigError");
};

describe("client config validation", () => {
  it("all demo profiles are valid", () => {
    for (const c of Object.values(raw)) expect(() => resolveConfig(c)).not.toThrow();
  });
  it("keeps copy verbatim (no trimming)", () => {
    const c = resolveConfig(withChanges(raw.free, (x) => (x.landing.hero.title = "  כותרת  עם רווחים ")));
    expect(c.landing.hero.title).toBe("  כותרת  עם רווחים ");
  });
  it("rejects unsupported video hosts", () => {
    expectIssue(withChanges(raw.free, (x) => (x.days[0]!.content!.videos = [{ url: "https://example.com/v.mp4" }])), /videos\[0\].*Unsupported/);
  });
  it("rejects DST-ambiguous times", () => {
    expectIssue(withChanges(raw.free, (x) => (x.days[0]!.opensAt = "2026-10-25T01:15")), /ambiguous/);
  });
  it("rejects days out of order", () => {
    expectIssue(withChanges(raw.free, (x) => (x.days[1]!.opensAt = "2026-10-01T20:00")), /chronological/);
  });
  it("rejects portal closing before the last day", () => {
    expectIssue(withChanges(raw.free, (x) => (x.schedule.portalClosesAt = "2026-10-26T20:00")), /after the last day/);
  });
  it("accepts a portal that never closes", () => {
    const c = resolveConfig(withChanges(raw.free, (x) => (x.schedule.portalClosesAt = null)));
    expect(c.resolvedSchedule.portalClosesAt).toBeNull();
  });
  it("paid mode requires payment settings; manual requires a checkout URL", () => {
    expectIssue(withChanges(raw.free, (x) => (x.registration.mode = "paid")), /requires registration.paid/);
    expectIssue(withChanges(raw.manual, (x) => (x.registration.paid!.manualCheckoutUrl = null)), /manualCheckoutUrl/);
  });
  it("rejects duplicate day ids and unsafe private file paths", () => {
    expectIssue(withChanges(raw.free, (x) => (x.days[1]!.id = "day-1")), /Duplicate day id/);
    expectIssue(
      withChanges(raw.free, (x) => (x.days[0]!.content!.files = [{ id: "f", label: "x", source: { type: "private", path: "../.env" } }])),
      /No \.\. in paths/,
    );
  });
  it("rejects non-WhatsApp group links and invalid sheet tab names", () => {
    expectIssue(withChanges(raw.free, (x) => (x.whatsapp.groupUrl = "https://evil.com/x")), /chat\.whatsapp\.com/);
    expectIssue(withChanges(raw.free, (x) => (x.challenge.sheetTabName = "a/b")), /tab names/);
  });
});

import { describe, expect, it } from "vitest";
import { isPortalClosed, isRegistrationOpen, nextUnlockAt, portalDays } from "@/lib/schedule";
import { resolveConfig } from "@/config/resolve";
import { freeCfg, raw, withChanges, jlm } from "../helpers/config";

const plus = (d: Date, ms: number) => new Date(d.getTime() + ms);
const MIN = 60_000;

describe("day unlocks (server time, Asia/Jerusalem)", () => {
  const cfg = freeCfg();
  const day3 = jlm("2026-10-19T20:00");
  const status = (now: Date) => portalDays(cfg, now).find((d) => d.id === "day-3")!.status;

  it("one minute before: locked", () => expect(status(plus(day3, -MIN))).toBe("locked"));
  it("one millisecond before: locked", () => expect(status(plus(day3, -1))).toBe("locked"));
  it("exactly at opensAt: open", () => expect(status(day3)).toBe("open"));
  it("one minute after: open", () => expect(status(plus(day3, MIN))).toBe("open"));

  it("unlock after the DST change uses winter offset (UTC+2)", () => {
    expect(cfg.days[4]!.opensAtDate.toISOString()).toBe("2026-10-27T18:00:00.000Z");
  });

  it("locked days carry public fields only — no private content anywhere in the payload", () => {
    const days = portalDays(cfg, jlm("2026-10-18T12:00"));
    const locked = days.filter((d) => d.status === "locked");
    expect(locked.map((d) => d.id)).toEqual(["day-3", "day-4", "day-5"]);
    for (const d of locked) expect(Object.keys(d).sort()).toEqual(["id", "index", "opensAt", "shortDescription", "status", "title"]);
    const json = JSON.stringify(days);
    expect(json).not.toContain("SECRET-DAY3-TASK");
    expect(json).not.toContain("secret-day-3-checklist");
    expect(json).not.toContain("תוכן נעול");
    expect(json.match(/youtube-nocookie/g)?.length).toBe(1); // only day 1's video
    expect(json.match(/player\.vimeo\.com/g)?.length).toBe(1); // only day 2's video
  });

  it("items that were not configured do not appear", () => {
    const d2 = portalDays(cfg, jlm("2026-10-18T12:00")).find((d) => d.id === "day-2")!;
    if (d2.status !== "open") throw new Error("day 2 should be open");
    expect(d2.content.files).toEqual([]);
    expect(d2.content.buttons).toEqual([]);
  });

  it("private files are exposed as server routes, never as public paths", () => {
    const d1 = portalDays(cfg, jlm("2026-10-18T12:00")).find((d) => d.id === "day-1")!;
    if (d1.status !== "open") throw new Error();
    expect(d1.content.files[0]!.href).toBe("/api/portal/files/day-1/workbook");
  });

  it("nextUnlockAt points to the next locked day", () => {
    expect(nextUnlockAt(cfg, jlm("2026-10-18T12:00"))?.toISOString()).toBe(day3.toISOString());
    expect(nextUnlockAt(cfg, jlm("2026-11-01T12:00"))).toBeNull();
  });
});

describe("registration and portal closure boundaries", () => {
  const cfg = freeCfg();
  const regClose = jlm("2026-10-20T23:59");
  const portalClose = jlm("2026-11-30T23:59");

  it("registration open before, closed at and after", () => {
    expect(isRegistrationOpen(cfg, plus(regClose, -1))).toBe(true);
    expect(isRegistrationOpen(cfg, regClose)).toBe(false);
    expect(isRegistrationOpen(cfg, plus(regClose, MIN))).toBe(false);
  });
  it("portal open before, closed at and after", () => {
    expect(isPortalClosed(cfg, plus(portalClose, -1))).toBe(false);
    expect(isPortalClosed(cfg, portalClose)).toBe(true);
  });
  it("portalClosesAt null never closes and opened days stay open", () => {
    const open = resolveConfig(withChanges(raw.free, (x) => (x.schedule.portalClosesAt = null)));
    const far = new Date("2035-01-01T00:00:00Z");
    expect(isPortalClosed(open, far)).toBe(false);
    expect(portalDays(open, far).every((d) => d.status === "open")).toBe(true);
  });
});

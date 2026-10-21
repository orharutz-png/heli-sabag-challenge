import { describe, expect, it } from "vitest";
import { resolveConfig } from "@/config/resolve";
import { parseDone, progressKey, accordionKey, serializeDone } from "@/components/Progress";
import { raw } from "../helpers/config";

describe("v1.2 config: everything optional and OFF by default", () => {
  it("existing configs have no accordion and no progress", () => {
    for (const c of [raw.free, raw.paid, raw.manual, raw.blocks]) {
      const r = resolveConfig(c);
      expect(r.portal.accordion).toBeUndefined();
      expect(r.portal.progress).toBeUndefined();
    }
  });
  it("enabling fills defaults (latest-open, Hebrew labels)", () => {
    const r = resolveConfig({ ...raw.free, portal: { ...raw.free.portal, accordion: { enabled: true }, progress: { completion: true } } });
    expect(r.portal.accordion).toEqual({ enabled: true, openByDefault: "latest-open" });
    expect(r.portal.progress?.meter).toBe(false);
    expect(r.portal.progress?.labels.done).toBe("סיימתי את המשימה");
    expect(r.portal.progress?.labels.meter).toContain("{x}");
  });
  it("partial labels keep the other defaults", () => {
    const r = resolveConfig({ ...raw.free, portal: { ...raw.free.portal, progress: { completion: true, labels: { done: "סיימתי!" } } } });
    expect(r.portal.progress?.labels).toMatchObject({ done: "סיימתי!", undo: "ביטול הסימון" });
  });
  it("meter without completion is a config error", () => {
    expect(() => resolveConfig({ ...raw.free, portal: { ...raw.free.portal, progress: { meter: true } } })).toThrow(/requires progress.completion/);
  });
});

describe("v1.2 progress storage", () => {
  it("keys are namespaced by client + cohort", () => {
    expect(progressKey("rotem-zakai:2026-pilot")).toBe("cf_progress:v1:rotem-zakai:2026-pilot");
    expect(accordionKey("a:b")).toBe("cf_accordion:v1:a:b");
    expect(progressKey("a:1")).not.toBe(progressKey("a:2"));
  });
  it("tolerates missing, corrupt and foreign data; ignores unknown day ids and duplicates", () => {
    expect(parseDone(null)).toEqual([]);
    expect(parseDone("{not json")).toEqual([]);
    expect(parseDone(JSON.stringify({ v: 2, done: ["day-1"] }))).toEqual([]);
    expect(parseDone(JSON.stringify({ v: 1, done: "day-1" }))).toEqual([]);
    expect(parseDone(JSON.stringify({ v: 1, done: ["day-1", "day-1", 7, "day-9"] }), ["day-1", "day-2"])).toEqual(["day-1"]);
  });
  it("round-trips without duplicates", () => {
    expect(parseDone(serializeDone(["day-2", "day-2", "day-1"]))).toEqual(["day-2", "day-1"]);
  });
});

import { latestOpenDayId } from "@/lib/schedule";
import { jlm } from "../helpers/config";

describe("v1.2 accordion default day", () => {
  const base = resolveConfig(raw.free);
  it("is the most recently unlocked day", () => {
    expect(latestOpenDayId(base, jlm("2026-10-18T12:00"))).toBe("day-2");
    expect(latestOpenDayId(base, jlm("2026-10-19T20:00"))).toBe("day-3");
  });
  it("is null before any day opens", () => expect(latestOpenDayId(base, jlm("2026-10-01T12:00"))).toBeNull());
  it("when several days unlocked together, it is the FIRST of them (newcomer starts at day 1)", () => {
    const same = resolveConfig({ ...raw.free, days: raw.free.days.map((d) => ({ ...d, opensAt: "2026-10-10T08:00" })) });
    expect(latestOpenDayId(same, jlm("2026-10-18T12:00"))).toBe("day-1");
  });
});

import { describe, expect, it } from "vitest";
import { zonedLocalToUtc, ScheduleTimeError } from "@/lib/time";

describe("Asia/Jerusalem conversion", () => {
  it("summer time is UTC+3", () => {
    expect(zonedLocalToUtc("2026-07-01T20:00").toISOString()).toBe("2026-07-01T17:00:00.000Z");
  });
  it("winter time is UTC+2", () => {
    expect(zonedLocalToUtc("2026-12-01T20:00").toISOString()).toBe("2026-12-01T18:00:00.000Z");
  });
  it("handles the days around the DST change (Oct 25 2026)", () => {
    expect(zonedLocalToUtc("2026-10-24T20:00").toISOString()).toBe("2026-10-24T17:00:00.000Z");
    expect(zonedLocalToUtc("2026-10-25T20:00").toISOString()).toBe("2026-10-25T18:00:00.000Z");
  });
  it("rejects an ambiguous fall-back time", () => {
    expect(() => zonedLocalToUtc("2026-10-25T01:30")).toThrowError(expect.objectContaining({ code: "ambiguous" }));
  });
  it("rejects a non-existent spring-forward time", () => {
    expect(() => zonedLocalToUtc("2027-03-26T02:30")).toThrowError(expect.objectContaining({ code: "nonexistent" }));
  });
  it("rejects bad formats and impossible dates", () => {
    expect(() => zonedLocalToUtc("2026-10-20 20:00")).toThrow(ScheduleTimeError);
    expect(() => zonedLocalToUtc("2026-02-30T10:00")).toThrowError(expect.objectContaining({ code: "invalid" }));
    expect(() => zonedLocalToUtc("2026-10-20T24:00")).toThrow(ScheduleTimeError);
  });
});

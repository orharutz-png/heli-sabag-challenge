import { afterEach, describe, expect, it } from "vitest";
import { resolveConfig, ConfigError } from "@/config/resolve";
import { portalDays, publicDays } from "@/lib/schedule";
import { blocksCfg, freeCfg, raw, withChanges, jlm } from "../helpers/config";

const issues = (input: Parameters<typeof resolveConfig>[0]) => {
  try {
    resolveConfig(input);
  } catch (e) {
    if (e instanceof ConfigError) return e.issues.join("\n");
    throw e;
  }
  return "";
};

describe("v1.1 config — backward compatibility", () => {
  it("v1.0 configs get defaults that keep v1.0 behavior", () => {
    const c = freeCfg();
    expect(c.schedule.datesConfirmed).toBe(true);
    expect(c.days.every((d) => d.content.blocks === undefined)).toBe(true);
    expect(c.thankYou.whatsappPendingText).toBeUndefined();
    expect(c.portal.localSaveNotice).toMatch(/רק בדפדפן הזה/);
    expect(publicDays(c).every((d) => typeof d.opensAt === "string")).toBe(true);
  });
  it("the v1.1 demo profile is valid", () => {
    expect(blocksCfg().days).toHaveLength(2);
  });
});

describe("v1.1 config — day blocks validation", () => {
  it("rejects legacy content that no block would display", () => {
    const msg = issues(withChanges(raw.blocks, (x) => (x.days[0]!.content.blocks = x.days[0]!.content.blocks!.filter((b) => b.kind !== "tasks"))));
    expect(msg).toMatch(/content.tasks is set but blocks has no "tasks" block/);
  });
  it("rejects intro paragraphs alongside blocks", () => {
    expect(issues(withChanges(raw.blocks, (x) => (x.days[0]!.content.intro = ["x"])))).toMatch(/text block instead/);
  });
  it("rejects duplicate exercise ids within a day", () => {
    const msg = issues(
      withChanges(raw.blocks, (x) => {
        const b = x.days[0]!.content.blocks!;
        b.push(b.find((y) => y.kind === "exercise")!);
      }),
    );
    expect(msg).toMatch(/Duplicate exercise id "compass"/);
  });
  it("rejects an exercise without questions", () => {
    const msg = issues(
      withChanges(raw.blocks, (x) => {
        const ex = x.days[0]!.content.blocks!.find((y) => y.kind === "exercise")!;
        if (ex.kind === "exercise" && ex.exercise.type === "questions") ex.exercise.questions = [];
      }),
    );
    expect(msg).toMatch(/questions/);
  });
});

describe("v1.1 security boundary", () => {
  const cfg = blocksCfg();
  const now = jlm("2026-10-20T12:00");

  it("open days carry their blocks; locked days carry no blocks or exercise text", () => {
    const days = portalDays(cfg, now);
    const d1 = days[0]!;
    expect(d1.status).toBe("open");
    if (d1.status === "open") expect(d1.content.blocks?.some((b) => b.kind === "exercise")).toBe(true);
    expect(days[1]!.status).toBe("locked");
    const json = JSON.stringify(days);
    for (const s of ["SECRET-BLOCKS-DAY2-TEXT", "SECRET-BLOCKS-EXERCISE", "SECRET-BLOCKS-QUESTION"]) expect(json).not.toContain(s);
  });

  it("unconfirmed dates are never published (opensAt is null), but unlocks still use them on the server", () => {
    for (const d of publicDays(cfg)) expect(d.opensAt).toBeNull();
    expect(portalDays(cfg, jlm("2026-12-30T08:59")).find((d) => d.id === "day-2")!.status).toBe("locked");
    expect(portalDays(cfg, jlm("2026-12-30T09:00")).find((d) => d.id === "day-2")!.status).toBe("open");
  });
});

describe("v1.1 landing props (client layer input)", () => {
  afterEach(() => {
    delete process.env.CONFIG_PROFILE;
  });

  it("contain public data only — no locked or private day content, no dates when unconfirmed", async () => {
    process.env.CONFIG_PROFILE = "demo-blocks";
    const { getLandingProps } = await import("@/platform/data");
    const props = await getLandingProps();
    const json = JSON.stringify(props);
    for (const s of ["SECRET-BLOCKS", "המצפן שלי", "פתיחה של יום 1", "content"]) expect(json).not.toContain(s);
    expect(props.schedule).toEqual({ datesConfirmed: false, startsAt: null });
    expect(props.registration.closesAt).toBeNull();
    expect(props.days.map((d) => d.opensAt)).toEqual([null, null]);
    expect(props.whatsappReady).toBe(false);
  });

  it("v1.0 configs still expose dates", async () => {
    process.env.CONFIG_PROFILE = "demo-free";
    const { getLandingProps } = await import("@/platform/data");
    const props = await getLandingProps();
    expect(props.schedule.startsAt).toBe("2026-10-14T17:00:00.000Z");
    expect(JSON.stringify(props)).not.toContain("SECRET-DAY3-TASK");
  });
});

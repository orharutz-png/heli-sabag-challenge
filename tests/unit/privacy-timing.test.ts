import { describe, expect, it } from "vitest";
import { waitUntilElapsed } from "@/server/http";

describe("waitUntilElapsed (registration timing floor)", () => {
  const run = async (startedAt: number, minMs: number, now: number) => {
    const slept: number[] = [];
    await waitUntilElapsed(startedAt, minMs, () => now, async (ms) => void slept.push(ms));
    return slept;
  };
  it("pads a fast response up to the minimum", async () => expect(await run(1000, 1500, 1200)).toEqual([1300]));
  it("does not delay a response that already took longer", async () => expect(await run(1000, 1500, 3000)).toEqual([]));
  it("is a no-op when disabled (0)", async () => expect(await run(1000, 0, 1000)).toEqual([]));
});

import { resolveConfig } from "@/config/resolve";
import demoBlocks from "../../config/demos/demo-blocks.config";

describe("v1.1.0/v1.1.1 config compatibility", () => {
  it("still accepts the deprecated thankYou.alreadyRegisteredText (ignored)", () => {
    const cfg = { ...demoBlocks, thankYou: { ...demoBlocks.thankYou, alreadyRegisteredText: "x" } };
    expect(() => resolveConfig(cfg)).not.toThrow();
  });
});

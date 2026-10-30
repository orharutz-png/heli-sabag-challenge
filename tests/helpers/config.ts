import demoFree from "../../config/demos/demo-free.config";
import demoPaid from "../../config/demos/demo-paid.config";
import demoManual from "../../config/demos/demo-manual.config";
import demoBlocks from "../../config/demos/demo-blocks.config";
import demoProgress from "../../config/demos/demo-progress.config";
import demoNoPortal from "../../config/demos/demo-noportal.config";
import demoPrelaunch from "../../config/demos/demo-prelaunch.config";
import { resolveConfig } from "@/config/resolve";
import type { ClientConfigInput } from "@/config/schema";

export const freeCfg = () => resolveConfig(demoFree);
export const paidCfg = () => resolveConfig(demoPaid);
export const manualCfg = () => resolveConfig(demoManual);
export const blocksCfg = () => resolveConfig(demoBlocks);
export const progressCfg = () => resolveConfig(demoProgress);
export const noPortalCfg = () => resolveConfig(demoNoPortal);
export const prelaunchCfg = () => resolveConfig(demoPrelaunch);
export const raw = { free: demoFree, paid: demoPaid, manual: demoManual, blocks: demoBlocks, progress: demoProgress, noPortal: demoNoPortal, prelaunch: demoPrelaunch };

export function withChanges(base: ClientConfigInput, fn: (c: ClientConfigInput) => void): ClientConfigInput {
  const copy = structuredClone(base);
  fn(copy);
  return copy;
}

/** Jerusalem local "YYYY-MM-DDTHH:mm" → Date */
export { zonedLocalToUtc as jlm } from "@/lib/time";

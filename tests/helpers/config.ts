import demoFree from "../../config/demos/demo-free.config";
import demoPaid from "../../config/demos/demo-paid.config";
import demoManual from "../../config/demos/demo-manual.config";
import { resolveConfig } from "@/config/resolve";
import type { ClientConfigInput } from "@/config/schema";

export const freeCfg = () => resolveConfig(demoFree);
export const paidCfg = () => resolveConfig(demoPaid);
export const manualCfg = () => resolveConfig(demoManual);
export const raw = { free: demoFree, paid: demoPaid, manual: demoManual };

export function withChanges(base: ClientConfigInput, fn: (c: ClientConfigInput) => void): ClientConfigInput {
  const copy = structuredClone(base);
  fn(copy);
  return copy;
}

/** Jerusalem local "YYYY-MM-DDTHH:mm" → Date */
export { zonedLocalToUtc as jlm } from "@/lib/time";

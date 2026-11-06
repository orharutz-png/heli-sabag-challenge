import "server-only";
import clientConfig from "../../client.config";
import demoFree from "../../config/demos/demo-free.config";
import demoPaid from "../../config/demos/demo-paid.config";
import demoManual from "../../config/demos/demo-manual.config";
import demoBlocks from "../../config/demos/demo-blocks.config";
import demoProgress from "../../config/demos/demo-progress.config";
import demoNoPortal from "../../config/demos/demo-noportal.config";
import demoPrelaunch from "../../config/demos/demo-prelaunch.config";
import demoPixel from "../../config/demos/demo-pixel.config";
import demoPrelaunchPixel from "../../config/demos/demo-prelaunch-pixel.config";
import demoPrelaunchWa from "../../config/demos/demo-prelaunch-wa.config";
import { resolveConfig, type ResolvedConfig } from "@/config/resolve";
import { env } from "./env";

const profiles = { client: clientConfig, "demo-free": demoFree, "demo-paid": demoPaid, "demo-manual": demoManual, "demo-blocks": demoBlocks, "demo-progress": demoProgress, "demo-noportal": demoNoPortal, "demo-prelaunch": demoPrelaunch, "demo-pixel": demoPixel, "demo-prelaunch-pixel": demoPrelaunchPixel, "demo-prelaunch-wa": demoPrelaunchWa };
const cache = new Map<string, ResolvedConfig>();

/** The active, validated client config (server-only — contains locked day content). */
export function getConfig(): ResolvedConfig {
  const profile = env().CONFIG_PROFILE;
  let cfg = cache.get(profile);
  if (!cfg) {
    cfg = resolveConfig(profiles[profile]);
    cache.set(profile, cfg);
  }
  return cfg;
}

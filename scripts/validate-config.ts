/**
 * Build-time validation: fails the build if client.config.ts (or any demo) is invalid —
 * bad dates, DST-ambiguous times, unsupported video hosts, out-of-order days, etc.
 */
import clientConfig from "../client.config";
import demoFree from "../config/demos/demo-free.config";
import demoPaid from "../config/demos/demo-paid.config";
import demoManual from "../config/demos/demo-manual.config";
import demoBlocks from "../config/demos/demo-blocks.config";
import demoProgress from "../config/demos/demo-progress.config";
import demoNoPortal from "../config/demos/demo-noportal.config";
import demoPrelaunch from "../config/demos/demo-prelaunch.config";
import demoPixel from "../config/demos/demo-pixel.config";
import demoPrelaunchPixel from "../config/demos/demo-prelaunch-pixel.config";
import demoPrelaunchWa from "../config/demos/demo-prelaunch-wa.config";
import { resolveConfig, ConfigError } from "../src/config/resolve";

const all = { "client.config.ts": clientConfig, "demo-free": demoFree, "demo-paid": demoPaid, "demo-manual": demoManual, "demo-blocks": demoBlocks, "demo-progress": demoProgress, "demo-noportal": demoNoPortal, "demo-prelaunch": demoPrelaunch, "demo-pixel": demoPixel, "demo-prelaunch-pixel": demoPrelaunchPixel, "demo-prelaunch-wa": demoPrelaunchWa };
let failed = false;
for (const [name, cfg] of Object.entries(all)) {
  try {
    const r = resolveConfig(cfg);
    console.log(`✓ ${name}: ${r.days.length} days, cohort ${r.challenge.cohortId}, mode ${r.registration.mode}`);
  } catch (e) {
    failed = true;
    console.error(`✗ ${name}\n${e instanceof ConfigError ? e.message : String(e)}`);
  }
}

// Client layer contract (static part; the runtime part is tests/e2e/client.contract.spec.ts)
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
const landingEntry = "client/landing/index.tsx";
if (!existsSync(landingEntry)) {
  failed = true;
  console.error(`✗ client layer: ${landingEntry} is missing`);
} else {
  const walk = (d: string): string[] => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));
  const src = walk("client/landing").filter((f) => /\.(tsx?|css)$/.test(f)).map((f) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1")).join("\n");
  const entry = readFileSync(landingEntry, "utf8");
  const problems: string[] = [];
  if (!/export\s+default\s/.test(entry) && !/\bas\s+default\b/.test(entry)) problems.push("index.tsx must have a default export");
  const usesDefault = /export\s*\{\s*DefaultLanding\s+as\s+default\s*\}/.test(entry);
  if (!usesDefault && (src.match(/<Registration[\s/>]/g) ?? []).length !== 1) problems.push("render <Registration /> exactly once");
  if (problems.length) {
    failed = true;
    console.error(`✗ client layer: ${problems.join("; ")}`);
  } else console.log(`✓ client layer: ${usesDefault ? "default landing" : "custom landing + single <Registration />"}`);
}
process.exit(failed ? 1 : 0);

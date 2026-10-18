/**
 * Build-time validation: fails the build if client.config.ts (or any demo) is invalid —
 * bad dates, DST-ambiguous times, unsupported video hosts, out-of-order days, etc.
 */
import clientConfig from "../client.config";
import demoFree from "../config/demos/demo-free.config";
import demoPaid from "../config/demos/demo-paid.config";
import demoManual from "../config/demos/demo-manual.config";
import { resolveConfig, ConfigError } from "../src/config/resolve";

const all = { "client.config.ts": clientConfig, "demo-free": demoFree, "demo-paid": demoPaid, "demo-manual": demoManual };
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
process.exit(failed ? 1 : 0);

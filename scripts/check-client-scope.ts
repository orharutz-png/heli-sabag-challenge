/**
 * Client repos: verify that only permitted paths changed since the template tag this repo was cloned from.
 * Usage: npm run check:scope   (reads the tag from package.json "version": vX.Y.Z)
 * Permitted: client.config.ts, client/**, public/<clientId>/**, private-files/<clientId>/**
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import clientConfig from "../client.config";

const tag = `v${JSON.parse(readFileSync("package.json", "utf8")).version}`;
const id = clientConfig.meta.clientId;
let changed: string[];
try {
  execFileSync("git", ["rev-parse", "--verify", "--quiet", `${tag}^{commit}`], { stdio: "ignore" });
  changed = execFileSync("git", ["diff", "--name-only", tag, "HEAD"], { encoding: "utf8" }).split("\n").filter(Boolean);
  changed.push(...execFileSync("git", ["diff", "--name-only", "HEAD"], { encoding: "utf8" }).split("\n").filter(Boolean));
  changed.push(...execFileSync("git", ["ls-files", "--others", "--exclude-standard"], { encoding: "utf8" }).split("\n").filter(Boolean));
} catch {
  console.error(`Template tag ${tag} not found in this repo. Fetch it: git fetch <template-remote> tag ${tag}`);
  process.exit(1);
}
const allowed = (f: string) =>
  f === "client.config.ts" || f.startsWith("client/") || f.startsWith(`public/${id}/`) || f.startsWith(`private-files/${id}/`);
const bad = [...new Set(changed)].filter((f) => !allowed(f));
console.log(`Template ${tag} · client ${id} · ${new Set(changed).size} changed file(s)`);
if (bad.length) {
  console.error(`\nOUTSIDE THE CLIENT LAYER (make these changes in the template instead):\n- ${bad.join("\n- ")}`);
  process.exit(1);
}
console.log("✓ Only permitted client paths changed.");

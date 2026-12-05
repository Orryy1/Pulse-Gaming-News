import fs from "node:fs";
import path from "node:path";

/**
 * The tests' environment: this process's, without what config.ts loaded from the live .env (5 Dec 2026: once the gate
 * imported spendcap, the live POLL_EXCLUDE reached every test and the weekly poll test failed in every gate run), and
 * pointing config.ts at a file that does not exist, so no live setting ever steers a test.
 */
export function testEnv(
  base: NodeJS.ProcessEnv = process.env,
  liveEnvFile = path.resolve(process.env.PULSE_ENV_FILE ?? ".env"),
  noFile = path.join(process.env.MERGE_GATE_SCRATCH ?? "D:\\pulse-data\\scratch", "merge-gate-no-env-file.env"),
): NodeJS.ProcessEnv {
  const loaded = new Set<string>();
  try {
    for (const line of fs.readFileSync(liveEnvFile, "utf8").split(/\r?\n/)) {
      const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/.exec(line);
      if (m) loaded.add(m[1]!);
    }
  } catch {
    /* no live .env: nothing was loaded */
  }
  const env: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries(base)) if (!loaded.has(k)) env[k] = v;
  env.PULSE_ENV_FILE = noFile;
  return env;
}

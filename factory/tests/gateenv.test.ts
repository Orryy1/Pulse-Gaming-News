import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

test("the merge gate's tests never see what the live .env set", async (t) => {
  const { testEnv } = await import("../src/tools/gateenv.ts");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gateenv-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, ".env");
  fs.writeFileSync(file, "POLL_EXCLUDE=grand theft auto\nexport SECRET_X=1\n# COMMENTED=1\n");
  const env = testEnv({ POLL_EXCLUDE: "grand theft auto", SECRET_X: "1", PATH: "p", COMMENTED: "kept" }, file);
  assert.equal(env.POLL_EXCLUDE, undefined);
  assert.equal(env.SECRET_X, undefined);
  assert.equal(env.PATH, "p");
  assert.equal(env.COMMENTED, "kept");
  assert.ok(env.PULSE_ENV_FILE && !fs.existsSync(env.PULSE_ENV_FILE));
});

test("the merge gate does not load config.ts (so the live .env never reaches the gate)", () => {
  const src = fs.readFileSync(path.join(import.meta.dirname, "../src/tools/merge-gate.ts"), "utf8");
  assert.doesNotMatch(src, /handsoff\/pulsewatch\.ts|\bconfig\.ts/);
  const r = fs.readFileSync(path.join(import.meta.dirname, "../src/handsoff/rendering.ts"), "utf8");
  assert.doesNotMatch(r, /^import /m);
});

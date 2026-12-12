import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const bashOk = spawnSync("bash", ["-c", "true"]).status === 0;

// 8-9 Dec 2026: a hand-copied commit crashed the live factory; only merge-gate merges may deploy.
test("gate_rev and gate_range accept merge-gate merges only", { skip: !bashOk }, (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gateonly-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const git = (...a: string[]) =>
    execFileSync("git", ["-C", dir, "-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", "-c", "core.hooksPath=/dev/null", ...a], { encoding: "utf8" }).trim();
  git("init", "-q", "-b", "claude/stage");
  git("commit", "-q", "--allow-empty", "-m", "base");
  const base = git("rev-parse", "HEAD");
  git("checkout", "-q", "-b", "claude/a/b");
  git("commit", "-q", "--allow-empty", "-m", "work");
  git("checkout", "-q", "claude/stage");
  git("merge", "-q", "--no-ff", "-m", "Merge claude/a/b into claude/stage (merge gate)", "claude/a/b");
  const good = git("rev-parse", "HEAD");
  git("commit", "-q", "--allow-empty", "-m", "Merge claude/x into claude/stage (merge gate)");
  const faked = git("rev-parse", "HEAD");
  git("commit", "-q", "--allow-empty", "-m", "Studio overhaul: hand-made");
  const bad = git("rev-parse", "HEAD");
  const gd = path.join(dir, ".git").split(path.sep).join("/");
  const script = path.join(import.meta.dirname, "..", "mac", "gate-only.sh").split(path.sep).join("/");
  const sh = (cmd: string) => spawnSync("bash", ["-c", `. "${script}"; ${cmd}`]).status;
  assert.equal(sh(`gate_rev "${gd}" ${good}`), 0, "a real --no-ff gate merge, nested branch name");
  assert.equal(sh(`gate_rev "${gd}" ${faked}`), 1, "a one-parent commit with a gate subject");
  assert.equal(sh(`gate_rev "${gd}" ${bad}`), 1);
  assert.equal(sh(`gate_range "${gd}" ${base} ${good}`), 0);
  assert.equal(sh(`gate_range "${gd}" ${base} ${bad}`), 1, "the tip is not a gate merge");
});

test("deploy.sh checks the gate before pushing", () => {
  const s = fs.readFileSync(path.join(import.meta.dirname, "..", "mac", "deploy.sh"), "utf8");
  assert.ok(s.indexOf(". mac/gate-only.sh") > 0 && s.indexOf(". mac/gate-only.sh") < s.indexOf("git push \"$remote\""));
});

// 9 Dec 2026: a restart left the old server holding the database, the new one exited in a second, and the loop rolled a
// good release back as "died at boot".
test("run.sh stops a leftover server first, takes its server down with it, and never blames a locked start", () => {
  const s = fs.readFileSync(path.join(import.meta.dirname, "..", "mac", "run.sh"), "utf8");
  const a = s.indexOf("stopping a leftover factory process");
  const b = s.indexOf("node --import tsx src/server.ts >> \"$log\" 2>&1 &");
  assert.ok(a >= 0 && b >= 0 && a < b);
  assert.ok(s.indexOf("trap '") < b, "the trap is set before the server starts");
  assert.match(s, /trap '\[ -n "\$child" \]/);
  assert.match(s, /database is in use/);
  assert.match(s, /\[ "\$locked" = 0 \]/);
});

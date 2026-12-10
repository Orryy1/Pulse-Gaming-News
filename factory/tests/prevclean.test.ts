import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const bashOk = spawnSync("bash", ["-c", "true"]).status === 0;
const fwd = (p: string) => p.split(path.sep).join("/");
/** A folder as a PATH entry: Git Bash on Windows reads "D:/x" as two entries, so the drive becomes /d. */
const pathEntry = (p: string) => fwd(p).replace(/^([A-Za-z]):[/]/, (_m, d: string) => `/${d.toLowerCase()}/`);

// The hook's outside calls, faked: the typecheck and npm pass, nothing restarts, and rsync is a small stand-in where the
// real one is missing (the PC's Git Bash): -a --delete with anchored --exclude, the only form the hook uses.
const SHIMS: Record<string, string> = {
  npx: "#!/bin/bash\nexit 0\n",
  npm: "#!/bin/bash\nexit 0\n",
  launchctl: "#!/bin/bash\nexit 0\n",
  curl: "#!/bin/bash\nexit 7\n",
  pgrep: "#!/bin/bash\nexit 1\n",
  rsync: `#!/bin/bash
ex=(); args=()
while [ $# -gt 0 ]; do
  case "$1" in
    --exclude) ex+=("\${2#/}"); shift 2 ;;
    -*) shift ;;
    *) args+=("$1"); shift ;;
  esac
done
src="\${args[0]%/}"; dst="\${args[1]%/}"
skip() { local e; for e in "\${ex[@]}"; do case "$1" in "$e" | "$e"/*) return 0 ;; esac; done; return 1; }
mkdir -p "$dst"
(cd "$dst" && find . -mindepth 1 -depth | sed 's#^\\./##') | while IFS= read -r p; do
  skip "$p" && continue
  [ -e "$src/$p" ] || rm -rf "$dst/$p"
done
(cd "$src" && find . -mindepth 1 | sed 's#^\\./##') | while IFS= read -r p; do
  skip "$p" && continue
  if [ -d "$src/$p" ]; then mkdir -p "$dst/$p"; else cp -p "$src/$p" "$dst/$p"; fi
done
`,
};

/** A Mac in a folder: repo.git holding two merge-gate releases, the live folder on the first plus a hand edit. */
function sandbox(dir: string, recorded: "a" | "none" | "unknown") {
  const work = path.join(dir, "work");
  fs.mkdirSync(path.join(work, "factory", "mac"), { recursive: true });
  fs.mkdirSync(path.join(work, "factory", "src"), { recursive: true });
  fs.copyFileSync(
    path.join(import.meta.dirname, "..", "mac", "gate-only.sh"),
    path.join(work, "factory", "mac", "gate-only.sh"),
  );
  fs.writeFileSync(path.join(work, "factory", "package-lock.json"), "{}\n");
  // The hook's "whole tree" check wants these two; git also keeps factory data (data/smoke), as the real repo does.
  fs.writeFileSync(path.join(work, "factory", "package.json"), "{}\n");
  fs.writeFileSync(path.join(work, "factory", "src", "server.ts"), "export {};\n");
  fs.mkdirSync(path.join(work, "factory", "data", "smoke"), { recursive: true });
  fs.writeFileSync(path.join(work, "factory", "data", "smoke", "tool.mts"), "export {};\n");
  const git = (...a: string[]) =>
    execFileSync(
      "git",
      [
        "-C",
        work,
        "-c",
        "user.name=t",
        "-c",
        "user.email=t@t",
        "-c",
        "commit.gpgsign=false",
        "-c",
        "core.hooksPath=/dev/null",
        "-c",
        "core.autocrlf=false",
        ...a,
      ],
      { encoding: "utf8" },
    ).trim();
  const release = (branch: string, text: string) => {
    git("checkout", "-q", "-b", branch);
    fs.writeFileSync(path.join(work, "factory", "src", "card.ts"), text);
    git("add", "-A");
    git("commit", "-q", "-m", "work");
    git("checkout", "-q", "claude/stage");
    git(
      "merge",
      "-q",
      "--no-ff",
      "-m",
      `Merge ${branch} into claude/stage (merge gate)`,
      branch,
    );
    return git("rev-parse", "HEAD");
  };
  git("init", "-q", "-b", "claude/stage");
  git("add", "-A");
  git("commit", "-q", "-m", "base");
  const a = release("claude/a", "export const card = 'release A';\n");
  const b = release("claude/b", "export const card = 'release B';\n");
  const root = path.join(dir, "root");
  fs.mkdirSync(root);
  execFileSync("git", [
    "clone",
    "-q",
    "--bare",
    work,
    path.join(root, "repo.git"),
  ]);
  execFileSync("git", [
    "--git-dir",
    path.join(root, "repo.git"),
    "update-ref",
    "refs/heads/claude/epic-pasteur-7s143q",
    b,
  ]);
  // As on the Mac: files leave git byte for byte (a Windows git would turn LF into CRLF on the way out).
  execFileSync("git", ["--git-dir", path.join(root, "repo.git"), "config", "core.autocrlf", "false"]);
  // The live folder runs release A, plus a file written straight into it on the Mac and never committed.
  const live = path.join(root, "factory");
  fs.mkdirSync(path.join(live, "src"), { recursive: true });
  fs.mkdirSync(path.join(live, "mac"), { recursive: true });
  fs.mkdirSync(path.join(live, "data", "admin"), { recursive: true });
  fs.mkdirSync(path.join(live, "node_modules"), { recursive: true });
  fs.writeFileSync(path.join(live, "node_modules", "x.js"), "\n");
  fs.copyFileSync(
    path.join(work, "factory", "mac", "gate-only.sh"),
    path.join(live, "mac", "gate-only.sh"),
  );
  fs.writeFileSync(path.join(live, "package-lock.json"), "{}\n");
  fs.writeFileSync(path.join(live, "package.json"), "{}\n");
  fs.writeFileSync(path.join(live, "src", "server.ts"), "export {};\n");
  fs.mkdirSync(path.join(live, "data", "logs"), { recursive: true });
  fs.writeFileSync(path.join(live, "data", "logs", "factory.log"), "a log line\n");
  fs.writeFileSync(
    path.join(live, "src", "card.ts"),
    "export const card = 'release A';\n",
  );
  fs.writeFileSync(
    path.join(live, "src", "handmade3d.tsx"),
    "export const kicker = '3D GTA METROPOLIS';\n",
  );
  fs.writeFileSync(
    path.join(live, "data", "keep.txt"),
    "the factory's own data\n",
  );
  // As on the Mac, the live folder was written at the last deploy, well before this one. A real rsync (Linux CI) skips a
  // file whose size and time match, and 'release A' and 'release B' are the same size, so files written this second
  // would look unchanged and the deploy would leave release A live (CI failures 10 Dec 2026).
  const hourAgo = new Date(Date.now() - 3_600_000);
  const backdate = (p: string): void => {
    for (const e of fs.readdirSync(p, { withFileTypes: true })) {
      const q = path.join(p, e.name);
      if (e.isDirectory()) backdate(q);
      fs.utimesSync(q, hourAgo, hourAgo);
    }
  };
  backdate(live);
  if (recorded === "a") fs.writeFileSync(path.join(live, "data", "admin", "release"), `${a}\n`);
  // A commit the repo never had.
  if (recorded === "unknown")
    fs.writeFileSync(path.join(live, "data", "admin", "release"), `${"0123456789abcdef".repeat(2)}01234567\n`);
  const shims = path.join(dir, "shims");
  fs.mkdirSync(shims);
  // Real rsync only off Windows (a Windows rsync reads "C:" in a path as a host name).
  const realRsync = process.platform !== "win32" && spawnSync("bash", ["-c", "command -v rsync"]).status === 0;
  for (const [name, body] of Object.entries(SHIMS)) {
    if (name === "rsync" && realRsync) continue;
    fs.writeFileSync(path.join(shims, name), body, { mode: 0o755 });
  }
  return { root, live, prev: path.join(root, "factory-prev"), shims, a, b };
}

function deploy(s: ReturnType<typeof sandbox>) {
  const hook = fwd(path.join(import.meta.dirname, "..", "mac", "post-receive"));
  return spawnSync(
    "bash",
    ["-c", `export PATH="${pathEntry(s.shims)}:$PATH"; bash "${hook}"`],
    {
      input: `${s.a} ${s.b} refs/heads/claude/epic-pasteur-7s143q\n`,
      encoding: "utf8",
      env: {
        ...process.env,
        PULSE_ROOT: fwd(s.root),
        PULSE_SERVICE: "test.pulse",
        PULSE_PORT: "1",
        PULSE_DEPLOY_FORCE: "1",
        // The hook puts Homebrew first on PATH; the sandbox's stand-ins go there instead, so a Mac run never typechecks for real.
        PULSE_PREPATH: pathEntry(s.shims),
      },
    },
  );
}

test(
  "a deploy keeps the running release as git has it in factory-prev, never the live folder's hand edits",
  { skip: !bashOk },
  (t) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "prevclean-"));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const s = sandbox(dir, "a");
    const r = deploy(s);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    // The new release is live; the factory's data stays; the hand edit is gone from both folders.
    assert.match(
      fs.readFileSync(path.join(s.live, "src", "card.ts"), "utf8"),
      /release B/,
    );
    assert.ok(fs.existsSync(path.join(s.live, "data", "keep.txt")));
    assert.ok(!fs.existsSync(path.join(s.live, "src", "handmade3d.tsx")));
    // factory-prev is release A from git: what a rollback restores.
    assert.match(
      fs.readFileSync(path.join(s.prev, "src", "card.ts"), "utf8"),
      /release A/,
    );
    assert.ok(
      !fs.existsSync(path.join(s.prev, "src", "handmade3d.tsx")),
      "a rollback would bring the hand edit back",
    );
    assert.ok(!fs.existsSync(path.join(s.prev, "data")));
    // The deploy says what it did not keep.
    assert.match(r.stdout, /the live folder differs from .{9} in git in 1 place\(s\)/);
    assert.match(r.stdout, /handmade3d\.tsx/);
    // The factory's own data (its logs on the Mac, git's data/smoke) is never reported as a hand edit.
    assert.doesNotMatch(r.stdout, /factory[/]data[/:]/);
    assert.ok(fs.existsSync(path.join(s.prev, "src", "server.ts")));
  },
);

test(
  "with no release recorded the deploy keeps the live folder as before",
  { skip: !bashOk },
  (t) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "prevclean-"));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const s = sandbox(dir, "none");
    const r = deploy(s);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(
      fs.readFileSync(path.join(s.prev, "src", "card.ts"), "utf8"),
      /release A/,
    );
    assert.ok(fs.existsSync(path.join(s.prev, "src", "handmade3d.tsx")));
    assert.match(
      fs.readFileSync(path.join(s.live, "src", "card.ts"), "utf8"),
      /release B/,
    );
  },
);

test("a release git does not know keeps the live folder, as before", { skip: !bashOk }, (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "prevclean-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const s = sandbox(dir, "unknown");
  const r = deploy(s);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.ok(fs.existsSync(path.join(s.prev, "src", "handmade3d.tsx")));
  assert.match(fs.readFileSync(path.join(s.live, "src", "card.ts"), "utf8"), /release B/);
});

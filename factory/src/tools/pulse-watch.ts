// The Pulse hands-off watch (25 Nov 2026): replaces the hourly Claude watch with a script. Run every 15 minutes by
// the Windows task "Pulse watch" (windows/handsoff/register-pulse-watch.cmd). Each run gathers facts with no model
// (one ssh to the Mac mini, the PC orchestrator, the PC watchdog's files), turns them into faults
// (src/handsoff/pulsewatch.ts) and lets the gate (src/handsoff/gate.ts) decide. Only a fault that is new, or still
// there long after a fix session went to it, starts a headless `claude -p` session, at most HANDSOFF_MAX_PER_DAY a
// day. Every decision is a line in decisions.jsonl.
//
//   node --import tsx src/tools/pulse-watch.ts [--shadow|--live] [--dir D:\pulse-data\handsoff\pulse-watch]
//
// --shadow (the default until the switch-over): decides and logs what it would do (the prompt it would send is kept),
// launches nothing, writes nothing to the inbox and thins no snapshots. --live does all three.
// Environment: HANDSOFF_MODE=live|shadow, HANDSOFF_MAX_PER_DAY (6), HANDSOFF_MODEL (opus), CLAUDE_EXE,
// PULSE_FIX_CWD (where a fix session starts: C:\Users\MORR\gaming-studio\pulse-gaming).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  DEFAULT_POLICY,
  alive,
  buildPrompt,
  decide,
  launchClaude,
  loadState,
  logDecision,
  saveState,
  stopIfOverdue,
  undoLaunch,
  checkSignIn,
  SignInError,
  writeInboxItem,
  type Fault,
} from "../handsoff/gate.ts";
import {
  allFaults,
  macFactsFrom,
  parseSections,
  type PcFacts,
  type SlotPlan,
  type StatusMemory,
} from "../handsoff/pulsewatch.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const factory = path.resolve(here, "../..");
const args = process.argv.slice(2);
const flag = (n: string) => {
  const i = args.indexOf(`--${n}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const mode = args.includes("--live")
  ? "live"
  : args.includes("--shadow")
    ? "shadow"
    : (process.env.HANDSOFF_MODE ?? "shadow");
const shadow = mode !== "live";
const dir =
  flag("dir") ??
  process.env.HANDSOFF_DIR ??
  "D:\\pulse-data\\handsoff\\pulse-watch";
// Shadow and live keep separate state, so faults met in shadow still get real sessions after the switch.
const stateFile = path.join(
  dir,
  shadow ? "state-shadow.json" : "state-live.json",
);
const logFile = path.join(dir, "decisions.jsonl");
const sessions = path.join(dir, "sessions");
const INBOX = path.join(os.homedir(), "Desktop", "Do when home");
const ORCH = "C:\\Claude\\orchestrator";
const PCA = "C:\\Claude\\analytics\\pc";
const CLAUDE_EXE =
  process.env.CLAUDE_EXE ??
  path.join(os.homedir(), ".local", "bin", "claude.exe");
const FIX_CWD =
  process.env.PULSE_FIX_CWD ?? "C:\\Users\\MORR\\gaming-studio\\pulse-gaming";
const policy = {
  ...DEFAULT_POLICY,
  maxLaunchesPerDay: Number(
    process.env.HANDSOFF_MAX_PER_DAY ?? DEFAULT_POLICY.maxLaunchesPerDay,
  ),
};
const MAX_RUN_MIN = 90;

function readJson<T>(file: string): T | undefined {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8")) as T;
  } catch {
    return undefined;
  }
}

/** One run at a time: a lock held by a live run is respected; one a crashed run left behind expires after 30 minutes. */
function lock(): boolean {
  fs.mkdirSync(dir, { recursive: true });
  const f = path.join(dir, "run.lock");
  try {
    const st = fs.statSync(f);
    const holder = Number(fs.readFileSync(f, "utf8"));
    let held = false;
    try {
      if (holder) process.kill(holder, 0);
      held = Boolean(holder);
    } catch {
      held = false;
    }
    if (held && Date.now() - st.mtimeMs < 30 * 60_000) return false;
  } catch {
    /* no lock */
  }
  fs.writeFileSync(f, String(process.pid));
  return true;
}
function unlock(): void {
  fs.rmSync(path.join(dir, "run.lock"), { force: true });
}

function gatherMac(): ReturnType<typeof macFactsFrom> {
  const probe = fs
    .readFileSync(
      path.join(factory, "src", "handsoff", "pulse-mac-probe.sh"),
      "utf8",
    )
    .replace(/\r\n/g, "\n");
  const r = spawnSync(
    "ssh",
    ["-o", "BatchMode=yes", "-o", "ConnectTimeout=15", "pulse-mac", "bash -s"],
    {
      input: probe,
      encoding: "utf8",
      timeout: 150_000,
      windowsHide: true,
      maxBuffer: 32 * 1024 * 1024,
    },
  );
  const facts = macFactsFrom(parseSections(r.stdout ?? ""));
  if (!facts.reachable)
    facts.error =
      `${r.error?.message ?? ""} exit ${r.status} ${(r.stderr ?? "").slice(0, 300)}`.trim();
  return facts;
}

function slotPlan(env: string): SlotPlan | undefined {
  if (!env.trim()) return undefined;
  const envFile = path.join(dir, "slotenv.env");
  fs.writeFileSync(envFile, env);
  const r = spawnSync(
    process.execPath,
    ["--import", "tsx", path.join("src", "tools", "slotplan.ts")],
    {
      cwd: factory,
      encoding: "utf8",
      timeout: 180_000,
      windowsHide: true,
      env: {
        PATH: process.env.PATH ?? "",
        SystemRoot: process.env.SystemRoot ?? "C:\\Windows",
        PULSE_ENV_FILE: envFile,
      },
    },
  );
  try {
    return JSON.parse(r.stdout) as SlotPlan;
  } catch {
    return undefined;
  }
}

function gatherPc(): PcFacts {
  // The orchestrator's own files, read directly (as the orchestrator chat asked): `orch status` takes its state lock
  // and can wait minutes behind another caller. leases.json is written whole; a read mid-write is skipped this run.
  const o =
    readJson<{ leases?: PcFacts["leases"]; waiting?: PcFacts["waiting"] }>(
      path.join(ORCH, "state", "leases.json"),
    ) ?? {};
  const codex = readJson<{
    allowed?: boolean;
    limit_hit?: string | null;
    used?: number;
  }>(path.join(ORCH, "state", "codex_usage.json"));
  const faults = readJson<{ at?: string; faults?: PcFacts["watchdogFaults"] }>(
    path.join(PCA, "faults.json"),
  );
  const loops = readJson<{
    tasks?: {
      taskId: string;
      runs?: { status: string; started_at: string; error?: string | null }[];
    }[];
  }>(path.join(PCA, "loop_runs.json"));
  const budget = readJson<{ weekly?: number }>(
    path.join(ORCH, "state", "claude_budget.json"),
  );
  return {
    leases: o.leases ?? [],
    waiting: o.waiting ?? [],
    watchdogFaults: faults?.faults ?? [],
    watchdogAt: faults?.at,
    budgetPct: typeof budget?.weekly === "number" ? budget.weekly : undefined,
    codexHold:
      codex && (codex.allowed === false || codex.limit_hit)
        ? `Codex not allowed now (${codex.limit_hit ?? "over its pace"}, ${codex.used ?? "?"}% of the week)`
        : undefined,
    taskRuns: (loops?.tasks ?? [])
      .filter((t) => t.taskId.startsWith("pulse-") && t.runs?.length)
      .map((t) => ({ taskId: t.taskId, ...t.runs![0]! })),
    orchHistory: historyTail(path.join(ORCH, "state", "history.jsonl")),
  };
}

/** The orchestrator's last 200 finished jobs. */
function historyTail(file: string): NonNullable<PcFacts["orchHistory"]> {
  try {
    const st = fs.statSync(file);
    const fd = fs.openSync(file, "r");
    const len = Math.min(st.size, 200_000);
    const buf = Buffer.alloc(len);
    fs.readSync(fd, buf, 0, len, st.size - len);
    fs.closeSync(fd);
    return buf
      .toString("utf8")
      .split("\n")
      .slice(-200)
      .flatMap((l) => {
        try {
          const x = JSON.parse(l) as NonNullable<
            PcFacts["orchHistory"]
          >[number];
          return typeof x.end === "number" ? [x] : [];
        } catch {
          return [];
        }
      });
  } catch {
    return [];
  }
}

async function main(): Promise<void> {
  if (!lock()) {
    console.log("another watch run is still going");
    return;
  }
  const started = Date.now();
  try {
    const now = new Date();
    const prev = loadState(stateFile);
    const notes: string[] = [];
    // The last fix session: finished, or overdue (ours only, ended after MAX_RUN_MIN).
    let running = alive(prev.running);
    if (
      prev.running &&
      running &&
      stopIfOverdue(prev.running, now, MAX_RUN_MIN)
    ) {
      notes.push(
        `ended fix session ${prev.running.pid}: over ${MAX_RUN_MIN} min`,
      );
      running = false;
    }
    if (prev.running && !running) {
      notes.push(
        `fix session ${prev.running.pid} (${prev.running.keys.join(", ")}) finished`,
      );
      prev.running = undefined;
    }
    const mac = gatherMac();
    // The last good plan stands in for a run where it could not be worked out (a slow PC), so slot faults do not flap.
    const fresh = mac.reachable ? slotPlan(mac.slotEnv) : undefined;
    const cached = prev.extra.plan as { at: string; plan: SlotPlan } | undefined;
    const plan =
      fresh ??
      (cached && now.getTime() - Date.parse(cached.at) < 6 * 3600_000 ? cached.plan : undefined);
    const pc = gatherPc();
    const memory = (prev.extra.status ?? {}) as StatusMemory;
    const found = allFaults(mac, pc, plan, memory, now);
    const faults: Fault[] = [...found.faults];
    if (mac.reachable && !fresh)
      faults.push({
        key: "slot-plan",
        severity: "warn",
        what: "Could not work out the day's slot plan from the Mac's settings",
      });
    const d = decide(prev, faults, now, policy, {
      running,
      budgetPct: pc.budgetPct,
      shadow,
    });
    d.state.extra = {
      ...d.state.extra,
      status: found.memory,
      ...(fresh ? { plan: { at: now.toISOString(), plan: fresh } } : {}),
    };

    // Disk: thin Time Machine's local snapshots under 40 GB (owner's standing OK, 18 Nov). Nothing is deleted.
    if (found.thin) {
      if (shadow)
        notes.push(
          `would thin local snapshots (Mac at ${mac.diskFreeGb} GB free)`,
        );
      else {
        const r = spawnSync(
          "ssh",
          [
            "-o",
            "BatchMode=yes",
            "pulse-mac",
            "tmutil thinlocalsnapshots / 60000000000 4",
          ],
          { encoding: "utf8", timeout: 300_000, windowsHide: true },
        );
        notes.push(`thinned local snapshots (exit ${r.status})`);
      }
    }
    // Owner-only items: the inbox folder, once each.
    for (const f of d.inbox) {
      if (shadow) notes.push(`would write inbox item: ${f.what}`);
      else {
        const r = writeInboxItem(
          INBOX,
          "Pulse",
          f.what.replace(/^Factory alert:\s*/, ""),
          `${f.what}\n\n${f.detail ?? ""}\n\nThis needs you: the factory cannot do it for itself.`,
        );
        if (r.status === "nofolder") {
          // Not written: try again next run rather than losing it.
          const memo = d.state.faults[f.key];
          if (memo) memo.inboxed = undefined;
          notes.push(`inbox folder missing (${INBOX}): ${f.what}`);
        } else
          notes.push(
            r.status === "written"
              ? `inbox: ${path.basename(r.file)}`
              : `inbox item already there: ${f.what}`,
          );
      }
    }
    let pid: number | undefined;
    let promptFile: string | undefined;
    if (d.launch) {
      const stamp = now.toISOString().replace(/[:.]/g, "-");
      fs.mkdirSync(sessions, { recursive: true });
      promptFile = path.join(sessions, `${stamp}.prompt.txt`);
      const chosen = faults.filter((f) => d.launchKeys.includes(f.key));
      const others = faults.filter(
        (f) =>
          !d.launchKeys.includes(f.key) &&
          (f.severity === "fault" || f.severity === "critical"),
      );
      const prompt = buildPrompt({
        project: "Pulse",
        faults: chosen,
        others,
        rules: fs.readFileSync(
          path.join(factory, "src", "handsoff", "pulse-fix-rules.md"),
          "utf8",
        ),
        inboxDir: INBOX,
        reportFile: path.join(sessions, `${stamp}.report.md`),
      });
      fs.writeFileSync(promptFile, prompt);
      if (!shadow) {
        try {
          // A signed-out exe starts, prints one API error and quits: never count that as a session for the fault. The check
          // makes one tiny real call, since `auth status` alone passed while every session failed (10-11 Dec).
          const signedOut = checkSignIn(CLAUDE_EXE);
          if (signedOut) throw new SignInError(signedOut);
          const started = await launchClaude({
            exe: CLAUDE_EXE,
            promptFile,
            cwd: FIX_CWD,
            outFile: path.join(sessions, `${stamp}.out.txt`),
            model: process.env.HANDSOFF_MODEL ?? "opus",
            name: `Pulse fix: ${chosen[0]?.what.slice(0, 60) ?? "fault"}`,
          });
          pid = started.pid;
          d.state.running = {
            pid,
            start: started.start,
            at: now.toISOString(),
            keys: d.launchKeys,
          };
          const last = d.state.launches[d.state.launches.length - 1];
          if (last) last.pid = pid;
          d.state.extra.launchFails = 0;
          d.state.extra.signedOutSince = undefined;
          if (!started.start)
            notes.push(
              "fix session started but its start time was not read: it will not be tracked as running",
            );
        } catch (err) {
          // It never started: the caps are not used up, and the next run tries again.
          d.state = undoLaunch(d.state, d.launchKeys, now.toISOString());
          const isSignIn = err instanceof SignInError;
          // A sign-out is its own alert: it never uses up the count for other launch failures.
          const fails = Number(d.state.extra.launchFails ?? 0) + (isSignIn ? 0 : 1);
          d.state.extra.launchFails = fails;
          if (isSignIn) {
            // One item per sign-out, written at once (titled by the day it began): nothing can be fixed until it is done.
            const since = String(d.state.extra.signedOutSince ?? now.toISOString().slice(0, 10));
            d.state.extra.signedOutSince = since;
            const day = new Date(since).toLocaleString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
            // A key or billing refusal is not cured by signing in again: say so, and always show what Claude said.
            const keyIssue = /not scoped to a workspace|Invalid API key|credit balance/i.test((err as Error).message);
            const r = writeInboxItem(
              INBOX,
              "Pulse",
              `sign Claude in again on the PC (signed out ${day})`,
              [
                "**Device: the PC.** About 2 minutes.",
                "",
                "Claude Code on the PC is signed out, so the Pulse watch cannot start any fix session: faults (missed slots, failed videos) wait until you sign in.",
                "",
                `What Claude said: ${(err as Error).message}`,
                ...(keyIssue
                  ? [
                      "",
                      "This looks like an API key being used instead of your sign-in. Signing in below should replace it; if the next watch run still fails the same way, leave this file here and the daily review will look for where the key comes from.",
                    ]
                  : []),
                "",
                "1. On the PC, open PowerShell and run:",
                "",
                "   ```",
                "   claude auth login",
                "   ```",
                "",
                "2. A browser page opens. Sign in with your usual Claude account and approve.",
                "",
                "The next quarter-hourly watch run picks up from there by itself.",
              ].join("\n"),
            );
            notes.push(`Claude signed out: inbox ${r.status}`);
          } else if (fails === 3) {
            const r = writeInboxItem(
              INBOX,
              "Pulse",
              "the watch cannot start Claude on the PC",
              `The Pulse watch tried three times in a row to start a Claude fix session and could not: ${(err as Error).message}. Check that ${CLAUDE_EXE} exists and Claude Code is signed in (open a terminal on the PC and run claude --version).`,
            );
            notes.push(`launch failed 3 times: inbox ${r.status}`);
          }
          notes.push(
            `could not start a fix session: ${(err as Error).message}`,
          );
        }
      }
    }
    saveState(stateFile, d.state);
    const entry = {
      at: now.toISOString(),
      mode,
      ms: Date.now() - started,
      launch: d.launch,
      wouldLaunch: shadow && d.launch,
      reason: d.reason,
      launchKeys: d.launchKeys,
      pid,
      prompt: promptFile,
      new: d.newKeys,
      resolved: d.resolvedKeys,
      exhausted: d.exhausted,
      faults: faults.map((f) => ({
        key: f.key,
        sev: f.severity,
        what: f.what.slice(0, 160),
        owner: f.ownerOnly || undefined,
      })),
      health: mac.health,
      diskFreeGb: mac.diskFreeGb,
      budgetPct: pc.budgetPct,
      slots: plan?.slots.length,
      notes,
    };
    logDecision(logFile, entry);
    const open = faults.filter(
      (f) => f.severity === "fault" || f.severity === "critical",
    ).length;
    console.log(
      `${now.toISOString().slice(11, 16)} ${mode}: ${open} open fault(s), ${d.newKeys.length} new; ${d.launch ? (shadow ? "WOULD LAUNCH" : `launched ${pid}`) : "no session"} (${d.reason})`,
    );
  } catch (err) {
    logDecision(logFile, {
      at: new Date().toISOString(),
      mode,
      error: (err as Error).stack ?? String(err),
    });
    console.error(err);
    process.exitCode = 1;
  } finally {
    unlock();
  }
}

void main();

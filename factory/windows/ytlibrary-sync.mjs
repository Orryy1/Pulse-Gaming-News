// Runs on the PC (every 15 minutes, the "Pulse YouTube library (PC copy)" task from install-ytlibrary-sync.cmd).
// The PC's second tier of the factory's YouTube footage library (src/lib/ytwhole.ts, YT_PC_TIER). The Mac mini keeps
// whole YouTube videos on its external drive (at most 150 GB); the PC has far more room. The two share a direct cable
// (PC 10.77.0.1, Mac 10.77.0.2) and only the PC can reach the other machine (ssh pulse-mac), so this does all the work:
//
// 1. Copies every complete video in the Mac's library that the PC lacks into D:\pulse-data\ytlibrary (same layout:
//    <id>.<ext> beside its <id>.json record), checks the size, and writes the list of what the PC holds to the Mac
//    (DATA_DIR/ytwhole/pc/mirrored.json). The Mac's library then removes those first when it runs short of room.
// 2. For about 13.5 minutes, every 20 seconds: refreshes its heartbeat on the Mac (pc/pc.json) and sends back any video
//    the Mac asked for (pc/wanted/<id>.json) into the Mac library folder it named, record last, so the Mac only ever
//    sees a whole copy. Each return is added to the Mac's day numbers ("youtube footage day": pcReturns).
//
// The PC copy stays under YTPC_MAX_GB (400) and never takes D: under YTPC_MIN_FREE_GB (320) free: the least recently
// used copies leave first, and a copy older than every kept one is simply not taken. Bulk copies go over the cable
// (YTPC_CABLE_IP); when that does not answer, over the ssh config's own address (Wi-Fi). Plain Node, no packages, no
// secrets; it creates nothing on the Mac outside the factory's own library and state folders.
//
//   node ytlibrary-sync.mjs            one run (the scheduled task)
//   node ytlibrary-sync.mjs --once     one pass only: copy, list, answer the asks, and stop
import { spawn } from "node:child_process";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

const GB = 1024 ** 3;
const MIN = 60_000;

const num = (v, d) => {
  if (v === undefined || String(v).trim() === "") return d;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : d;
};

/** The settings from the environment (pure given env). */
export function config(env = process.env) {
  const sys = "C:\\Windows\\System32\\OpenSSH\\ssh.exe";
  const sysScp = "C:\\Windows\\System32\\OpenSSH\\scp.exe";
  return {
    dir: env.YTPC_DIR || "D:\\pulse-data\\ytlibrary",
    maxBytes: num(env.YTPC_MAX_GB, 400) * GB,
    minFreeBytes: num(env.YTPC_MIN_FREE_GB, 320) * GB,
    macHost: env.YTPC_MAC_HOST || "pulse-mac",
    cableIp: env.YTPC_CABLE_IP ?? "10.77.0.2",
    macState:
      env.YTPC_MAC_STATE || "/Users/MORR/PulseFactory/factory/data/ytwhole",
    macLibs: String(
      env.YTPC_MAC_LIBS ||
        "/Volumes/Storage/pulse-ytlibrary,/Users/MORR/PulseFactory/factory/data/ytwhole/files",
    )
      .split(",")
      .map((d) => d.trim())
      .filter(Boolean),
    macMinFreeBytes: num(env.YTPC_MAC_MIN_FREE_GB, 20) * GB,
    runMs: num(env.YTPC_RUN_MINUTES, 13.5) * MIN,
    pollMs: num(env.YTPC_POLL_SECONDS, 20) * 1000,
    mirrorEveryMs: num(env.YTPC_MIRROR_MINUTES, 5) * MIN,
    wantedMaxAgeMs: num(env.YTPC_WANTED_MAX_HOURS, 6) * 60 * MIN,
    ssh: env.YTPC_SSH || (fs.existsSync(sys) ? sys : "ssh"),
    scp: env.YTPC_SCP || (fs.existsSync(sysScp) ? sysScp : "scp"),
  };
}

// ---------------------------------------------------------------- pure rules

export const ID_RE = /^[\w-]{11}$/;
/** A copy's own file name: the id and a video extension (the Mac library's rule, src/lib/ytwhole.ts ownFile). */
export const ownFile = (id, file) =>
  typeof file === "string" &&
  file.startsWith(`${id}.`) &&
  [".mp4", ".mkv", ".webm", ".mov"].includes(file.slice(id.length));
/** A Mac path this job may name in a shell command: plain characters only, absolute. */
export const safeMacPath = (p) =>
  typeof p === "string" &&
  /^\/[\w./-]+$/.test(p) &&
  !p.split("/").includes("..");

/** A record read from either library, checked (pure): undefined unless it is the library's own. */
export function checkEntry(id, e) {
  if (!ID_RE.test(id) || !e || e.videoId !== id || !ownFile(id, e.file))
    return undefined;
  if (!(Number(e.bytes) > 0) || !(Number(e.duration) > 0)) return undefined;
  return e;
}

/**
 * The Mac's listing (pure): one line per kept copy, "E <tab> dir <tab> record mtime (s) <tab> file <tab> size <tab>
 * record", the record's own checks passed and its file the size it says.
 */
export function parseListing(text, libs) {
  const out = [];
  for (const line of String(text).split("\n")) {
    const p = line.split("\t");
    if (p[0] !== "E" || p.length < 6) continue;
    const [, dir, mtime, file, size] = p;
    if (!libs.includes(dir)) continue;
    let e;
    try {
      e = JSON.parse(p.slice(5).join("\t"));
    } catch {
      continue;
    }
    const id = String(file).slice(0, 11);
    if (
      !checkEntry(id, e) ||
      e.file !== file ||
      Number(size) !== Number(e.bytes)
    )
      continue;
    out.push({
      dir,
      id,
      entry: e,
      size: Number(size),
      usedAt: Number(mtime) * 1000,
    });
  }
  // The same video in both Mac libraries: the more recently used one.
  const byId = new Map();
  for (const m of out)
    if (!byId.has(m.id) || byId.get(m.id).usedAt < m.usedAt) byId.set(m.id, m);
  return [...byId.values()];
}

/** The poll's answer (pure): the Mac's asks ("W <tab> present 0|1 <tab> record") and each library's free space ("F"). */
export function parsePoll(text) {
  const wanted = [];
  const free = {};
  for (const line of String(text).split("\n")) {
    const p = line.split("\t");
    if (p[0] === "F" && p.length >= 3) free[p[1]] = Number(p[2]) * 1024;
    if (p[0] !== "W" || p.length < 3) continue;
    try {
      const w = JSON.parse(p.slice(2).join("\t"));
      if (w && ID_RE.test(String(w.videoId)))
        wanted.push({
          id: w.videoId,
          dir: String(w.dir ?? ""),
          ms: Number(w.ms ?? 0),
          present: p[1] === "1",
        });
    } catch {
      // half-written ask: the next poll reads it
    }
  }
  return { wanted, free };
}

/** The Mac copies the PC lacks or holds at another size (pure), most recently used first. */
export function planMirror(macList, pc) {
  return macList
    .filter((m) => pc.get(m.id)?.entry.bytes !== m.size)
    .sort((a, b) => b.usedAt - a.usedAt);
}

/**
 * Room for one more copy of `need` bytes used at `usedAt` (pure): the PC copies to remove, least recently used first
 * and only ones used before it, so the PC stays under its cap and D: above its floor; undefined when there is no room.
 */
export function roomPlan(pcList, need, usedAt, freeBytes, c) {
  let used = pcList.reduce((n, p) => n + p.entry.bytes, 0);
  let free = freeBytes;
  const out = [];
  const older = [...pcList]
    .filter((p) => p.usedAt < usedAt)
    .sort((a, b) => a.usedAt - b.usedAt);
  while (used + need > c.maxBytes || free - need < c.minFreeBytes) {
    const p = older.shift();
    if (!p) return undefined;
    out.push(p.id);
    used -= p.entry.bytes;
    free += p.entry.bytes;
  }
  return out;
}

/** What the Mac reads (pure): every copy the PC holds, by video, as the Mac's own records. */
export function mirroredDoc(pc, now) {
  const videos = {};
  for (const [id, p] of pc) {
    const { pcAt: _a, usedAt: _u, ...entry } = p.entry;
    videos[id] = entry;
  }
  return {
    updated: new Date(now).toISOString(),
    ms: now,
    count: pc.size,
    videos,
  };
}

/** A record or line safe to put inside single quotes in a shell command (pure). */
export const shellSafe = (s) => !/['\n\r\\]/.test(s);

// ---------------------------------------------------------------- the PC's own library

/** The PC's copies (record and file both there, file the size the record says), by video. */
export function readPcLibrary(dir) {
  const out = new Map();
  let names = [];
  try {
    names = fs.readdirSync(dir);
  } catch {
    return out;
  }
  for (const name of names) {
    if (!/^[\w-]{11}\.json$/.test(name)) continue;
    const id = name.slice(0, 11);
    try {
      const e = checkEntry(
        id,
        JSON.parse(fs.readFileSync(path.join(dir, name), "utf8")),
      );
      if (!e || fs.statSync(path.join(dir, e.file)).size !== Number(e.bytes))
        continue;
      out.set(id, {
        id,
        entry: e,
        usedAt: Number(e.usedAt ?? Date.parse(e.pcAt ?? e.at) ?? 0) || 0,
      });
    } catch {
      // no file, or a record being written
    }
  }
  return out;
}

function writePcRecord(dir, p) {
  const file = path.join(dir, `${p.id}.json`);
  fs.writeFileSync(
    `${file}.tmp`,
    JSON.stringify({ ...p.entry, usedAt: p.usedAt }),
  );
  fs.renameSync(`${file}.tmp`, file);
}

function removePcCopy(dir, pc, id) {
  const p = pc.get(id);
  if (!p) return;
  fs.rmSync(path.join(dir, `${id}.json`), { force: true });
  fs.rmSync(path.join(dir, p.entry.file), { force: true });
  pc.delete(id);
}

async function freeOn(dir) {
  const st = await fsp.statfs(dir);
  return Number(st.bavail) * Number(st.bsize);
}

// ---------------------------------------------------------------- the Mac, over ssh

const q = (p) => {
  if (!safeMacPath(p)) throw new Error(`refusing an odd Mac path: ${p}`);
  return `'${p}'`;
};

/** The Mac reached over ssh: the cable first, the ssh config's own address when the cable does not answer. */
export function sshMac(c, logf = () => {}) {
  let cable = Boolean(c.cableIp);
  const base = () => [...opts(), c.macHost];
  const opts = () => [
    "-o",
    "BatchMode=yes",
    "-o",
    "ConnectTimeout=8",
    "-o",
    "ServerAliveInterval=15",
    "-o",
    "ServerAliveCountMax=4",
    ...(cable ? ["-o", `HostName=${c.cableIp}`] : []),
  ];
  /** One ssh run: `input` on stdin, stdout as text or into `toFile`. */
  const once = (command, o) => spawnRun(c.ssh, [...base(), command], o);
  /** One child: stdin `input`, stdout as text or into `toFile`; rejects with its exit code. */
  const spawnRun = (program, args, o) =>
    new Promise((resolve, reject) => {
      const child = spawn(program, args, {
        windowsHide: true,
        stdio: ["pipe", "pipe", "pipe"],
        ...(o.cwd ? { cwd: o.cwd } : {}),
      });
      let out = "";
      let err = "";
      const sink = o.toFile ? fs.createWriteStream(o.toFile) : undefined;
      const timer = setTimeout(() => child.kill("SIGKILL"), o.timeoutMs);
      if (sink) child.stdout.pipe(sink);
      else child.stdout.on("data", (d) => (out += d));
      child.stderr.on("data", (d) => (err += d));
      child.stdin.on("error", () => {});
      child.stdin.end(o.input ?? "");
      child.on("error", (e) => {
        clearTimeout(timer);
        reject(e);
      });
      child.on("close", async (code, signal) => {
        clearTimeout(timer);
        if (sink)
          await new Promise((r) =>
            sink.writableFinished ? r() : sink.on("finish", r).on("error", r),
          );
        if (code === 0) return resolve(out);
        reject(
          Object.assign(
            new Error(
              `${path.basename(program)} exited ${code ?? signal}: ${err.trim().slice(0, 300)}`,
            ),
            {
              code,
              network:
                code === 255 ||
                signal === "SIGKILL" ||
                /lost connection|connection (refused|reset|closed|timed out)|timed out|no route/i.test(
                  err,
                ),
            },
          ),
        );
      });
    });
  const run = async (command, o = {}) => {
    const opts = { timeoutMs: 90_000, ...o };
    try {
      return await once(command, opts);
    } catch (e) {
      if (!cable || e.code !== 255) throw e;
      cable = false;
      await logf(
        `the cable (${c.cableIp}) did not answer; using the ssh config's own address for the rest of this run`,
      );
      return once(command, opts);
    }
  };
  const S = c.macState;
  /** A copy's time limit: at least 8 MB/s over the cable (it does about 100), 2 MB/s over Wi-Fi; never under 5 minutes. */
  const copyTimeout = (bytes) =>
    Math.max(5 * MIN, (bytes / ((cable ? 8 : 2) * 1024 ** 2)) * 1000);
  return {
    get viaCable() {
      return cable;
    },
    /** Every kept copy in the Mac's libraries (and clears this job's own half-sent copies there). */
    async list() {
      const script = [
        "for d in " + c.macLibs.map(q).join(" ") + "; do",
        '  [ -d "$d" ] || continue',
        // Only this job's own leftovers: a partial copy, a record never moved into place.
        "  find \"$d\" -maxdepth 1 \\( -name '???????????.pcin' -o -name '???????????.json.pctmp' \\) -mmin +60 -exec rm -f {} + 2>/dev/null",
        '  for j in "$d"/???????????.json; do',
        '    [ -f "$j" ] || continue',
        '    id=$(basename "$j" .json)',
        "    for x in mp4 mkv webm mov; do",
        '      f="$d/$id.$x"',
        '      [ -f "$f" ] || continue',
        '      printf \'E\\t%s\\t%s\\t%s\\t%s\\t%s\\n\' "$d" "$(stat -f %m "$j")" "$id.$x" "$(stat -f %z "$f")" "$(tr -d \'\\n\\t\' < "$j")"',
        "    done",
        "  done",
        "done",
        "",
      ].join("\n");
      return run("/bin/sh -s", { input: script, timeoutMs: 120_000 });
    },
    /** Refreshes the heartbeat; the Mac's asks and each library's free space. */
    async poll(heartbeat) {
      const hb = JSON.stringify(heartbeat);
      if (!shellSafe(hb)) throw new Error("odd heartbeat");
      const script = [
        `S=${q(S)}`,
        'mkdir -p "$S/pc/wanted"',
        `printf '%s\\n' '${hb}' > "$S/pc/pc.json.tmp" && mv "$S/pc/pc.json.tmp" "$S/pc/pc.json"`,
        'for w in "$S"/pc/wanted/???????????.json; do',
        '  [ -f "$w" ] || continue',
        '  id=$(basename "$w" .json); p=0',
        "  for d in " +
          c.macLibs.map(q).join(" ") +
          '; do [ -s "$d/$id.json" ] && p=1; done',
        '  printf \'W\\t%s\\t%s\\n\' "$p" "$(tr -d \'\\n\\t\' < "$w")"',
        "done",
        "for d in " + c.macLibs.map(q).join(" ") + "; do",
        // The Mac's own-disk library may not exist yet (made on the first return): its disk's free space then.
        `  f="$d"; [ -d "$f" ] || [ "$d" != ${q(`${S}/files`)} ] || f="$S"`,
        '  [ -d "$f" ] && printf \'F\\t%s\\t%s\\n\' "$d" "$(df -k "$f" | awk \'NR==2{print $4}\')"',
        "done",
        "exit 0",
        "",
      ].join("\n");
      return run("/bin/sh -s", { input: script, timeoutMs: 60_000 });
    },
    /** Streams one Mac file into a PC file. */
    async fetch(dir, file, toFile, bytes) {
      await run(`cat ${q(`${dir}/${file}`)}`, {
        toFile,
        timeoutMs: copyTimeout(bytes),
      });
    },
    /**
     * Sends one PC copy into a Mac library folder: the file under a partial name, its size checked, renamed, then the
     * record (so the Mac only ever sees a whole copy); refused (exit 4) when the Mac already has the video or is fetching
     * it. Then the ask is cleared and the return counted in the Mac's day numbers.
     */
    async put(fromFile, dir, entry, statLine) {
      const rec = JSON.stringify(entry);
      const id = entry.videoId;
      if (
        !shellSafe(rec) ||
        !shellSafe(statLine) ||
        !ID_RE.test(id) ||
        !ownFile(id, entry.file)
      )
        throw new Error("odd record");
      const day = new Date().toISOString().slice(0, 10);
      const head = `D=${q(dir)}; S=${q(S)}; P="$D/${id}.pcin"; L="$S/locks/${id}.lock"`;
      // The Mac has the video (any copy of it, record or not) or a living process is fetching it (its lock refreshed in
      // the last ten minutes, as src/lib/ytwhole.ts LOCK_STALE_MS).
      const busy = [
        `[ -e "$D/${id}.json" ]`,
        ...[".mp4", ".mkv", ".webm", ".mov"].map(
          (x) => `[ -e "$D/${id}${x}" ]`,
        ),
        `{ m=$(stat -f %m "$L" 2>/dev/null) && [ $(( $(date +%s) - m )) -lt 600 ]; }`,
      ].join(" || ");
      // The folder must be one the Mac made (its mark there): never created on the boot disk under an unmounted
      // /Volumes drive. The Mac's own-disk library may be made, as its first whole download would.
      const own = dir === `${S}/files`;
      await run(
        `/bin/sh -c ${shQuoteArg(
          [
            head,
            `if ${busy}; then exit 4; fi`,
            own
              ? `mkdir -p "$D" && { [ -e "$D/.pulse-ytlibrary" ] || printf '%s\\n' "Pulse's YouTube footage library (src/lib/ytwhole.ts)" > "$D/.pulse-ytlibrary"; } || exit 3`
              : '[ -f "$D/.pulse-ytlibrary" ] || exit 3',
            'mkdir -p "$S/stats" || exit 3',
            'rm -f "$P"',
          ].join("\n"),
        )}`,
      );
      // The file by scp: Windows ssh reads a piped stdin at about a tenth of the cable's speed.
      const timeoutMs = copyTimeout(Number(entry.bytes));
      await spawnRun(
        c.scp,
        [
          ...opts(),
          "-q",
          path.basename(fromFile),
          `${c.macHost}:${dir}/${id}.pcin`,
        ],
        { cwd: path.dirname(fromFile), timeoutMs },
      );
      // Its size checked, renamed, then the record, so the Mac only ever sees a whole copy; the ask cleared and counted.
      await run(
        `/bin/sh -c ${shQuoteArg(
          [
            head,
            `[ "$(stat -f %z "$P")" = "${Number(entry.bytes)}" ] || { rm -f "$P"; exit 5; }`,
            `if ${busy}; then rm -f "$P"; exit 4; fi`,
            `mv "$P" "$D/${entry.file}" || { rm -f "$P"; exit 3; }`,
            // No record (a full disk): the file goes too, so nothing is left that no record names.
            `printf '%s\\n' '${rec}' > "$D/${id}.json.pctmp" && mv "$D/${id}.json.pctmp" "$D/${id}.json" || { rm -f "$D/${entry.file}" "$D/${id}.json.pctmp"; exit 3; }`,
            `rm -f "$S/pc/wanted/${id}.json"`,
            `printf '%s\\n' '${statLine}' >> "$S/stats/${day}.jsonl"`,
            "exit 0",
          ].join("\n"),
        )}`,
      );
    },
    async removeWanted(id) {
      if (!ID_RE.test(id)) return;
      await run(`rm -f ${q(`${S}/pc/wanted/${id}.json`)}`);
    },
    /** Writes the list of the PC's copies, whole (written beside it, then renamed). */
    async writeMirrored(doc) {
      const P = q(`${S}/pc`);
      await run(
        `/bin/sh -c ${shQuoteArg(`mkdir -p ${P} && cat > ${P}/mirrored.json.tmp && mv ${P}/mirrored.json.tmp ${P}/mirrored.json`)}`,
        {
          input: JSON.stringify(doc),
        },
      );
    },
  };
}

/** One argument for the remote login shell (pure): single-quoted, inner single quotes closed and escaped. */
export const shQuoteArg = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;

// ---------------------------------------------------------------- the passes

const isNetwork = (e) => Boolean(e?.network) || e?.code === "ENOENT";

/**
 * Copies what the PC lacks, then writes the PC's list to the Mac. `o.between` runs after each copy (the asks are
 * answered and the heartbeat kept fresh during a long first copy); past `o.deadline` the rest waits for the next run.
 */
export async function mirrorPass(mac, c, pc, logf, o = {}) {
  const now = o.now ?? Date.now;
  const macList = parseListing(await mac.list(), c.macLibs);
  // A copy both hold: the Mac's last use counts on the PC too (the PC's own order follows the Mac's).
  for (const m of macList) {
    const p = pc.get(m.id);
    if (p && m.usedAt > p.usedAt && p.entry.bytes === m.size) {
      p.usedAt = m.usedAt;
      writePcRecord(c.dir, p);
    }
  }
  let copied = 0;
  let bytes = 0;
  let left = 0;
  for (const m of planMirror(macList, pc)) {
    if (o.deadline && now() > o.deadline) {
      left++;
      continue;
    }
    const evict = roomPlan(
      [...pc.values()].filter((p) => p.id !== m.id),
      m.size,
      m.usedAt,
      await freeOn(c.dir),
      c,
    );
    if (!evict) {
      await logf(
        `no room for ${m.id} (${Math.round(m.size / 1024 ** 2)} MB) under the PC's cap and D:'s floor; not copied`,
      );
      continue;
    }
    for (const id of evict) {
      removePcCopy(c.dir, pc, id);
      await logf(
        `removed ${id} from the PC copy to make room (least recently used)`,
      );
    }
    // The Mac must not go on treating a removed copy as safe while the next one is copied.
    if (evict.length) await mac.writeMirrored(mirroredDoc(pc, now()));
    const part = path.join(c.dir, `${m.id}.part`);
    try {
      await mac.fetch(m.dir, m.entry.file, part, m.size);
      const got = fs.statSync(part).size;
      if (got !== m.size)
        throw new Error(`got ${got} bytes, expected ${m.size}`);
      if (pc.has(m.id)) removePcCopy(c.dir, pc, m.id);
      fs.renameSync(part, path.join(c.dir, m.entry.file));
      const p = {
        id: m.id,
        entry: { ...m.entry, pcAt: new Date(now()).toISOString() },
        usedAt: m.usedAt,
      };
      writePcRecord(c.dir, p);
      pc.set(m.id, p);
      copied++;
      bytes += m.size;
    } catch (e) {
      fs.rmSync(part, { force: true });
      if (isNetwork(e)) throw e;
      await logf(`copying ${m.id} failed: ${e.message}`);
    }
    // The Mac may start removing what is safely here straight away, and asks are answered between copies.
    if (copied && copied % 5 === 0)
      await mac.writeMirrored(mirroredDoc(pc, now()));
    await o.between?.();
  }
  await mac.writeMirrored(mirroredDoc(pc, now()));
  if (copied || left)
    await logf(
      `copied ${copied} video(s), ${Math.round(bytes / 1024 ** 2)} MB, from the Mac; the PC holds ${pc.size}${left ? `; ${left} left for the next run` : ""}`,
    );
  return { copied, bytes, left, macCount: macList.length };
}

/** Sends back what the Mac asked for. */
export async function wantedPass(mac, c, pc, polled, logf, now = Date.now) {
  let sent = 0;
  for (const w of polled.wanted) {
    const drop = async (why) => {
      await mac.removeWanted(w.id);
      if (why) await logf(`ask for ${w.id} dropped: ${why}`);
    };
    if (!c.macLibs.includes(w.dir)) {
      await drop(`it named ${w.dir}, not a library folder`);
      continue;
    }
    if (w.present) {
      await drop("");
      continue;
    }
    if (now() - w.ms > c.wantedMaxAgeMs) {
      await drop("older than the ask limit");
      continue;
    }
    const p = pc.get(w.id);
    if (!p) {
      await drop("the PC does not hold it");
      continue;
    }
    const free = polled.free[w.dir];
    if (!(free >= Number(p.entry.bytes) + c.macMinFreeBytes)) {
      // Cleared, so the Mac stops waiting and fetches as before (its own library makes room for that).
      await drop(`no room on the Mac in ${w.dir}`);
      continue;
    }
    const { pcAt: _a, usedAt: _u, ...entry } = p.entry;
    const back = { ...entry, fromPc: new Date(now()).toISOString() };
    const stat = JSON.stringify({
      t: now(),
      k: "pc",
      id: w.id,
      bytes: Number(entry.bytes),
      got: Number(entry.duration),
    });
    const t0 = now();
    try {
      await mac.put(path.join(c.dir, p.entry.file), w.dir, back, stat);
    } catch (e) {
      if (e.code === 4) {
        await drop("");
        continue;
      }
      if (isNetwork(e)) throw e;
      await logf(`sending ${w.id} back failed: ${e.message}`);
      continue;
    }
    p.usedAt = now();
    writePcRecord(c.dir, p);
    sent++;
    await logf(
      `sent ${w.id} back to the Mac (${Math.round(p.entry.bytes / 1024 ** 2)} MB in ${Math.round((now() - t0) / 1000)} s, ${mac.viaCable === false ? "Wi-Fi" : "cable"})`,
    );
  }
  return sent;
}

// ---------------------------------------------------------------- one run

/**
 * The run's lock: held by a living process that refreshed it in the last half hour (each poll and each copy refresh
 * it), so a lock left by a reboot, whose number Windows may since have given to another process, is taken over.
 */
function takeLock(dir) {
  const file = path.join(dir, ".sync.lock");
  const mine = () => JSON.stringify({ pid: process.pid, at: Date.now() });
  try {
    fs.writeFileSync(file, mine(), { flag: "wx" });
  } catch {
    try {
      const l = JSON.parse(fs.readFileSync(file, "utf8"));
      let living = false;
      try {
        process.kill(Number(l.pid), 0);
        living = true;
      } catch (e) {
        living = e.code === "EPERM";
      }
      if (living && Date.now() - Number(l.at) < 30 * MIN) return undefined;
    } catch {
      // unreadable: taken over
    }
    fs.writeFileSync(file, mine());
  }
  const ours = () => {
    try {
      return JSON.parse(fs.readFileSync(file, "utf8")).pid === process.pid;
    } catch {
      return false;
    }
  };
  return {
    // Runs on a timer: a failed write (D: briefly unwritable) must not kill the run mid-copy.
    touch: () => {
      try {
        if (ours()) fs.writeFileSync(file, mine());
      } catch {
        /* the next touch tries again */
      }
    },
    release: () => {
      if (ours()) fs.rmSync(file, { force: true });
    },
  };
}

export async function main(argv = process.argv.slice(2), env = process.env) {
  const c = config(env);
  fs.mkdirSync(c.dir, { recursive: true });
  const LOG = path.join(c.dir, "sync.log");
  const logf = async (line) => {
    const text = `${new Date().toISOString()} ${line}\n`;
    process.stdout.write(text);
    try {
      const st = await fsp.stat(LOG).catch(() => undefined);
      if (st && st.size > 1024 * 1024)
        await fsp.rename(LOG, `${LOG}.old`).catch(() => {});
      await fsp.appendFile(LOG, text);
    } catch {
      // logging is best effort
    }
  };
  const lock = takeLock(c.dir);
  if (!lock) return 0;
  fs.writeFileSync(
    path.join(c.dir, ".pulse-ytlibrary"),
    "The PC's copy of Pulse's YouTube footage library (factory/windows/ytlibrary-sync.mjs)\n",
  );
  // Refreshed every minute as well, so a single long copy over Wi-Fi never lets the lock go stale.
  const keep = setInterval(lock.touch, 60_000);
  keep.unref();
  try {
    return await runSync(sshMac(c, logf), c, logf, {
      once: argv.includes("--once"),
      touch: lock.touch,
    });
  } finally {
    clearInterval(keep);
    lock.release();
  }
}

/**
 * One run against a Mac (sshMac, or a stand-in in tests): copy what the PC lacks, then answer the asks every pollMs
 * until runMs is used, copying again every mirrorEveryMs. 0 when the run ends normally or the Mac does not answer (the
 * next run catches up); 1 on any other fault.
 */
export async function runSync(mac, c, logf, o = {}) {
  const start = Date.now();
  const deadline = start + c.runMs;
  let failures = 0;
  let lastMirror = 0;
  let lastAsks = 0;
  try {
    for (const name of fs.readdirSync(c.dir))
      if (/^[\w-]{11}\.(part|json\.tmp)$/.test(name))
        fs.rmSync(path.join(c.dir, name), { force: true });
    const pc = readPcLibrary(c.dir);
    const asks = async () => {
      lastAsks = Date.now();
      o.touch?.();
      const free = await freeOn(c.dir);
      const polled = parsePoll(
        await mac.poll({
          at: new Date().toISOString(),
          ms: Date.now(),
          videos: pc.size,
          freeGB: Math.round(free / GB),
          cable: mac.viaCable,
        }),
      );
      await wantedPass(mac, c, pc, polled, logf);
    };
    for (;;) {
      try {
        if (Date.now() - lastMirror >= c.mirrorEveryMs) {
          await mirrorPass(mac, c, pc, logf, {
            deadline,
            between: async () => {
              if (Date.now() - lastAsks >= c.pollMs) await asks();
            },
          });
          lastMirror = Date.now();
        }
        await asks();
        failures = 0;
      } catch (e) {
        if (!isNetwork(e)) throw e;
        failures++;
        if (failures === 1) await logf(`the Mac did not answer: ${e.message}`);
        if (failures >= 3) {
          await logf(
            "the Mac did not answer three times; the next run tries again",
          );
          return 0;
        }
      }
      if (o.once || Date.now() + c.pollMs > deadline) break;
      await new Promise((r) => setTimeout(r, c.pollMs));
    }
    return 0;
  } catch (e) {
    await logf(`failed: ${e?.stack ?? e}`);
    return 1;
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
  main().then((code) => {
    process.exitCode = code;
  });
}

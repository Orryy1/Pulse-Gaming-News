// The PC's second tier of the YouTube footage library (windows/ytlibrary-sync.mjs): copies every kept video from the
// Mac, says which on the Mac, sends asked-for videos back whole, and keeps the PC copy under its cap and D:'s floor.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  config,
  mirroredDoc,
  parseListing,
  parsePoll,
  planMirror,
  readPcLibrary,
  roomPlan,
  runSync,
  safeMacPath,
  shQuoteArg,
  shellSafe,
  type Entry,
  type Mac,
  type PcCopy,
  type SyncConfig,
} from "../windows/ytlibrary-sync.mjs";

const GB = 1024 ** 3;
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "ytpcsync-"));
const A = "aaaaaaaaaaa";
const B = "bbbbbbbbbbb";
const C = "ccccccccccc";
const entry = (
  id: string,
  bytes: number,
  over: Partial<Entry> = {},
): Entry => ({
  videoId: id,
  file: `${id}.mp4`,
  height: 1080,
  duration: 600,
  audio: true,
  bytes,
  at: "2026-12-05T00:00:00.000Z",
  ...over,
});
const pcCopy = (id: string, bytes: number, usedAt: number): PcCopy => ({
  id,
  entry: entry(id, bytes),
  usedAt,
});

test("the settings: D:\\pulse-data\\ytlibrary, 400 GB, D: kept above 320 GB, the cable first", () => {
  const c = config({});
  assert.equal(c.dir, "D:\\pulse-data\\ytlibrary");
  assert.equal(c.maxBytes, 400 * GB);
  assert.equal(c.minFreeBytes, 320 * GB);
  assert.equal(c.cableIp, "10.77.0.2");
  assert.deepEqual(c.macLibs, [
    "/Volumes/Storage/pulse-ytlibrary",
    "/Users/MORR/PulseFactory/factory/data/ytwhole/files",
  ]);
  assert.equal(
    config({ YTPC_MAX_GB: "100", YTPC_MIN_FREE_GB: "500" }).maxBytes,
    100 * GB,
  );
});

test("the Mac's listing is trusted only for the library's own records at the size they say", () => {
  const libs = ["/lib1", "/lib2"];
  const line = (
    dir: string,
    mtime: number,
    file: string,
    size: number,
    e: unknown,
  ) => `E\t${dir}\t${mtime}\t${file}\t${size}\t${JSON.stringify(e)}`;
  const text = [
    line("/lib1", 100, `${A}.mp4`, 5000, entry(A, 5000)),
    line("/lib1", 100, `${B}.mp4`, 4999, entry(B, 5000)), // half written or changed: not taken
    line("/elsewhere", 100, `${C}.mp4`, 10, entry(C, 10)), // not a library folder
    line("/lib1", 100, "ccccccccccc.mp4", 10, entry(B, 10)), // a record for another video
    line("/lib1", 200, `${C}.mkv`, 10, entry(C, 10)), // the record names another file
    line("/lib2", 300, `${A}.mp4`, 5000, entry(A, 5000)), // the same video in the other library, used later
    "E\tbroken",
    "noise",
  ].join("\n");
  const got = parseListing(text, libs);
  assert.equal(got.length, 1);
  assert.equal(got[0]!.id, A);
  assert.equal(got[0]!.dir, "/lib2", "the more recently used copy");
  assert.equal(got[0]!.usedAt, 300_000);
});

test("the poll reads the Mac's asks and each library's free space", () => {
  const p = parsePoll(
    [
      `W\t0\t${JSON.stringify({ videoId: A, dir: "/lib1", ms: 5 })}`,
      `W\t1\t${JSON.stringify({ videoId: B, dir: "/lib1", ms: 6 })}`,
      `W\t0\t{"videoId":"short","dir":"/lib1"}`,
      `W\t0\t{half`,
      "F\t/lib1\t1048576",
    ].join("\n"),
  );
  assert.deepEqual(p.wanted, [
    { id: A, dir: "/lib1", ms: 5, present: false },
    { id: B, dir: "/lib1", ms: 6, present: true },
  ]);
  assert.equal(p.free["/lib1"], GB);
});

test("what to copy: what the PC lacks or holds at another size, most recently used first", () => {
  const pc = new Map([[A, pcCopy(A, 100, 1)]]);
  const plan = planMirror(
    [
      { dir: "/l", id: A, entry: entry(A, 100), size: 100, usedAt: 9 },
      { dir: "/l", id: B, entry: entry(B, 100), size: 100, usedAt: 5 },
      { dir: "/l", id: C, entry: entry(C, 100), size: 100, usedAt: 7 },
    ],
    pc,
  );
  assert.deepEqual(
    plan.map((m) => m.id),
    [C, B],
  );
});

test("room: under the cap and above D:'s floor, least recently used out first, never one newer than the new copy", () => {
  const c = { maxBytes: 300, minFreeBytes: 1000 };
  const pc = [pcCopy(A, 100, 1), pcCopy(B, 100, 2), pcCopy(C, 100, 50)];
  assert.deepEqual(roomPlan(pc, 0, 10, 5000, c), [], "fits as it is");
  assert.deepEqual(roomPlan(pc, 100, 10, 5000, c), [A], "the cap");
  assert.deepEqual(
    roomPlan(pc, 100, 10, 1050, c),
    [A],
    "D:'s floor: 1050 - 100 + 100 >= 1000",
  );
  assert.deepEqual(
    roomPlan(pc, 100, 10, 950, c),
    [A, B],
    "D:'s floor needs two out",
  );
  assert.equal(
    roomPlan(pc, 250, 10, 5000, c),
    undefined,
    "only C would make room, and C was used after the new copy",
  );
  assert.equal(roomPlan([], 100, 10, 1050, c), undefined, "D: alone too full");
});

test("the list the Mac reads carries the Mac's own records, not the PC's bookkeeping", () => {
  const pc = new Map([
    [
      A,
      { id: A, entry: { ...entry(A, 100), pcAt: "x", usedAt: 4 }, usedAt: 4 },
    ],
  ]);
  const doc = mirroredDoc(pc, 1_000);
  assert.equal(doc.ms, 1_000);
  assert.deepEqual(doc.videos[A], entry(A, 100));
});

test("nothing odd reaches a shell command", () => {
  assert.ok(safeMacPath("/Volumes/Storage/pulse-ytlibrary/AbC_-123456.mp4"));
  assert.ok(!safeMacPath("/Volumes/x y"));
  assert.ok(!safeMacPath("/a/../b"));
  assert.ok(!safeMacPath("relative/x"));
  assert.ok(!safeMacPath("/a/$(rm)"));
  assert.ok(shellSafe(JSON.stringify(entry(A, 1))));
  assert.ok(!shellSafe(`{"x":"it's"}`));
  assert.equal(shQuoteArg(`a'b`), `'a'\\''b'`);
});

// ---------------------------------------------------------------- a run against a stand-in Mac

/** A Mac whose folders are local temp folders, answering in the same lines as the ssh scripts. */
function standIn(root: string) {
  const lib1 = path.join(root, "mac", "lib1").replace(/\\/g, "/");
  const lib2 = path.join(root, "mac", "lib2").replace(/\\/g, "/");
  const state = path.join(root, "mac", "state").replace(/\\/g, "/");
  for (const d of [lib1, lib2, `${state}/pc/wanted`, `${state}/stats`])
    fs.mkdirSync(d, { recursive: true });
  const calls = { fetch: 0, put: 0, down: false, refuse: false };
  const keep = (
    dir: string,
    id: string,
    bytes: number,
    usedAtS: number,
    over: Partial<Entry> = {},
  ) => {
    fs.writeFileSync(
      path.join(dir, `${id}.mp4`),
      Buffer.alloc(bytes, id.charCodeAt(0)),
    );
    fs.writeFileSync(
      path.join(dir, `${id}.json`),
      JSON.stringify(entry(id, bytes, over)),
    );
    fs.utimesSync(path.join(dir, `${id}.json`), usedAtS, usedAtS);
  };
  const ask = (id: string, dir: string, ms = Date.now()) =>
    fs.writeFileSync(
      path.join(state, "pc", "wanted", `${id}.json`),
      JSON.stringify({ videoId: id, dir, ms }),
    );
  const net = () => {
    if (calls.down)
      throw Object.assign(new Error("ssh exited 255"), {
        code: 255,
        network: true,
      });
  };
  const mac: Mac = {
    viaCable: true,
    async list() {
      net();
      const lines: string[] = [];
      for (const d of [lib1, lib2])
        for (const n of fs
          .readdirSync(d)
          .filter((n) => /^[\w-]{11}\.json$/.test(n))) {
          const id = n.slice(0, 11);
          const f = path.join(d, `${id}.mp4`);
          if (!fs.existsSync(f)) continue;
          const j = fs
            .readFileSync(path.join(d, n), "utf8")
            .replace(/[\n\t]/g, "");
          lines.push(
            `E\t${d}\t${Math.floor(fs.statSync(path.join(d, n)).mtimeMs / 1000)}\t${id}.mp4\t${fs.statSync(f).size}\t${j}`,
          );
        }
      return lines.join("\n");
    },
    async poll(hb) {
      net();
      fs.writeFileSync(path.join(state, "pc", "pc.json"), JSON.stringify(hb));
      const lines: string[] = [];
      for (const n of fs
        .readdirSync(path.join(state, "pc", "wanted"))
        .filter((n) => /^[\w-]{11}\.json$/.test(n))) {
        const id = n.slice(0, 11);
        const present = [lib1, lib2].some((d) =>
          fs.existsSync(path.join(d, `${id}.json`)),
        );
        lines.push(
          `W\t${present ? 1 : 0}\t${fs.readFileSync(path.join(state, "pc", "wanted", n), "utf8")}`,
        );
      }
      for (const d of [lib1, lib2]) lines.push(`F\t${d}\t${1024 * 1024}`); // in kB, as df -k: 1 GB free
      return lines.join("\n");
    },
    async fetch(dir, file, toFile) {
      net();
      calls.fetch++;
      fs.copyFileSync(path.join(dir, file), toFile);
    },
    async put(fromFile, dir, e, statLine) {
      net();
      calls.put++;
      if (calls.refuse || fs.existsSync(path.join(dir, `${e.videoId}.json`)))
        throw Object.assign(new Error("ssh exited 4"), { code: 4 });
      fs.copyFileSync(fromFile, path.join(dir, e.file));
      fs.writeFileSync(path.join(dir, `${e.videoId}.json`), JSON.stringify(e));
      fs.rmSync(path.join(state, "pc", "wanted", `${e.videoId}.json`), {
        force: true,
      });
      fs.appendFileSync(
        path.join(state, "stats", "day.jsonl"),
        `${statLine}\n`,
      );
    },
    async removeWanted(id) {
      net();
      fs.rmSync(path.join(state, "pc", "wanted", `${id}.json`), {
        force: true,
      });
    },
    async writeMirrored(doc) {
      net();
      fs.writeFileSync(
        path.join(state, "pc", "mirrored.json"),
        JSON.stringify(doc),
      );
    },
  };
  const c: SyncConfig = {
    ...config({}),
    dir: path.join(root, "pc"),
    maxBytes: 100 * GB,
    minFreeBytes: 0,
    macLibs: [lib1, lib2],
    macState: state,
    macMinFreeBytes: 0,
    runMs: 60_000,
    pollMs: 10,
  };
  fs.mkdirSync(c.dir, { recursive: true });
  const logs: string[] = [];
  const logf = (l: string) => {
    logs.push(l);
  };
  const mirrored = () =>
    JSON.parse(
      fs.readFileSync(path.join(state, "pc", "mirrored.json"), "utf8"),
    ) as {
      videos: Record<string, Entry>;
    };
  return { lib1, lib2, state, calls, keep, ask, mac, c, logs, logf, mirrored };
}

test("one run copies every Mac copy the PC lacks, checks its size, and tells the Mac which are safe", async () => {
  const root = tmp();
  const m = standIn(root);
  m.keep(m.lib1, A, 3000, 1_000);
  m.keep(m.lib2, B, 2000, 2_000);
  assert.equal(await runSync(m.mac, m.c, m.logf, { once: true }), 0);
  assert.equal(m.calls.fetch, 2);
  const pc = readPcLibrary(m.c.dir);
  assert.deepEqual([...pc.keys()].sort(), [A, B]);
  assert.equal(fs.statSync(path.join(m.c.dir, `${A}.mp4`)).size, 3000);
  assert.equal(
    pc.get(A)!.usedAt,
    1_000_000,
    "the Mac's last use is the PC's order too",
  );
  assert.deepEqual(Object.keys(m.mirrored().videos).sort(), [A, B]);
  assert.equal(m.mirrored().videos[A]!.bytes, 3000);
  assert.ok(
    fs.existsSync(path.join(m.state, "pc", "pc.json")),
    "the heartbeat",
  );
  // Again: nothing to copy.
  await runSync(m.mac, m.c, m.logf, { once: true });
  assert.equal(m.calls.fetch, 2);
  assert.ok(!fs.readdirSync(m.c.dir).some((n) => n.endsWith(".part")));
});

test("a copy that arrives short is not kept, and the PC's list does not claim it", async () => {
  const root = tmp();
  const m = standIn(root);
  m.keep(m.lib1, A, 3000, 1_000);
  const real = m.mac.fetch;
  m.mac.fetch = async (dir, file, toFile, bytes) => {
    await real(dir, file, toFile, bytes);
    fs.truncateSync(toFile, 100);
  };
  assert.equal(await runSync(m.mac, m.c, m.logf, { once: true }), 0);
  assert.equal(readPcLibrary(m.c.dir).size, 0);
  assert.deepEqual(m.mirrored().videos, {});
  assert.ok(
    m.logs.some((l) =>
      /copying aaaaaaaaaaa failed: got 100 bytes, expected 3000/.test(l),
    ),
  );
});

test("an asked-for video goes back whole into the folder the Mac named, the ask is cleared and the return counted", async () => {
  const root = tmp();
  const m = standIn(root);
  m.keep(m.lib1, A, 3000, 1_000);
  await runSync(m.mac, m.c, m.logf, { once: true });
  // The Mac's library removed A (it is on the PC), then a call wanted it again.
  fs.rmSync(path.join(m.lib1, `${A}.json`));
  fs.rmSync(path.join(m.lib1, `${A}.mp4`));
  m.ask(A, m.lib1);
  await runSync(m.mac, m.c, m.logf, { once: true });
  assert.equal(m.calls.put, 1);
  const back = JSON.parse(
    fs.readFileSync(path.join(m.lib1, `${A}.json`), "utf8"),
  ) as Entry;
  assert.equal(back.videoId, A);
  assert.equal(back.bytes, 3000);
  assert.ok(back.fromPc, "marked as sent back by the PC");
  assert.equal(back.pcAt, undefined, "none of the PC's bookkeeping");
  assert.equal(fs.statSync(path.join(m.lib1, `${A}.mp4`)).size, 3000);
  assert.ok(!fs.existsSync(path.join(m.state, "pc", "wanted", `${A}.json`)));
  const stat = JSON.parse(
    fs.readFileSync(path.join(m.state, "stats", "day.jsonl"), "utf8").trim(),
  );
  assert.equal(stat.k, "pc");
  assert.equal(stat.id, A);
});

test("asks the PC cannot or need not answer are cleared without a copy", async () => {
  const root = tmp();
  const m = standIn(root);
  m.keep(m.lib1, A, 3000, 1_000);
  await runSync(m.mac, m.c, m.logf, { once: true });
  m.ask(A, m.lib1); // the Mac has it already
  m.ask(B, m.lib1); // the PC does not hold it
  m.ask(C, "/tmp/elsewhere"); // not a library folder
  await runSync(m.mac, m.c, m.logf, { once: true });
  assert.equal(m.calls.put, 0);
  assert.deepEqual(fs.readdirSync(path.join(m.state, "pc", "wanted")), []);
  // An old ask is cleared too.
  fs.rmSync(path.join(m.lib1, `${A}.json`));
  m.ask(A, m.lib1, Date.now() - 7 * 3_600_000);
  await runSync(m.mac, m.c, m.logf, { once: true });
  assert.equal(m.calls.put, 0);
  assert.deepEqual(fs.readdirSync(path.join(m.state, "pc", "wanted")), []);
});

test("the Mac refusing a return (it is fetching the video itself) clears the ask; so does no room on the Mac (the Mac stops waiting)", async () => {
  const root = tmp();
  const m = standIn(root);
  m.keep(m.lib1, A, 3000, 1_000);
  await runSync(m.mac, m.c, m.logf, { once: true });
  fs.rmSync(path.join(m.lib1, `${A}.json`));
  m.ask(A, m.lib1);
  m.calls.refuse = true;
  await runSync(m.mac, m.c, m.logf, { once: true });
  assert.deepEqual(fs.readdirSync(path.join(m.state, "pc", "wanted")), []);
  m.calls.refuse = false;
  m.ask(A, m.lib1);
  await runSync(m.mac, { ...m.c, macMinFreeBytes: 100 * GB }, m.logf, {
    once: true,
  });
  assert.equal(m.calls.put, 1, "only the refused try");
  assert.deepEqual(fs.readdirSync(path.join(m.state, "pc", "wanted")), []);
  assert.ok(m.logs.some((l) => /no room on the Mac/.test(l)));
});

test("the PC copy never grows past its cap: the least recently used leaves, a copy older than all kept is not taken", async () => {
  const root = tmp();
  const m = standIn(root);
  m.keep(m.lib1, A, 3000, 1_000);
  m.keep(m.lib1, B, 3000, 2_000);
  const c = { ...m.c, maxBytes: 6500 };
  await runSync(m.mac, c, m.logf, { once: true });
  m.keep(m.lib1, C, 3000, 3_000);
  await runSync(m.mac, c, m.logf, { once: true });
  assert.deepEqual(
    [...readPcLibrary(c.dir).keys()].sort(),
    [B, C],
    "A, the least recently used, left",
  );
  assert.ok(!fs.existsSync(path.join(c.dir, `${A}.mp4`)));
  // A is still on the Mac and older than everything kept: not copied again (no churn).
  const fetched = m.calls.fetch;
  await runSync(m.mac, c, m.logf, { once: true });
  assert.equal(m.calls.fetch, fetched);
  assert.deepEqual(Object.keys(m.mirrored().videos).sort(), [B, C]);
});

test("the Mac not answering ends the run quietly (the next run catches up); other faults are an error", async () => {
  const root = tmp();
  const m = standIn(root);
  m.calls.down = true;
  assert.equal(await runSync(m.mac, m.c, m.logf), 0);
  assert.ok(m.logs.some((l) => /did not answer three times/.test(l)));
  m.calls.down = false;
  m.mac.list = async () => {
    throw new Error("disk fault");
  };
  assert.equal(await runSync(m.mac, m.c, m.logf, { once: true }), 1);
});

test("the installer keeps the script copy on D:, which every session sees (an agent's AppData writes are not real)", () => {
  const cmd = fs.readFileSync(path.resolve("windows/install-ytlibrary-sync.cmd"), "utf8");
  const dest = /set "DEST=([^"]+)"/.exec(cmd)?.[1] ?? "";
  assert.match(dest, /^D:/i);
  assert.ok(!/LOCALAPPDATA%\Pulse/i.test(dest));
});

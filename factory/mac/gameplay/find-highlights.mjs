// Finds the best moments in new gameplay recordings (TinoTV Twitch VODs, Xbox
// clips, anything dropped in the "Drop clips here" folder) and cuts each one
// into a 40-second candidate clip for the Pulse Factory gameplay lane.
//
// Free and local: scores every second of a recording by sudden loudness
// (crashes, explosions, gunfire, shouting) and on-screen action (scene
// changes), then keeps the strongest non-overlapping windows. With
// APPLE_SOUND_TAGS on (the Mac mini only), Apple's Sound Analysis also names
// what is heard (soundtags.mjs): explosions, gunfire, crashes, shouting and
// laughter lift a second's score, and each clip's meta.json lists its sounds
// and where someone is talking.
//
//   node find-highlights.mjs            process new recordings
//   node find-highlights.mjs --dry      score only, cut nothing
//
// Output: <GAMEPLAY_ROOT>/inbox/<id>/clip.mp4, frames/*.jpg, meta.json
// The Pulse Factory lane reads the inbox; see INBOX-CONTRACT.md.
import { pathToFileURL } from "node:url";
import {
  CLIP_SECONDS,
  probe,
  loudnessPerSecond,
  motionPerSecond,
  excitement,
  pickWindows,
  prepareClip,
  replaceJSON,
  readJSON,
  deliverClip,
  withLock,
} from "./highlight-media.mjs";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";
import {
  classifySound,
  soundBonus,
  soundTagsOn,
  speechShare,
  speechSpans,
  tagsPerSecond,
} from "./soundtags.mjs";

const HOME = os.homedir();
const ROOT =
  process.env.GAMEPLAY_ROOT || path.join(HOME, "Videos", "Pulse Gameplay");
const WATCH = process.env.GAMEPLAY_WATCH
  ? [
      ...process.env.GAMEPLAY_WATCH.split(";"),
      path.join(ROOT, "Drop clips here"),
    ]
  : [
      path.join(HOME, "Videos", "TinoTV VODs"),
      path.join(HOME, "Videos", "Captures", "Xbox DVR"),
      path.join(ROOT, "Drop clips here"),
    ];
const INBOX = path.join(ROOT, "inbox");
const STATE = path.join(ROOT, "state.json");
const NTFY = "https://ntfy.sh/leonida-alerts-547db63b3fb46528bf";
const VIDEO = /\.(mp4|mkv|mov|webm)$/i;
const DRY = process.argv.includes("--dry");

const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

// Exclude existing live picks before ranking so another eligible moment can take the place.
async function liveTaken(file) {
  const vod = path.basename(file).match(/\[(v\d+)\]/)?.[1];
  if (!vod) return [];
  const ranges =
    (await readJSON(path.join(ROOT, "live_taken.json"), {}))[vod] ?? [];
  if (
    !Array.isArray(ranges) ||
    ranges.some(
      (pair) =>
        !Array.isArray(pair) ||
        pair.length !== 2 ||
        !pair.every(Number.isFinite) ||
        pair[1] <= pair[0],
    )
  )
    throw new Error("Invalid live clip ranges");
  return ranges;
}

// What a cut clip sounds like (APPLE_SOUND_TAGS): its tags by seconds heard, and its spoken lines, in clip time.
export function clipSound(windows, tags, w, duration) {
  const from = w.start;
  const seconds = w.whole ? Math.round(duration) : CLIP_SECONDS;
  const heard = {};
  for (const ts of tags.slice(from, from + seconds))
    for (const t of ts) heard[t] = (heard[t] || 0) + 1;
  const speech = speechSpans(windows)
    .map((s) => ({ from: s.from - from, to: s.to - from }))
    .filter((s) => s.to > 0 && s.from < seconds)
    .map((s) => ({ from: Math.max(0, s.from), to: Math.min(seconds, s.to) }));
  return {
    tags: heard,
    speech,
    speech_share: Number(speechShare(speech, seconds).toFixed(2)),
  };
}

// "2026-11-19 Testing: can you swim away from 5 stars [v123].mp4" -> title
function recordingTitle(file) {
  const base = path.basename(file).replace(VIDEO, "");
  return (
    base
      .replace(/^\d{4}-\d{2}-\d{2}\s*/, "")
      .replace(/\s*\[[^\]]+\]$/, "")
      .trim() || base
  );
}

// Xbox auto-upload puts clips in a folder such as OneDrive\Videos\Xbox Game DVR.
// Looked up on every run: it doesn't exist until the first clip uploads, and the
// name varies by console version.
async function oneDriveXboxFolders() {
  const root =
    process.env.GAMEPLAY_ONEDRIVE ||
    process.env.OneDriveConsumer ||
    path.join(HOME, "OneDrive");
  const found = [];
  for (const parent of [
    root,
    path.join(root, "Video"),
    path.join(root, "Videos"),
  ]) {
    const entries = await fs
      .readdir(parent, { withFileTypes: true })
      .catch(() => []);
    for (const e of entries)
      if (e.isDirectory() && /xbox/i.test(e.name))
        found.push(path.join(parent, e.name));
  }
  return found;
}

// The same clip can arrive twice: OneDrive upload and USB into "Drop clips here".
const sameClip = (full, size) => `${path.basename(full).toLowerCase()}|${size}`;

// Normal operation includes the owner's console and Drive folders. An explicit
// watch-only run isolates a replay or test from all other inboxes.
const watchOnly = process.argv.includes("--watch-only");
const explicitWatch = (process.env.GAMEPLAY_WATCH ?? "")
  .split(";")
  .filter((s) => s.trim());

async function listRecordings() {
  if (watchOnly && !explicitWatch.length)
    throw new Error("--watch-only needs GAMEPLAY_WATCH");
  const files = [];
  const directories = watchOnly
    ? explicitWatch
    : [...WATCH, ...(await oneDriveXboxFolders())];
  for (const dir of new Set(directories.filter(Boolean))) {
    let entries = [];
    try {
      entries = await fs.readdir(dir, { withFileTypes: true, recursive: true });
    } catch (error) {
      if (error.code !== "ENOENT") log("Folder unavailable:", dir, error.code);
      continue;
    }
    for (const e of entries) {
      if (
        !e.isFile() ||
        !VIDEO.test(e.name) ||
        /\.(temp|part)\.\w+$|\.part$|\.ytdl$/i.test(e.name)
      )
        continue;
      const full = path.join(e.parentPath || e.path || dir, e.name);
      try {
        const st = await fs.stat(full);
        if (Date.now() - st.mtimeMs < 10 * 60_000) continue;
        files.push({
          full,
          key: full + "|" + st.size,
          size: st.size,
          mtime: st.mtimeMs,
        });
      } catch (error) {
        log("Recording unavailable:", e.name, error.code);
      }
    }
  }
  return files;
}

async function scoreRecording(f, state) {
  const info = await probe(f.full);
  const duration = info.seconds;
  const title = recordingTitle(f.full);
  log("scoring", JSON.stringify(title), Math.round(duration / 60), "min");
  const sound = soundTagsOn() ? await classifySound(f.full) : undefined;
  const tags = sound ? tagsPerSecond(sound, Math.ceil(duration)) : undefined;
  let windows;
  if (duration <= 75) {
    windows = [{ start: 0, peakAt: 0, value: 1, whole: true }];
  } else {
    const [loud, motion] = await Promise.all([
      info.audio ? loudnessPerSecond(f.full) : null,
      motionPerSecond(f.full, duration),
    ]);
    // A surprisingly short track can mean the recording is still arriving.
    // Refuse to mark a truncated scan as done.
    if (loud && loud.length < duration - Math.max(3, duration * 0.02))
      throw new Error("The audio track is incomplete");
    const taken = await liveTaken(f.full);
    windows = pickWindows(
      excitement(loud, motion, tags && soundBonus(tags), tags),
      duration,
      taken,
    );
  }
  const unchanged = async () => {
    const st = await fs.stat(f.full);
    if (st.size !== f.size || st.mtimeMs !== f.mtime)
      throw new Error("Recording changed during analysis");
  };
  await unchanged();
  let created = 0;
  for (const w of windows) {
    const id =
      "gp_" +
      crypto
        .createHash("sha1")
        .update(f.key + "|" + w.start)
        .digest("hex")
        .slice(0, 10);
    if (DRY) {
      log("would cut", id, "at", w.start, "s, score", w.value.toFixed(2));
      continue;
    }
    const delivered = await deliverClip(INBOX, id, async (dir) => {
      const prepared = await prepareClip(f.full, info, w, dir);
      await unchanged();
      return {
        id,
        status: "new",
        source: {
          file: f.full,
          title,
          kind: f.full.includes("TinoTV") ? "twitch_vod" : "xbox_clip",
          duration_seconds: Math.round(duration),
        },
        clip: {
          file: "clip.mp4",
          start_in_source: w.start,
          peak_in_clip: w.whole ? null : w.peakAt - w.start,
          seconds: w.whole ? Math.round(duration) : CLIP_SECONDS,
        },
        score: Number(w.value.toFixed(3)),
        ...(sound ? { sound: clipSound(sound, tags, w, duration) } : {}),
        ...prepared,
        created_at: new Date().toISOString(),
      };
    });
    if (delivered) {
      created++;
      state.unnotified = (state.unnotified ?? 0) + 1;
      await replaceJSON(STATE, state);
    }
  }
  if (!DRY) {
    await unchanged();
    state.done[f.key] = new Date().toISOString();
    await replaceJSON(STATE, state);
  }
  return created;
}

async function processInbox() {
  const state = await readJSON(STATE, undefined);
  if (
    state !== undefined &&
    (!state ||
      !state.done ||
      Array.isArray(state.done) ||
      typeof state.done !== "object")
  )
    throw new Error("Invalid highlight state");
  const recordings = await listRecordings();
  if (!state && !DRY && !process.argv.includes("--include-existing")) {
    await replaceJSON(STATE, {
      done: Object.fromEntries(recordings.map((f) => [f.key, "baseline"])),
    });
    log(
      "first run:",
      recordings.length,
      "existing recording(s) marked as already seen",
    );
    return;
  }
  const current = state ?? { done: {} };
  const seen = new Set(
    Object.keys(current.done).map((key) => {
      const [full, size] = key.split("|");
      return sameClip(full, size);
    }),
  );
  let total = 0;
  for (const f of recordings) {
    const clip = sameClip(f.full, f.size);
    if (seen.has(clip)) continue;
    try {
      total += await scoreRecording(f, current);
      seen.add(clip);
    } catch (e) {
      // A USB copy can still work when the corresponding cloud file cannot hydrate.
      log("skipped for now:", f.full, e?.message || e);
    }
  }
  const due =
    !current.notifiedAt ||
    Date.now() - Date.parse(current.notifiedAt) >= 60 * 60_000;
  if (!DRY && !watchOnly && current.unnotified && due) {
    try {
      const r = await fetch(NTFY, {
        method: "POST",
        body:
          current.unnotified +
          " gameplay moment(s) ready for Pulse Gaming to review.",
        headers: { Title: "Gameplay moments found", Tags: "video_game" },
        signal: AbortSignal.timeout(15_000),
      });
      if (!r.ok) throw new Error("HTTP " + r.status);
      current.unnotified = 0;
      current.notifiedAt = new Date().toISOString();
      await replaceJSON(STATE, current);
    } catch (error) {
      log("Gameplay alert pending:", error.message);
    }
  }
  log("done:", total, "clip(s) in", INBOX);
}

export async function main() {
  if (watchOnly && !process.env.GAMEPLAY_ROOT)
    throw new Error("Specify an isolated GAMEPLAY_ROOT for --watch-only");
  if (DRY) return processInbox();
  await fs.mkdir(INBOX, { recursive: true });
  if (!watchOnly) {
    await fs.mkdir(path.join(ROOT, "Drop clips here"), { recursive: true });
  }
  return withLock(path.join(ROOT, ".finder.lock"), processInbox);
}

if (
  process.argv[1] &&
  pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url
)
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });

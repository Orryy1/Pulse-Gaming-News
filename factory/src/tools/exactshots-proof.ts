// The exact-shots proof (5 Dec 2026, the Half-Life ranking Ha5JqyG2S4o): the same script and voice, recut only. Reads an
// episode dumped as JSON ({ ep: { id, script_json, assets_json } }, e.g. from a COPY of the database), finds each line's
// moment in the scene indexes under --data (src/assets/exactshots.ts), cuts the clips into --out/ep/exact, pins them over
// their sentences in the episode's own stored plan, and writes:
//   <out>/after.json   the episode with the new clips and plan, for a sandbox render
//   <out>/table.md     line by line for the first --until seconds: what was on screen before, what is now
//   <out>/said.json    with --before-video and --after-video, the "shows what is said" check of both renders
// Usage: node --import tsx src/tools/exactshots-proof.ts <episode.json> --data=<data dir> --out=<dir> [--until=180]
//          [--sources=<dir of <videoId>.mp4 whole copies>] [--before-video=<mp4>] [--after-video=<mp4>]
// No model call except the local vision model for the check (wrap the run in the PC orchestrator), and no download.
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import {
  LONG_TAIL_SECONDS,
  openChaptersAtBreaks,
  type LongPlan,
} from "../render/longplan.ts";
import { buildSegments } from "../render/timeline.ts";
import { segmentInputs } from "../pipeline.ts";
import { lineBriefs } from "../editorial/linebrief.ts";
import {
  checkShowsSaid,
  lineTimes,
  mediaAt,
  type ShowsSaidReport,
} from "../qa/showssaid.ts";
import {
  chosenForLine,
  gatherExactShots,
  localCopyOf,
  pinExactShots,
  sameGamePins,
  screenAndJudge,
  clipGame,
} from "../assets/exactshots.ts";
import { isLocalVideo } from "../render/components/localvideo/plan.ts";
import { FFMPEG } from "../lib/bin.ts";

const run = promisify(execFile);
const args = process.argv.slice(2);
const flag = (n: string) =>
  args.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3);
const file = args.find((a) => !a.startsWith("--"));
const dataDir = flag("data");
const out = path.resolve(flag("out") ?? "exactshots-proof");
const until = Number(flag("until") ?? 180);
if (!file || !dataDir) {
  console.error(
    "usage: exactshots-proof.ts <episode.json> --data=<data dir> --out=<dir> [--until=180] [--sources=<dir>]",
  );
  process.exit(2);
}
const { ep } = JSON.parse(fs.readFileSync(file, "utf8"));
const s = ep.script_json;
const a = ep.assets_json;
const words = a.words ?? [];
const duration = (a.durationSeconds ?? 300) + LONG_TAIL_SECONDS;
const segments = openChaptersAtBreaks(
  buildSegments(segmentInputs(s, Boolean(a.desk)), words, duration),
  a.breaks,
);
const briefs = lineBriefs(s);
const times = lineTimes(briefs, segments, words);
const sources = flag("sources");
const epDir = path.join(out, "ep");
await fsp.mkdir(epDir, { recursive: true });

const got = await gatherExactShots({
  briefs,
  times,
  dataDir,
  episodeDir: epDir,
  until,
  // --check: every cut screened and judged by the local vision model, as in production (screenAndJudge).
  ...(args.includes("--check") ? { check: screenAndJudge } : {}),
  // --opening-fix: LONG_OPENING_CONTRACT=fix, as on the Mac: one clip holds at most 4 s in the first two minutes.
  ...(args.includes("--opening-fix") ? { opening: { until: 120, max: 4 } } : {}),
  taken: a.clips.flatMap((c: { span?: { source: string; from: number; to: number } }) => {
    const id = /[?&]v=([\w-]{11})/.exec(c.span?.source ?? "")?.[1];
    return id && c.span ? [{ videoId: id, from: c.span.from, to: c.span.to }] : [];
  }),
  sourceOf: async (index) => {
    const own = sources
      ? path.join(sources, `${index.source.videoId}.mp4`)
      : "";
    if (own && fs.existsSync(own)) return own;
    return localCopyOf(index, dataDir);
  },
});
const clips = [...a.clips, ...got.clips];
const at = new Map(
  clips.map((c: { file: string }, k: number) => [c.file, k] as const),
);
const before: LongPlan = a.longPlan;
// The production rules (src/pipeline.ts, LONG_EXACT_SHOTS): a looser match never covers a shot chosen for its line.
const images = a.images ?? [];
const shotAt = (sec: number) => before.shots.find((x) => x.start <= Math.round(sec * before.fps) && Math.round(sec * before.fps) < x.end);
const lineAt = (start: number) => briefs.findIndex((_, i) => Math.abs(times[i]!.start - start) < 0.05);
const exactPlan = pinExactShots(
  before,
  got.pins.flatMap((p) => {
    if (!at.has(p.file)) return [];
    const under = shotAt((p.start + p.end) / 2);
    const line = lineAt(p.start);
    if (p.how === "loose" && under && line >= 0 && chosenForLine(under, briefs[line], images)) return [];
    return [{ start: p.start, end: p.end, clip: at.get(p.file)!, frames: Math.floor((clips[at.get(p.file)!]!.durationSeconds ?? 0) * 30) }];
  }),
);
// The production order (src/pipeline.ts, LONG_EXACT_SHOTS): exact moments, then each remaining line's own game footage.
const ranked = [...s.entries].sort((x: { rank: number }, y: { rank: number }) => y.rank - x.rank);
const kept = new Set(got.pins.map((p) => p.start));
const exactLines = new Set(got.picks.filter((p) => kept.has(times[p.line]!.start)).map((p) => p.line));
if (!args.includes("--check")) console.log("note: without --check the cuts are neither screened nor judged, and no spoiler guard applies");
const opening = args.includes("--opening-fix");
const fallback = sameGamePins(
  exactPlan,
  briefs,
  opening ? times.map((t) => (t.start < 120 ? { start: t.start, end: Math.min(t.end, t.start + 4) } : t)) : times,
  clips.map((c: { file: string; beatIndex?: number; durationSeconds?: number; provenance?: string; stock?: boolean; label?: string }) => ({
    game: clipGame(c, (b) => ranked[b]?.game_title),
    seconds: c.durationSeconds,
    usable: !c.stock && !c.label && !isLocalVideo(c) && !/^Exact shot of /.test(c.provenance ?? ""),
  })),
  { pinned: exactLines, until, replaceable: (shot, line) => !chosenForLine(shot, briefs[line], images) },
);
const after = pinExactShots(exactPlan, fallback);
console.log("same-game fallback lines:", fallback.length);
fs.writeFileSync(
  path.join(out, "after.json"),
  JSON.stringify({
    ep: {
      ...ep,
      assets_json: {
        ...a,
        clips,
        longPlan: after,
        longPlanVisualInputs: {
          ...a.longPlanVisualInputs,
          files: clips.map((c: { file: string }) => c.file),
        },
        exactShots: {
          at: new Date().toISOString(),
          voice: `${a.durationSeconds ?? 0}|${words.length}`,
          pins: got.pins,
          wanted: got.wanted,
          found: got.clips.length,
          missing: got.games.missing,
        },
      },
    },
  }),
);

// What a shot shows, in a few words: the clip's source and moment, the picture's kind, or the filler.
const what = (
  plan: LongPlan,
  sec: number,
  list: Array<{
    provenance?: string;
    reason?: string;
    kind?: string;
    file?: string;
  }>,
): string => {
  const f = Math.round(sec * plan.fps);
  const shot = plan.shots.find((x) => x.start <= f && f < x.end);
  if (!shot) return "-";
  const m = shot.media;
  if (m.type === "clip") {
    const c = list[m.index] as
      | { provenance?: string; reason?: string }
      | undefined;
    const p = c?.provenance ?? "";
    const exact = /^Exact shot/.test(p)
      ? `EXACT: ${(c?.reason ?? "").replace(/^exact shot: /, "")}`
      : "";
    const src = /"([^"]+)"/.exec(p)?.[1] ?? c?.reason ?? "clip";
    return `moving: ${exact || src}`.slice(0, 110);
  }
  if (m.type === "image") {
    const im = a.images[m.index] as
      | { kind?: string; provenance?: string; file?: string }
      | undefined;
    return `still: ${im?.kind ?? ""} ${(im?.provenance ?? im?.file ?? "").slice(0, 70)}`.slice(
      0,
      110,
    );
  }
  return m.type === "filler" ? "filler visual (graphic)" : m.type;
};
const rows: string[] = ["| time | line | before | now |", "|---|---|---|---|"];
for (const [i, b] of briefs.entries()) {
  const t = times[i]!;
  if (t.start >= until) break;
  const mid = (t.start + t.end) / 2;
  const cell = (x: string) => x.replace(/\|/g, "/").replace(/\s+/g, " ");
  rows.push(
    `| ${Math.floor(t.start / 60)}:${String(Math.floor(t.start % 60)).padStart(2, "0")} | ${cell(b.text.slice(0, 120))} | ${cell(what(before, mid, a.clips))} | ${cell(what(after, mid, clips))} |`,
  );
}
fs.writeFileSync(path.join(out, "table.md"), rows.join("\n") + "\n");
console.log(
  JSON.stringify(
    {
      wanted: got.wanted,
      found: got.clips.length,
      exact: got.picks.filter((p) => p.how === "exact").length,
      games: got.games,
    },
    null,
    1,
  ),
);

// The "shows what is said" check of both renders, frame by frame (the local vision model).
const grab = (video: string) => async (sec: number, dest: string) => {
  await run(
    FFMPEG,
    [
      "-y",
      "-v",
      "error",
      "-ss",
      sec.toFixed(2),
      "-i",
      video,
      "-frames:v",
      "1",
      "-q:v",
      "3",
      dest,
    ],
    { timeout: 60_000 },
  );
  return dest;
};
const said: Record<
  string,
  Omit<ShowsSaidReport, "lines"> & { lines: unknown[] }
> = {};
for (const [name, video, plan] of [
  ["before", flag("before-video"), before],
  ["after", flag("after-video"), after],
] as const) {
  if (!video) continue;
  const r = await checkShowsSaid({
    briefs,
    segments,
    words,
    plan,
    frame: grab(video),
    workDir: path.join(out, `frames_${name}`),
    until,
  });
  said[name] = {
    ...r,
    lines: r.lines.map((l) => ({
      t: Math.round(l.start),
      line: l.text.slice(0, 90),
      game: l.game,
      show: l.show.slice(0, 80),
      media: mediaAt(plan, (l.start + l.end) / 2),
      verdict: l.verdict,
      seen: l.seen,
    })),
  };
  console.log(name, {
    share: r.share,
    judged: r.judged,
    checked: r.checked,
    movingExact: r.movingExact,
  });
}
if (Object.keys(said).length)
  fs.writeFileSync(path.join(out, "said.json"), JSON.stringify(said, null, 1));

// The moving share of a long video's plan before and after LONG_MOVING_FILL (src/render/movingfill.ts), with no model
// call and no render: reads an episode dumped as JSON ({ ep: { id, script_json, assets_json } }, e.g. from a COPY of the
// database), takes its stored plan (or rebuilds one from its assets), fills it and prints both measures per chapter.
// Usage: node --import tsx src/tools/moving-proof.ts <episode.json> [--replan] [--clips=<extra clips json>]...
//   --replan      plan afresh from the stored assets (the planner as it is today) instead of the stored plan
//   --clips=FILE  a JSON array of more clips (a re-gather in a scratch copy) appended before planning; implies --replan
import fs from "node:fs";
import {
  buildLongPlan,
  chapterPictureAudit,
  momentKeys,
  momentWindows,
  openChaptersAtBreaks,
  LONG_FPS,
  LONG_TAIL_SECONDS,
  type LongPlan,
} from "../render/longplan.ts";
import { buildSegments } from "../render/timeline.ts";
import { segmentInputs, variantOf } from "../pipeline.ts";
import { movingShare } from "../qa/movingshare.ts";
import { fillWithFootage, matchedShare, momentAtFrame } from "../render/movingfill.ts";

const args = process.argv.slice(2);
const file = args.find((x) => !x.startsWith("--"))!;
const extra = args
  .filter((x) => x.startsWith("--clips="))
  .flatMap((x) => JSON.parse(fs.readFileSync(x.slice(8), "utf8")));
const replanning = args.includes("--replan") || extra.length > 0;
const { ep } = JSON.parse(fs.readFileSync(file, "utf8"));
const s = ep.script_json;
const a = ep.assets_json;
const clips = [...(a.clips ?? []), ...extra];
const words = a.words ?? [];
const duration = (a.durationSeconds ?? 300) + LONG_TAIL_SECONDS;
const segments = openChaptersAtBreaks(
  buildSegments(segmentInputs(s, Boolean(a.desk)), words, duration),
  a.breaks,
);
const moments = [...(s.entries ?? [])]
  .sort((x: any, y: any) => y.rank - x.rank)
  .map((e: any) => e.moments ?? []);
const doc = s.evergreen_format === "documentary";
const plan: LongPlan = replanning
  ? buildLongPlan({
      segments,
      words,
      durationSeconds: duration,
      images: a.images.map((i: any) => ({
        kind: i.kind,
        aspect: i.aspect,
        beatIndex: i.beatIndex,
        moment: i.moment,
        file: i.file,
        sourceUrl: i.sourceUrl,
        named: i.named,
      })),
      clips: clips.map((c: any) => ({
        durationSeconds: c.durationSeconds,
        beatIndex: c.beatIndex,
        role: c.role,
        moment: c.moment,
        span: c.span,
        stock: c.stock,
        cutsceneMatch: c.cutsceneMatch,
      })),
      noRepeats: true,
      variant: variantOf(ep.id),
      realPinnedOnly: true,
      momentCounts: moments.map((m: any[]) => m.length),
      strictMomentVisuals: true,
      lastResort: true,
      momentKeys: moments.map((e: any[]) => e.map(momentKeys)),
      momentFillers: moments.map((e: any[]) => e.map((m: any) => m.filler)),
      takeEntry: s.take_entry,
      rhythm: true,
      entryPace: !doc,
      bookend: true,
      coldOpenFrames: 90,
      movingFirst: true,
      accentStillFrames: 75,
      clipRemainders: true,
      stillMaxShows: 2,
      minMovingShare: s.evergreen_format === "ranking" ? 0.5 : 0,
    })
  : a.longPlan;
const windows = momentWindows(
  segments,
  words,
  moments.map((m: any[]) => m.length),
  moments.map((e: any[]) => e.map(momentKeys)),
);
const filled = fillWithFootage(plan, {
  segments,
  clips,
  images: a.images,
  takeEntry: s.take_entry,
  accentFrames: 75,
  minClipFrames: 39,
  maxClipFrames: 8 * LONG_FPS,
  momentAt: momentAtFrame(windows, plan.fps),
});
const tell = (name: string, p: Pick<LongPlan, "shots" | "fps">) => {
  const ms = movingShare({ shots: p.shots, fps: p.fps, words, clips });
  const audit = chapterPictureAudit(p, segments, a.images, s.take_entry);
  const matched = matchedShare(p, { segments, takeEntry: s.take_entry, momentAt: momentAtFrame(windows, p.fps), clips, images: a.images });
  console.log(`  chapters on a picture or clip matched to the sentence on screen: ${(matched * 100).toFixed(1)}%`);
  console.log(
    `${name}: moving ${(ms.movingShare * 100).toFixed(1)}% of narration, stills ${(ms.stillShare * 100).toFixed(1)}% of runtime, graphics ${(ms.graphicsShare * 100).toFixed(1)}%  (clip ${ms.screen.clip.toFixed(0)} s, image ${ms.screen.image.toFixed(0)} s, plate ${ms.screen.plate.toFixed(0)} s, filler ${ms.screen.filler.toFixed(0)} s)`,
  );
  console.log(
    `  per chapter moving: ${audit.chapters.map((c) => `${c.entry ?? "-"}:${Math.round(c.movingShare * 100)}%`).join(" ")}`,
  );
  return ms;
};
console.log(
  `${ep.id} "${s.youtube?.title ?? s.headline}": ${clips.length} clips, ${clips.reduce((n: number, c: any) => n + (c.durationSeconds ?? 0), 0).toFixed(0)} s of footage; ${replanning ? "replanned" : "stored plan"}`,
);
tell("before", plan);
tell("after LONG_MOVING_FILL", { shots: filled.shots, fps: plan.fps });
console.log(
  `  replaced ${filled.replaced} still shots, ${(filled.frames / plan.fps).toFixed(0)} s to footage, ${filled.accents} accents kept${filled.skipped ? `, skipped: ${filled.skipped}` : ""}`,
);

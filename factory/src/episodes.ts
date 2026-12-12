import type { Db } from "./db.ts";
import type { StoryCluster } from "./discovery/cluster.ts";
import type { Script, FactCheck } from "./editorial/schema.ts";

export const STATUSES = [
  "selected", //    story chosen, nothing produced yet
  "scripted", //    script written and fact-checked
  "voiced", //      narration + timings on disk
  "rendered", //    MP4 rendered and passed QA
  "awaiting_approval",
  "approved",
  "uploading", //   session may exist; never create a second one blindly
  "uploaded", //    video id known; waiting for processing
  "published", //   terminal success
  "rejected", //    terminal: editorial or human decision
  "failed", //      terminal: gave up after retries or a fatal error
] as const;
export type Status = (typeof STATUSES)[number];

export interface Episode {
  id: string;
  story_hash: string;
  status: Status;
  story_json: StoryCluster;
  script_json: Script | null;
  factcheck_json: FactCheck | null;
  assets_json: EpisodeAssets | null;
  qa_json: Record<string, unknown> | null;
  approval_mode: string | null;
  approved_by: string | null;
  approval_requested_at: string | null;
  upload_session_uri: string | null;
  youtube_video_id: string | null;
  youtube_status: string | null;
  publish_at: string | null;
  lane: string;
  priority: number;
  slot_at: string | null;
  attempts: number;
  last_error: string | null;
  next_attempt_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface EpisodeAssets {
  /** GRAPHICS_FRAME_CHECK faulted these cards ("card3") on a render: the next plan's audit leaves them out. */
  gfxMuted?: string[];
  /** PREMAKE_REFRESH (src/premakerefresh.ts): a pre-made Short made again before upload, and the made one kept. */
  premadeRefresh?: import("./premakerefresh.ts").PremakeRefresh;
  /** SHORT_FOOTAGE_WAIT: the Short waited once for a YouTube pause to lift and gathered again. */
  footageWait?: { at: string; why: string };
  /**
   * LONG_MOVING_MIN (src/pipeline.ts stepRenderLong): the planned moving share before and after the gate's gather
   * rounds for the thinnest chapters, what they added and which chapters; once per video.
   */
  movingGate?: {
    at: string;
    min: number;
    before: number;
    after: number;
    rounds: number;
    added: number;
    seconds: number;
    entries: number[];
  };
  /** Media was gathered a second time, richer, after a red media rubric. */
  rich?: boolean;
  /** A long video's sentences without a picture of their own were topped up, one search each (fillSentencePictures). */
  filled?: { before: number; after: number };
  /** The footage-first gather ran (src/assets/footagefirst.ts): its counts, so it runs once per video. */
  footageFirst?: import("./assets/footagefirst.ts").FootageReport;
  /** The filler visuals were chosen for the documentary's bare and stock-only lines (src/assets/fillers.ts). */
  fillersChosen?: {
    chosen: number;
    counts: Record<string, number>;
    at: string;
    /** The graphics pre-pass has looked at the filler shots (they were chosen after an earlier pre-pass). */
    checked?: boolean;
  };
  /** Concept sketches drawn for bare scene lines (src/assets/illustrate.ts): how many were asked, drawn, kept. */
  sketches?: {
    asked: number;
    drawn: number;
    kept: number;
    dropped: number;
    failed: number;
    seconds: number;
  };
  /** A Short cut from a long ranking: the section's seconds in the long video and the files cut from it. */
  cutdown?: { start: number; end: number; video: string; background: string };
  /** The rebuilt gameplay Short: when its lines sit, for the render (src/render/GameplayShort.tsx). */
  gameplayShort?: {
    hookEnd: number;
    payoffAt: number;
    answerAt: number;
    voiced: Array<{ start: number; end: number }>;
  };
  audio?: string;
  words?: Array<{ text: string; start: number; end: number }>;
  durationSeconds?: number;
  srt?: string; // captions.srt, uploaded as the video's English caption track
  voice?: { provider: "local" | "elevenlabs"; id: string; name: string }; // who narrated, for the Discord card and analytics
  /** The desk experiment: a second presenter asked the viewer's question before the take. */
  desk?: { voice: { id: string; name: string }; question: string };
  /** The new-look test: this Short got the editor's dressing (src/render/Short.tsx `suite`). */
  suite?: boolean;
  /** Pip the mascot test: this Short carried Pip (src/render/components/Pip.tsx); unset before the test began. */
  mascot?: boolean;
  /** The weekly retention test this news Short was written under (src/growth.ts): which test and which variant. */
  test?: { key: string; variant: "A" | "B"; label: string };
  /** Each entry's own colour from its key art ("#rrggbb", null when it has none): src/assets/palette.ts. */
  palette?: Array<string | null>;
  /** Graphics the graphics check faulted ("entry:moment"), left out of the next render. */
  quietMoments?: string[];
  /** Chapter breathers the graphics check faulted (their index), shown as the plain title card instead. */
  quietBreaks?: number[];
  /** The graphics check ran on stills before the render (src/qa/graphicscheck.ts): how many it looked at and muted. */
  graphicsPrepass?: { checked: number; muted: number; at: string };
  /** Full re-renders the post-render graphics check has asked for so far (capped by GRAPHICS_RERENDER_PASSES). */
  graphicsPasses?: number;
  /** The new-look Short's custom thumbnail (frame 0), uploaded once the Short is processed. */
  shortThumb?: string;
  /** Which side of the Shorts thumbnail test this Short is on (src/shortthumb.ts); unset when no test ran. */
  shortThumbArm?: string;
  /** PEOPLE_INSETS: the real people the Short names with their licensed face photos (src/assets/people.ts); [] when none. */
  people?: import("./assets/people.ts").PersonPortrait[];
  /** MENTION_*: the mention insets' pictures for the kinds the gather looked for (src/assets/mentions.ts). */
  mentions?: import("./assets/mentions.ts").MentionsFound;
  shortDepthArm?: string; // SHORT_PARALLAX_SHARE: "depth" or "flat" while the test runs
  /** SHORT_SOUND_PLAN (src/render/untemplate.ts): "sparse" or "v3" while the sound test runs. */
  shortSoundArm?: "sparse" | "v3";
  /** SHORT_LAYOUTS (src/render/untemplate.ts): the arm and the opening and closing drawn, while the layout test runs. */
  shortShape?: { arm: "on" | "off"; open: "card" | "footage" | "lower"; close: "card" | "hold"; line?: string; skipped?: string };
  /** SHORT_SOUND_PLAN: the effect sequence the sparse plan chose, kept by a retry or regather while the arm holds. */
  shortSoundSequence?: string;
  /** SHORT_FIRST_SHOT_MIN_S (src/untemplatestep.ts): the arm, the minimum held to and whether it changed the plan. */
  shortFirstShot?: import("./untemplatestep.ts").FirstShotRecord;
  evidenceArm?: "board" | "plain"; // EVIDENCE_STYLE_SHARE: the eligible (mystery or lore) episode's arm (src/evidencestyle.ts)
  /** Autocomplete terms this video really answers (src/searchterms.ts), for its tags and description. */
  searchTerms?: string[];
  /** The new-look opening: the hero art's subject cut out by the depth model (src/render/parallax.ts). */
  heroCut?: { fg: string; x?: number };
  plan?: import("./render/plan.ts").RenderPlan; // the render plan, persisted so a retried render is identical
  /** SHOT_PLAN_PANEL: the panel's arm, its candidate plans with their measurements and marks, the pick and the fix. */
  plan_panel?: import("./render/planpanel.ts").PlanPanelRecord;
  /** FRAME_FOCUS: the arm, and for the check arm each spoken line's focus verdict and the summary. */
  frame_focus?: import("./qa/framefocus.ts").FrameFocusRecord;
  images?: Array<{
    file: string;
    kind: string;
    aspect: number;
    sourceUrl: string;
    provenance: string;
    blurFile?: string;
    /** FILL_FRAME: the picture extended to the frame's shape by the PC's image model (src/gpuvis/fill.ts). */
    fillFile?: string;
    /** UPSCALE_STILLS: the picture enlarged by Real-ESRGAN, or by whole pixels for pixel art (src/gpuvis/upscale.ts). */
    upFile?: string;
    /** FILL_FRAME: the fill failed its own margin check; not asked for again on a retry. */
    fillRejected?: boolean;
    beatIndex?: number;
    moment?: number;
    label?: string;
    wordy?: boolean;
    luma?: number; // mean brightness, measured under SHORT_BRIGHT
    aesthetic?: number; // APPLE_AESTHETICS: Apple Vision's aesthetics score, -1 to 1 (src/assets/appleaesthetics.ts)
    frame?: boolean; // a trailer frame, a last-resort still
    bigText?: boolean; // the local OCR found big lettering in what the vertical crop keeps
    then?: boolean;
    focusX?: number;
    forWords?: string;
    role?: "hook";
    /** GAME_LIBRARY: the library asset this is (src/assets/gamelib.ts assetKey), for the usage ledger. */
    libKey?: string;
    /** QA_FLATTEN_DEPTH: the final check faulted this still's depth edges, so it renders flat from then on. */
    depthFault?: boolean;
    layers?: {
      bg: string;
      mid: string;
      fg: string;
      fgx?: number;
      mesh?: import("./render/parallax.ts").Mesh; // the 3D photo maps (src/render/orbit.ts)
    }; // 2.5D depth layers (src/render/parallax.ts)
    /** The picture before it was upscaled (src/assets/upscale.ts); `file` is then the upscaled copy. */
    upscaledFrom?: string;
    /** LONG_NAMED_ART: the character the picture shows; it opens the sentence naming them (src/assets/namedart.ts). */
    named?: string;
  }>; // wordy: the local screen saw menu or HUD text on it
  video?: string;
  poster?: string;
  musicFile?: string | null;
  clips?: Array<{
    detailKb?: number; // detail left in the vertical crop (src/assets/cliptext.ts clipDetailKb)
    file: string;
    sourceUrl: string;
    provenance: string;
    durationSeconds: number;
    youtubeSource?: { videoId: string; title: string; uploader: string };
    cutsceneMatch?: { targetKey?: string; requestedTarget?: string; how: "chapter" | "caption" | "scene upload" | "spread" | "index" };
    blurFile?: string;
    beatIndex?: number;
    role?: "hook";
    stock?: boolean;
    audio?: boolean;
    motion?: number;
    luma?: number;
    label?: string;
    reason?: string;
    startSeconds?: number;
    moment?: number;
    credit?: string;
    /** Where in its source video the clip was cut (seconds): the planner never plays one moment twice in a chapter. */
    span?: { source: string; from: number; to: number };
    /** APPLE_SMART_CROP: the subject-following upright crop (src/render/smartcrop.ts), made once on the Mac. */
    crop?: import("./render/smartcrop.ts").ClipCrop;
    /** The sentence this clip was chosen for (GAME_LIBRARY): the planner puts it under those words. */
    forWords?: string;
    /** GAME_LIBRARY: the library asset this is (src/assets/gamelib.ts assetKey), for the usage ledger. */
    libKey?: string;
  }>;
  steam?: {
    appId: number;
    name: string;
    facts: import("./assets/steam.ts").SteamFacts;
  };
  /** Media a failed release check took out (src/qa/recut.ts), and how many recuts it has had. */
  releaseRepair?: { excludedFiles: string[]; excludedSources?: string[]; recuts?: number };
  /** The plan the pre-render check last left behind (src/qa/preRenderGate.ts planKey). */
  preRenderChecked?: string;
  longPlanVisualInputs?: { version: 1; files: string[]; strict: boolean };
  /** LONG_EXACT_SHOTS (src/assets/exactshots.ts): the exact clips' windows on the narration, by file, made once per video. */
  exactShots?: {
    at: string;
    voice?: string;
    pins: Array<{ start: number; end: number; file: string; how?: "exact" | "loose" }>;
    wanted: number;
    found: number;
    missing: string[];
    /** Lines the picture check could not judge (the vision model paused or down): gathered again on a later render. */
    retry?: number[];
    /** Gathers so far (src/assets/exactshots.ts EXACT_GATHER_TRIES). */
    tries?: number;
  };
  longPlan?: import("./render/longplan.ts").LongPlan; // the long-form render plan
  /** A documentary's end card: the newest public documentary when this one was rendered (src/youtube/nextdoc.ts); null when there was none. */
  nextDoc?: {
    id: string;
    videoId: string;
    title: string;
    thumb: string | null;
  } | null;
  /** A documentary's community post and poll, drafted when it went live, for the owner to paste (src/social/community.ts). */
  community?: import("./social/community.ts").CommunityDrafts;
  /** Zoom-to-the-detail annotations (src/assets/annotate.ts): the sentence, its picture and where the named thing sits. */
  annotations?: Array<{
    entry: number;
    moment: number;
    image: number;
    box: [number, number, number, number];
    label: string;
  }>;
  /** Named details written in the pictures (src/assets/ocr.ts), marked by the documentary's camera; same shape. */
  textDetails?: Array<{
    entry: number;
    moment: number;
    image: number;
    box: [number, number, number, number];
    label: string;
  }>;
  breaks?: Array<{ start: number; end: number }>; // a documentary's breathers before each chapter (seconds, narration silent)
  thumb?: string; // thumb.jpg for the long-form video
  thumbVariants?: string[]; // thumb_b.jpg, thumb_c.jpg: extra designs for YouTube's Test & compare
  packaging?: import("./packaging/lab.ts").PackagingRecord; // PACKAGING_LAB: the scored title and thumbnails, the second chance
  eraDropped?: boolean; // the store page was of a later version than the release the Short is about
  officialTrailer?: {
    videoId: string;
    title: string;
    publisher: string;
    channelTitle: string;
    url: string;
    clipSeconds: number;
  }; // the publisher's YouTube trailer, for games not on Steam
  /** CHARACTER_QUOTES (src/charquotestep.ts): each quote's clip and where it plays on the narration's timeline. */
  quotes?: Array<
    import("./assets/quoteclip.ts").PreparedQuote & {
      start: number;
      end: number;
      speaker: string;
      text: string;
      game: string;
      credit: string;
      /** "trailer": an official trailer's line (src/assets/trailerlines.ts), not a cutscene. */
      origin?: "trailer";
    }
  >;
}

export async function getEpisode(
  db: Db,
  id: string,
): Promise<Episode | undefined> {
  const [row] = await db.query<Episode>(
    `SELECT * FROM episodes WHERE id = $1`,
    [id],
  );
  return row;
}

export async function listEpisodes(db: Db, limit = 20): Promise<Episode[]> {
  return db.query<Episode>(
    `SELECT * FROM episodes ORDER BY created_at DESC LIMIT $1`,
    [limit],
  );
}

/** Episodes that can be advanced right now, oldest first. */
export async function dueEpisodes(
  db: Db,
  now = new Date(),
): Promise<Episode[]> {
  // The clock is passed in so holds (a slot, a quota reset) are judged by the factory's time, not the database's.
  return db.query<Episode>(
    `SELECT * FROM episodes
     WHERE status NOT IN ('published','rejected','failed')
       AND (next_attempt_at IS NULL OR next_attempt_at <= $1)
     ORDER BY priority DESC, created_at ASC`,
    [now],
  );
}

export async function createEpisode(
  db: Db,
  id: string,
  cluster: StoryCluster,
  lane: { lane: string; priority: number; slotAt?: Date } = {
    lane: "news",
    priority: 50,
  },
): Promise<boolean> {
  // cluster may carry gameHint from the editor's selection.
  const rows = await db.query(
    `INSERT INTO episodes (id, story_hash, status, story_json, lane, priority, slot_at) VALUES ($1, $2, 'selected', $3, $4, $5, $6)
     ON CONFLICT (story_hash) DO NOTHING RETURNING id`,
    [
      id,
      cluster.hash,
      JSON.stringify(cluster),
      lane.lane,
      lane.priority,
      lane.slotAt ?? null,
    ],
  );
  return rows.length === 1;
}

/**
 * Compare-and-set transition: only moves the row if it is still in `from`,
 * so a duplicate worker can never advance (or upload) the same step twice.
 */
export async function transition(
  db: Db,
  id: string,
  from: Status,
  to: Status,
  fields: Partial<Record<keyof Episode, unknown>> = {},
): Promise<boolean> {
  const cols = Object.keys(fields);
  const sets = cols.map((c, i) => `${c} = $${i + 4}`);
  const values = cols.map((c) => {
    const v = (fields as Record<string, unknown>)[c];
    return v !== null && typeof v === "object" && !(v instanceof Date)
      ? JSON.stringify(v)
      : v;
  });
  // A step change resets the retry bookkeeping unless the caller sets it.
  const defaults = [
    "attempts" in fields ? "" : "attempts = 0",
    "last_error" in fields ? "" : "last_error = NULL",
    "next_attempt_at" in fields ? "" : "next_attempt_at = NULL",
  ].filter(Boolean);
  const rows = await db.query(
    `UPDATE episodes SET ${["status = $3", "updated_at = now()", ...defaults, ...sets].join(", ")}
     WHERE id = $1 AND status = $2 RETURNING id`,
    [id, from, to, ...values],
  );
  return rows.length === 1;
}

export async function recordFailure(
  db: Db,
  id: string,
  error: string,
  retryInMinutes: number,
): Promise<number> {
  const [row] = await db.query<{ attempts: number }>(
    `UPDATE episodes SET attempts = attempts + 1, last_error = $2, updated_at = now(),
       next_attempt_at = now() + make_interval(mins => $3)
     WHERE id = $1 RETURNING attempts`,
    [id, error.slice(0, 2000), retryInMinutes],
  );
  return row?.attempts ?? 0;
}

export async function logEvent(
  db: Db,
  episodeId: string | null,
  kind: string,
  detail: Record<string, unknown> = {},
): Promise<void> {
  await db.query(
    `INSERT INTO events (episode_id, kind, detail) VALUES ($1, $2, $3)`,
    [episodeId, kind, JSON.stringify(detail)],
  );
}

export async function markSeen(
  db: Db,
  hash: string,
  title: string,
  decision: string,
  reason = "",
): Promise<void> {
  await db.query(
    `INSERT INTO seen_stories (story_hash, title, decision, reason) VALUES ($1, $2, $3, $4)
     ON CONFLICT (story_hash) DO UPDATE SET decision = EXCLUDED.decision, reason = EXCLUDED.reason`,
    [hash, title.slice(0, 300), decision, reason.slice(0, 500)],
  );
}

export async function seenHashes(db: Db): Promise<Set<string>> {
  const rows = await db.query<{ story_hash: string }>(
    `SELECT story_hash FROM seen_stories WHERE seen_at > now() - interval '7 days'`,
  );
  return new Set(rows.map((r) => r.story_hash));
}

export async function recentHeadlines(db: Db, days = 5): Promise<string[]> {
  const rows = await db.query<{ h: string }>(
    `SELECT COALESCE(script_json->>'headline', story_json->>'headline') AS h FROM episodes
     WHERE created_at > now() - make_interval(days => $1) AND status <> 'failed' ORDER BY created_at DESC LIMIT 30`,
    [days],
  );
  return rows.map((r) => r.h).filter(Boolean);
}

/** Episodes started today (UTC) that have not failed or been rejected. */
/** Episodes created today in the owner's day (Europe/London), excluding failed and rejected. */
/** Episodes made today (all lanes but the owner's gameplay Shorts, which are extra), or one lane's. */
export async function countToday(
  db: Db,
  timeZone = "Europe/London",
  lane?: string,
): Promise<number> {
  // The owner's day: "today" rolls over at local midnight in winter and summer alike.
  const [row] = await db.query<{ n: string | number }>(
    // A Short made days ahead of its slot, or a spare given an empty slot, counts on its slot's day (src/shortrun.ts).
    `SELECT count(*) AS n FROM episodes
      WHERE (CASE WHEN story_json ? 'premade' OR story_json ? 'spare' THEN slot_at ELSE created_at END)
              >= date_trunc('day', now() AT TIME ZONE $1) AT TIME ZONE $1
        AND (CASE WHEN story_json ? 'premade' OR story_json ? 'spare' THEN slot_at ELSE created_at END)
              < (date_trunc('day', now() AT TIME ZONE $1) + interval '1 day') AT TIME ZONE $1
        AND status NOT IN ('failed','rejected')
        AND (($2::text IS NULL AND lane NOT IN ('gameplay','twin')) OR lane = $2)`,
    [timeZone, lane ?? null],
  );
  return Number(row?.n ?? 0);
}

/**
 * Shorts mid-production (not waiting on approval, YouTube or a terminal state). Gameplay Shorts are extra and
 * never hold the news back; long videos are made in their own lane and never take a Short's place.
 */
export async function countProducing(db: Db): Promise<number> {
  const [row] = await db.query<{ n: string | number }>(
    // A Short parked for hours (waiting for YouTube downloads to come back, SHORT_FOOTAGE_WAIT) is not being worked on:
    // counted, two of them held every new Short back for a day (24-25 Nov 2026, nothing published in 24 hours).
    `SELECT count(*) AS n FROM episodes WHERE status IN ('selected','scripted','voiced','rendered') AND lane NOT IN ('gameplay','twin','longform')
       AND (next_attempt_at IS NULL OR next_attempt_at < now() + interval '1 hour')`,
  );
  return Number(row?.n ?? 0);
}

/** The Shorts countProducing counts (same rule), for the log when selection waits on them. */
export async function producingHolders(
  db: Db,
): Promise<Array<{ id: string; status: string; lane: string; next_attempt_at: Date | string | null }>> {
  return db.query(
    `SELECT id, status, lane, next_attempt_at FROM episodes WHERE status IN ('selected','scripted','voiced','rendered') AND lane NOT IN ('gameplay','twin','longform')
       AND (next_attempt_at IS NULL OR next_attempt_at < now() + interval '1 hour') ORDER BY created_at`,
  );
}

/** Slot instants already claimed by live episodes. */
export async function takenSlots(db: Db): Promise<Date[]> {
  const rows = await db.query<{ slot_at: string }>(
    `SELECT slot_at FROM episodes WHERE slot_at IS NOT NULL AND status NOT IN ('failed','rejected')`,
  );
  return rows.map((r) => new Date(r.slot_at));
}

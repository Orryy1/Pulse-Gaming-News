// Every runtime knob lives here and is read from the environment once.
// Nothing secret is ever logged; see redactedConfig().

import fs from "node:fs";
import { factVaultMode, type FactVaultMode } from "./factvault/mode.ts";
import os from "node:os";
import path from "node:path";
import { parseCameraSetting, type CameraTechnique } from "./render/camera.ts";
import { newsSlotsFor, parseHomeShelf, rumourShareFrom } from "./series.ts";
import { parseGameDayCap, type GameCap } from "./gamecap.ts";
import { macVisionMode } from "./assets/macvision.ts";
import type { SoundCraft } from "./render/soundfx.ts";
import { renderSpeedFrom, type RenderSpeed } from "./render/renderspeed.ts";
import { blenderSettings, type BlenderSettings } from "./render/blender.ts";
import type { ShortUpgradeSwitches } from "./render/shortupgrades.ts";
import {
  defaultBackupDir,
  defaultCodexPython,
  defaultCodexRunnerDir,
  relocatedFile,
  usablePath,
} from "./platform.ts";
import {
  parseBand,
  parseShortLengths,
  shortLengthsSummary,
  type LengthBand,
  type ShortLengths,
} from "./shortlengths.ts";
import { streamAsksSettings, streamAsksSummary, type StreamAsksSettings } from "./streamasks/settings.ts";
import { semanticSettings, semanticSummary, type SemanticSettings } from "./semantic/settings.ts";
import { searchShortsSettings, searchShortsSummary, type SearchShortsSettings } from "./searchq/settings.ts";
import { subsLearnSettings, subsLearnSummary, type SubsLearnSettings } from "./subslearn/settings.ts";
import { packagingSettings, packagingSummary, type PackagingSettings } from "./packaging/settings.ts";
import { liveClipsSettings, liveClipsSummary, type LiveClipsSettings } from "./liveclips/settings.ts";
import { learnSettings, learnSummary, type LearnSettings } from "./learn/settings.ts";
import { hudSettings, hudSummary, type HudSettings } from "./hudreader/settings.ts";
import { leverSettings, leverSummary, type LeverSettings } from "./levers/settings.ts";
import { gtaFileSummary } from "./gtafile.ts";
import { gtaDailySummary } from "./gtadaily.ts";
import { streamWeeklySettings, streamWeeklySummary, type StreamWeeklySettings } from "./streamweekly/settings.ts";
import { parseHomeFranchises } from "./editorial/why.ts";
import { parseFocusMode, parseFocusShare } from "./qa/framefocus.ts";

// Local installs keep settings in factory/.env (never committed).
const ENV_FILE = path.resolve(process.env.PULSE_ENV_FILE ?? ".env");
if (fs.existsSync(ENV_FILE)) process.loadEnvFile(ENV_FILE);

/** GRAPHICS_AUDIT: off, measure and log only, or measure, fix and fail on a wrong graphic (src/qa/gfxaudit.ts). */
export type GraphicsAuditMode = "off" | "report" | "fix";

export function graphicsAuditMode(raw: string | undefined): GraphicsAuditMode {
  const v = String(raw ?? "")
    .trim()
    .toLowerCase();
  if (v === "fix" || v === "true" || v === "on" || v === "1") return "fix";
  if (v === "report" || v === "log") return "report";
  return "off";
}

function str(name: string, fallback = ""): string {
  const v = process.env[name];
  return v === undefined || v === "" ? fallback : v;
}

function int(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return fallback;
  const n = Number.parseInt(raw, 10);
  if (!Number.isFinite(n))
    throw new Error(`${name} must be an integer, got "${raw}"`);
  return n;
}

/** A dollar amount (decimals allowed); unset, empty, negative or not a number: 0, off. */
function dollars(name: string): number {
  const n = Number(process.env[name] ?? "");
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/** "HH:MM" times from a comma list, sorted, invalid ones dropped. */
export function slotList(raw: string): string[] {
  return raw
    .split(",")
    .map((t) => t.trim())
    .filter((t) => /^\d\d:\d\d$/.test(t))
    .sort();
}

/** The Why slots: WHY_SLOTS when set, else a single WHY_SLOT, else the two-a-day default. */
export function whySlotsFrom(list: string, single: string): string[] {
  const many = slotList(list);
  if (many.length) return [...new Set(many)];
  const one = slotList(single);
  return one.length ? one : ["12:00", "18:30"];
}

/** An off|check|fix setting: anything unknown is "off". */
function modeOf(v: string): "off" | "check" | "fix" {
  const m = v.trim().toLowerCase();
  return m === "check" || m === "fix" ? m : "off";
}

/**
 * The channels the download account subscribes to for the trend feed (TREND_FEED), by handle: big gaming news,
 * platform and documentary channels, picked 19 Nov 2026. src/tools/trendchannels.ts prints them as links to follow.
 */
export const DEFAULT_TREND_CHANNELS = [
  "IGN",
  "GameSpot",
  "PlayStation",
  "Xbox",
  "NintendoAmerica",
  "RockstarGames",
  "TheGameAwards",
  "Ubisoft",
  "DigitalFoundry",
  "gameranxTV",
  "SkillUp",
  "NoclipDocs",
  "DidYouKnowGaming",
  "AngryJoeShow",
  "YongYea",
  "Eurogamer",
  "PCGamer",
  "Polygon",
  "KindaFunnyGames",
  "GameInformer",
];

/** TREND_CHANNELS as handles (pure): unset is the default list, empty is none; "@" and spaces are dropped. */
export function trendChannelList(raw: string | undefined): string[] {
  if (raw === undefined) return [...DEFAULT_TREND_CHANNELS];
  return [...new Set(raw.split(",").map((h) => h.trim().replace(/^@/, "")).filter(Boolean))];
}

function bool(name: string, fallback: boolean): boolean {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return fallback;
  return ["1", "true", "yes", "on"].includes(raw.toLowerCase());
}

/** LONG_FOOTAGE_PRECHECK: "log" (or unset) logs, a true value drops, a false value is off (pure). */
export function precheckMode(raw: string | undefined): "drop" | "log" | "off" {
  const v = (raw ?? "").trim().toLowerCase();
  if (v === "" || v === "log") return "log";
  if (["1", "true", "yes", "on", "drop"].includes(v)) return "drop";
  if (["0", "false", "no", "off"].includes(v)) return "off";
  return "log";
}

/** The writers the friend pass runs for (src/editorial/friendpass.ts). */
export type FriendPassFormat = "shorts" | "documentary";
export const FRIEND_PASS_FORMATS: FriendPassFormat[] = ["shorts", "documentary"];

/**
 * FRIEND_PASS as a list (pure): unset means the default, Shorts and documentary chapters; "off", "none", "0" or
 * "false" means none; "on", "all", "1" or "true" means both; otherwise the named formats ("shorts,documentary").
 */
export function friendPassFrom(raw: string | undefined): FriendPassFormat[] {
  const v = (raw ?? "").trim().toLowerCase();
  if (!v) return [...FRIEND_PASS_FORMATS];
  if (["off", "none", "0", "false", "no"].includes(v)) return [];
  if (["on", "all", "1", "true", "yes"].includes(v)) return [...FRIEND_PASS_FORMATS];
  const named = v
    .split(/[\s,]+/)
    .map((x) => (x === "short" ? "shorts" : ["doc", "docs", "documentaries"].includes(x) ? "documentary" : x));
  return FRIEND_PASS_FORMATS.filter((f) => named.includes(f));
}

/** ROUTINE_FILES_TO: "mac" or "pc" as set; otherwise the factory on a Mac serves the PC's browser, elsewhere the Mac's. */
export function routineFilesTo(raw: string, platform: string): "mac" | "pc" {
  const v = raw.trim().toLowerCase();
  if (v === "mac" || v === "pc") return v;
  return platform === "darwin" ? "pc" : "mac";
}

/** VOICE_TAGS on its own: the writers' prompts are built when their modules load, before any Config exists. */
export function voiceTagsSetting(): boolean {
  return bool("VOICE_TAGS", true);
}

export type ApprovalMode = "manual" | "timeout" | "auto";
export type PrivacyStatus = "public" | "unlisted" | "private";
// local: the Codex Liam clone only. elevenlabs: ElevenLabs only. auto: local first,
// ElevenLabs if the local server is down and the plan has credits for the script.
// elevenlabs-first: spend the credits already paid for on the real ElevenLabs voice
// while the month's balance covers the script, never beyond it, then the local clone.
export type VoiceProvider =
  "local" | "elevenlabs" | "auto" | "elevenlabs-first";
export const VOICE_PROVIDERS: VoiceProvider[] = [
  "local",
  "elevenlabs",
  "auto",
  "elevenlabs-first",
];
// Chromium GL backend for Remotion. "angle" uses the GPU (5x faster on the
// production PC, pixel-identical output); "swangle" is the software fallback.
export type RemotionGl =
  "swangle" | "angle" | "egl" | "swiftshader" | "vulkan" | "angle-egl";
const REMOTION_GLS: RemotionGl[] = [
  "swangle",
  "angle",
  "egl",
  "swiftshader",
  "vulkan",
  "angle-egl",
];

export interface Config {
  port: number;
  publicUrl: string;
  siteUrl: string; // the website's own domain once it is live (SITE_URL); empty: the public URL
  dataDir: string;
  databaseUrl: string;
  appSecret: string;
  adminToken: string;

  anthropicModel: string;
  claudeModelMid: string; // picking footage, posts, story selection
  claudeModelLow: string; // simple filtering
  /** Codex (the owner's ChatGPT plan) answers the listed steps instead of Claude (src/editorial/codex.ts). */
  codexLlm: boolean;
  /** The steps routed: "doc.chapter", a family "doc", or "*". Empty: nothing, even with CODEX_LLM on. */
  codexCalls: string[];
  /** Listed steps that carry images (vision checks) go to Codex too; off until each check has its side-by-side. */
  codexVision: boolean;
  /** CODEX_GRAMMAR_FALLBACK (default on): a call whose answer format is too big for Claude goes to Codex instead of failing. */
  codexGrammarFallback: boolean;
  /** FACT_REPAIR (default on): a ranking whose fact-check still fails on one or two lines after the rewrite gets
   * those lines mended (a rounded figure hedged, an unsupported side line cut) and checked again, instead of failing. */
  factRepair: boolean;
  /** LETTER_WATCH_NAMES (default on, src/qa/narration.ts nameShaped): names like "McCoy" are not flagged as spelled letters. */
  letterWatchNames: boolean;
  /**
   * LONG_FACT_DISCIPLINE (default off, src/editorial/longfacts.ts): a long ranking is checked without a model before its
   * fact-check (absolutes and series-wide firsts named for the rewrite; cards whose figures, games or dates are not in
   * the fact pack dropped; an unproven "Every X" title counted; a sourceless methodology line cut), its writers get the
   * same rules, and a blocker that survives the rewrite is mended on the card as well as the line, or as a last resort
   * its sentence is cut (within the 15% cap) instead of the whole episode failing.
   */
  longFactDiscipline: boolean;
  /**
   * DOC_FACT_DISCIPLINE (default on, src/docfacts.ts): a documentary, weekly explainer or weekly recap chapter never
   * keeps a line its fact-check says the source does not support. After the rewrites each disputed line is mended
   * (src/factrepair.ts line rules) or its sentence cut, within DOC_FACT_CUT_PERCENT of the chapter's words, and the
   * chapter is checked once more; only a clean re-check keeps it. Otherwise the chapter is dropped where
   * DOC_DROP_REFUSED_CHAPTER allows, or the episode fails. Off only brings back the old warning, which broke the
   * verified-sources rule (25 Nov 2026: Cyberpunk 2077 documentary, 18 disputed lines kept).
   */
  docFactDiscipline: boolean;
  /** DOC_FACT_CUT_PERCENT (default 20, 0-40): the most of one chapter's spoken words DOC_FACT_DISCIPLINE may cut. */
  docFactCutPercent: number;
  /**
   * VISION_PAID_FALLBACK: while the PC vision relay is down, picture checks may go to the paid Claude API. Off by
   * default (owner's rule after the 7-11 Nov 2026 outage): they go to Codex where CODEX_VISION allows, or are skipped.
   */
  visionPaidFallback: boolean;
  /** A Codex run is killed after this many minutes and Claude answers instead. */
  codexTimeoutMinutes: number;
  /**
   * CODEX_SHORT_TIMEOUT_MINUTES (default 12; 0 = no cap): inside a slot-bound Short's step (every lane but longform and
   * evergreen) each Codex run is killed after at most this, whatever CODEX_TIMEOUT_MINUTES says, so a hung run cannot eat
   * a slot (25 Nov 2026: search.write ran 20 min twice). 13-25 Nov the slowest good Short-path runs were 10 min
   * (search.write 607 s, editorial 596 s); evergreen.write runs up to 18 min, so evergreen keeps the full time.
   */
  codexShortTimeoutMinutes: number;
  /** The Python that can import the orchestrator's codex_runner, and where that file lives. */
  codexPython: string;
  codexRunnerDir: string;
  /**
   * CLAUDE_VIA_MAX (default off): Claude calls go through Claude Code (`claude -p`) on the owner's Max plan first,
   * then Codex, then the API key (src/editorial/maxplan.ts). Same model per tier; pictures and WRITER_SPLIT's Codex
   * calls are routed as before.
   */
  claudeViaMax: boolean;
  /**
   * MAX_FOR_CODEX_SITES (default off): the CODEX_CALLS steps go to Max first too. Off: they stay on Codex (its weekly
   * allowance is lost if unused) and Max is kept for the unlisted writing.
   */
  maxForCodexSites: boolean;
  /** MAX_WEEK_CAP_PERCENT (default 60): Max stops when Claude's week reaches this, so the owner's own chats keep the rest. */
  maxWeekCapPercent: number;
  /**
   * API_CYCLE_USD (dollars, 0 = off): the API key's credit per cycle (CLAUDE_CREDIT_RENEW_DAY to the next), spread over
   * the cycle by a pacer: today's allowance is what is left divided by the days left (src/editorial/spendcap.ts).
   * Writers, fact checks and picture scorers use it first, then Max, then wait; simple steps go to the free fallback
   * first. Spend that cannot be read counts as spent.
   */
  apiCycleUsd: number;
  /** API_RESERVE_USD (dollars, default 0): kept back from API_CYCLE_USD for other users of the key. */
  apiReserveUsd: number;
  /** API_SPEND_DIR (empty: the live data folder, a sandbox's resolved back to it): where the pacer reads the key's spend. */
  apiSpendDir: string;
  /** MAX_TIMEOUT_MINUTES (default 15): one `claude -p` run is killed after this (a Short's Codex cap bounds it too). */
  maxTimeoutMinutes: number;
  /** MAX_CONCURRENCY (default 2): `claude -p` runs at once. */
  maxConcurrency: number;
  /** CLAUDE_BIN: the Claude Code CLI (default /opt/homebrew/bin/claude on the Mac, "claude" elsewhere). */
  claudeBin: string;
  /**
   * MAX_USAGE_URL: where the PC orchestrator's weekly reading is read (default GAMELIB_REMOTE + "/claude-budget", the
   * PC's library server; empty: no reading, so only the CLI's own limit refusal pauses Max, for an hour).
   */
  maxUsageUrl: string;
  voiceProvider: VoiceProvider;
  localTtsUrl: string;
  localVoiceId: string;
  localSpeakingRate: number;
  localTtsStart: string;
  syntheticMedia: boolean;
  elevenLabsApiKey: string;
  elevenLabsVoiceId: string;
  elevenLabsModel: string;
  voicePool: Array<{ id: string; name: string }>; // ElevenLabs voices rotated across Shorts; empty = always elevenLabsVoiceId
  voiceRotation: number; // Shorts per voice before moving to the next

  discordWebhookUrl: string;

  discordTiktokWebhookUrl: string; // #tiktok-posts: the TikTok draft links on their own
  healthcheckPingUrl: string;

  legacyTokenDir: string;
  googleClientId: string;
  googleClientSecret: string;
  youtubeRefreshToken: string;
  youtubePrivacy: PrivacyStatus;
  youtubeVetoMinutes: number;

  dailyTarget: number; // Shorts per day across all lanes
  timezone: string; // the owner's day and slot clock
  newsSlots: string[]; // "HH:MM" local publish slots for the news lane
  slotLeadMinutes: number; // start producing this long before a slot
  slotGraceMinutes: number; // a slot missed by less than this is still filled
  maxProducing: number; // episodes allowed mid-production at once (waiting ones never block)
  /** WHY_SLOT_SEAT: a Why slot that is due may start one Short past maxProducing (src/whyseat.ts). */
  whySlotSeat: boolean;
  /** SAME_STORY_GUARD (src/samestory.ts): an approved Short whose story is already going out is dropped before upload. */
  sameStoryGuard: boolean;
  /** LONG_RESLOT: a long video finished over LONG_RESLOT_GRACE_HOURS after its slot publishes when its planned hour next comes round; slot_at is unchanged (src/longreslot.ts). */
  longReslot: boolean;
  longReslotGraceHours: number;
  minUploadGapMinutes: number;
  discoverMinutes: number;
  breakingEnabled: boolean;
  breakingPerDay: number;
  breakingScoreMin: number;
  breakingMaxAgeMinutes: number;
  breakingCooldownHours: number;
  breakingApprovalMinutes: number;
  breakingWindow: string; // local "HH:MM-HH:MM"
  sprintExtra: number; // extra breaking Shorts allowed on a showcase day
  sprintScoreMin: number; // the breaking score bar for a showcase story
  quotaUnitsPerDay: number;
  /** videos.insert calls a day (its own bucket; check the project's Cloud Console for the real limit). */
  uploadCallsPerDay: number;
  /** search.list calls a day (its own bucket). */
  searchCallsPerDay: number;
  evergreenEnabled: boolean;
  evergreenDays: string[]; // local weekdays, e.g. tue,thu,sat
  evergreenSlot: string; // local "HH:MM"
  focusTopic: string; // a franchise the editors favour for a while (e.g. a huge launch), empty = none
  focusUntil: string; // ISO date the focus ends
  focusNote: string; // one line on why, for the editors
  /** Search questions with weak answers on YouTube (search_gaps.md), shown to the topic pickers; empty = none. */
  searchGapsFile: string;
  calendarFile: string; // dated angles the editors see as "planned for today" (src/calendar.ts); empty = none
  /** The desk experiment: a second presenter asks the viewer's question before the take, on a share of news Shorts. */
  deskVoiceId: string; // ElevenLabs voice of the desk partner; empty = off
  deskVoiceName: string;
  deskShare: number; // 0-1: the share of eligible Shorts that get the desk question
  /** The narrator test: a share of news Shorts narrated by another ElevenLabs voice. */
  narratorTestVoiceId: string; // empty = off
  narratorTestVoiceName: string;
  narratorTestShare: number;
  /** The new-look test: a share of Shorts get the editor's dressing (cut accents, punch-ins, period looks). */
  shortSuiteShare: number;
  /** Pip the mascot: a share of Shorts carry the code-drawn amber mascot (src/render/components/Pip.tsx). */
  mascotShare: number;
  /** CAPTION_PHRASES (src/render/captionphrases.ts): the main Short layout's caption pages break at phrase breaks (not cutdowns or gameplay). */
  captionPhrases: boolean;
  /** The UK day the factory first judges its experiments (src/experiments.ts), as YYYY-MM-DD. */
  experimentVerdictDate: string;
  /** The weekly retention tests on news Shorts (src/growth.ts): one thing at a time, judged by the factory. */
  growthTests: boolean;
  /** News-lane Shorts a day (scheduled and breaking) before the remaining slots are held back; 0 = no cap (src/cadence.ts). */
  shortsPerDayMax: number;
  /** The share of a Short's narration that should have its own picture, clip or card (0-1); under it, a note (src/qa/mediarich.ts). */
  shortMediaRichTarget: number;
  narratorName: string; // the usual narrator's name, for the Discord card and the lessons
  focusMatch: string; // regex (case-insensitive) a story about the focus matches, e.g. "grand theft auto|\\bgta\\b"
  focusPlaylist: string; // a playlist every focus video joins while the focus runs, empty = none
  waveFrom: string; // ISO date a launch wave starts: extra Shorts on the focus, like a showcase sprint
  waveTo: string; // ISO date it ends (inclusive)
  whyEnabled: boolean; // the daily "Why" Short
  whyDays: string[];
  whySlot: string; // local "HH:MM": the first of whySlots, kept for older callers
  /** The day's "Why" slots, local "HH:MM" (WHY_SLOTS, else WHY_SLOT); src/storymix.ts. */
  whySlots: string[];
  /** Days a Why Short's game, topic and opening shape stay off limits for the next one (src/editorial/why.ts). */
  whyFreshDays: number;
  /** A Why pick is made only when its sources state the reason, quoted word for word (WHY_ANSWER_CHECK, on; src/editorial/why.ts). */
  whyAnswerCheck: boolean;
  /** A Why slot the Why steps leave empty takes one Short from the usual news or evergreen selection (WHY_PASS_FALLBACK, on; src/pipeline.ts whyPassFill). */
  whyPassFallback: boolean;
  /**
   * FACT_REPAIR for Shorts (SHORT_FACT_REPAIR, on): a news, Why, callback, GTA File or run-topic Short whose rewrite still
   * has a disputed side clause is mended and kept only on a clean re-check. Off, those are dropped as before; rankings'
   * repair (FACT_REPAIR) is untouched either way.
   */
  shortFactRepair: boolean;
  /** The Why as a numbered serial (src/editorial/why.ts, format redesign plan item 3): numbered, longer, home shelf (WHY_SERIAL_ENABLED). */
  whySerialEnabled: boolean;
  /** The serial Why's seconds (WHY_TARGET_SECONDS, "45-60"); applies only with WHY_SERIAL_ENABLED; undefined = unusable. */
  whyTargetSeconds: LengthBand | undefined;
  /** The Why length test (src/shortlengths.ts lengthArm, 19 Nov audit): on even UTC days The Why and The GTA File run
   * 30-35 s instead of WHY_TARGET_SECONDS, the arm recorded on each script for the weekly loop: WHY_LENGTH_AB, default off. */
  whyLengthAb: boolean;
  /** Share of Why slots, 0-1, that pick only from the home shelf (WHY_HOME_SHARE; serial only); 0 = off. */
  whyHomeShare: number;
  /** The home shelf's franchises (WHY_HOME_FRANCHISES, "|" between them; names from HOME_SHELF). */
  whyHomeFranchises: string[];
  /** CALLBACK_SHORTS (src/callbacks.ts): the callback chain Short, one GTA VI detail traced back through older games; default off. */
  callbackShorts: boolean;
  /** CALLBACK_SLOT: the Why slot (local "HH:MM", one of WHY_SLOTS) a callback takes on its days; no slot is added. */
  callbackSlot: string;
  /** CALLBACK_DAYS: the days it runs ("mon,...,sun"); about one a day by default. */
  callbackDays: string[];
  /** CALLBACK_FILE: the chain library; empty = callbacks.json beside package.json. */
  callbackFile: string;
  /** The GTA File (src/gtafile.ts, plan item 4): the numbered daily GTA VI serial after launch (SERIES_GTA_FILE_ENABLED). */
  seriesGtaFileEnabled: boolean;
  /** Its slot, local "HH:MM": one of WHY_SLOTS, so no slot is added (SERIES_GTA_FILE_SLOT). */
  seriesGtaFileSlot: string;
  /** Its planned parts, a src/shortrun.ts file of "file" entries (SERIES_GTA_FILE_RUN_FILE). */
  seriesGtaFileRunFile: string;
  /** "GTA 6 Day N" (src/gtadaily.ts): the numbered daily launch series from the owner's streams (GTA_DAILY, off by default). */
  gtaDaily: boolean;
  /** Day 1, local YYYY-MM-DD (GTA_DAILY_START, the launch: 2026-11-19). */
  gtaDailyStart: string;
  /** Its slot, local "HH:MM": one of GAMEPLAY_SLOTS, so no slot is added (GTA_DAILY_SLOT, 21:00). */
  gtaDailySlot: string;
  /** How many days the run is numbered for (GTA_DAILY_DAYS, 28). */
  gtaDailyDays: number;
  /**
   * "Can I beat GTA 6 without...?" (src/challenge.ts): numbered challenge series from the owner's streams, started by a
   * "[CHALLENGE: rule]" tag in his Twitch title (CHALLENGE_SERIES, off by default). quietDays (CHALLENGE_END_DAYS, 7):
   * days without the tag that end a challenge. ideasFile (CHALLENGE_IDEAS_FILE): the ranked ideas report.
   */
  challenge: { enabled: boolean; quietDays: number; ideasFile: string };
  /**
   * PREMIERE_DOCS (src/premiere.ts, off by default): a run documentary marked "premiere" uploads private with all its
   * metadata and is flagged for the Studio premiere step (the YouTube Data API cannot schedule a Premiere).
   */
  premiereDocs: boolean;
  /**
   * STORY_RECAP (src/storyrecap.ts, off by default): the full-spoiler story recap from the owner's own play, a dated run
   * entry that waits for the spoiler window to end and enough of the story to be streamed. minHours
   * (STORY_RECAP_MIN_HOURS, 15), minLines (STORY_RECAP_MIN_LINES, 400) and needEnd (STORY_RECAP_NEED_END, true: the
   * end credits must have been seen on stream).
   */
  storyRecap: { enabled: boolean; minHours: number; minLines: number; needEnd: boolean };
  /** A target length per Short format (src/shortlengths.ts), from SHORT_LENGTHS, e.g. "news=22-35,why=22-35,gta_file=45-55"; empty = the old 25-40 s for every Short. */
  shortLengths: ShortLengths;
  /** Instagram skips a Short longer than this many seconds (INSTAGRAM_MAX_SECONDS); 0 = no limit. */
  instagramMaxSeconds: number;
  /** A breaking Short past BREAKING_PER_DAY is allowed once more only at or above this score; 0 = never (src/storymix.ts). */
  breakingBigScore: number;
  /** Big stories (src/bigstories.ts): off, report (say what it would do, change nothing) or make. */
  bigStoryMode: "off" | "report" | "make";
  /** Size at which a story is big: never held by the cap, the breaking allowance or the day's count. */
  bigStorySize: number;
  /** Size past which a story ignores the day's ceiling and the same-game rule, and the editor cannot pass on it. */
  bigStoryHuge: number;
  /** How long after its newest article a big story can still be made, angled on what has happened since. */
  bigStoryMaxAgeHours: number;
  /** Most big-story Shorts a day below BIG_STORY_HUGE, a ceiling on the cost. */
  bigStoryPerDay: number;
  /** Filler that gives way, one lane for each big story made today, in this order. */
  bigStoryBumps: string[];
  /** Hours after a dropped big story before one more go, which also needs an article the first go did not have. */
  bigStoryRetryHours: number;
  /** The day's count (SHORTS_PER_DAY) counts Shorts only: a long video does not use up a slot's turn. */
  dailyTargetShortsOnly: boolean;
  /** The launch calendar: reviews and launch days of known huge games (src/discovery/launches.ts); empty = none. */
  launchCalendarFile: string;
  /** Free chatter sources read for the story size (src/discovery/chatter.ts): bluesky, trends, youtube; empty = none. */
  chatterSources: string[];
  /** The Claude credit a month in dollars (src/claudecredit.ts); 0 turns the forecast off. */
  claudeMonthlyCredit: number;
  /** The day of the month the credit renews. */
  claudeCreditRenewDay: number;
  /** First warning when the credit would run out in under this many days. */
  claudeCreditWarnDays: number;
  /** The YouTube search demand check before evergreen, ranking and Why picks (src/discovery/searchdemand.ts). */
  demandCheck: boolean;
  /** Views on a topic's top recent YouTube hits (last week) below which it has no demand and is skipped. */
  demandMinViews: number;
  /** Search pages fetched per pick at most; the rest wait for the cache (24 h). */
  demandLookups: number;
  /** Days an older cached demand reading may stand in when no fresh one can be had (bot-check pause, failed search, lookups spent); 0 = never. */
  demandStaleDays: number;
  /** Days a topic's demand reading stays fresh (DEMAND_CACHE_DAYS, 7): a game's demand barely moves day to day. */
  demandCacheDays: number;
  /** New topics looked up on the YouTube Data API a Pacific day (DEMAND_API_PER_DAY, 8; search.list costs 100 units). */
  demandApiPerDay: number;
  /** A title or hook phrase in this many of the last 30 days' Shorts already is sent back for a rewrite; 0 = off (src/authenticity.ts). */
  repeatMax: number;
  spareUploads: boolean; // spend the quota left before YouTube's daily reset on extra scheduled Shorts
  spareSlots: string[]; // local "HH:MM" publish times for those Shorts, the first free one is used
  evergreenApprovalMode: ApprovalMode;
  evergreenApprovalMinutes: number;
  evergreenMaxSeconds: number; // narration cap for the lane
  longformEnabled: boolean; // weekly 16:9 ranking video
  cutdownsEnabled: boolean; // Shorts cut from each long ranking
  cutdownSlot: string; // local publish time for them, one a day
  cutdownsPerLong: number;
  /** The Mac mini's jobs (src/macworker.ts), each off by default and each falling back to the PC. */
  macWorkerHost: string; // the ssh alias
  macMinFreeGb: number; // free disk the Mac always keeps (the orchestrator's floor)
  macWaitMinutes: number; // how long a job waits for the Mac's heavy turn before the PC does it
  macRenderConcurrency: number;
  macAsr: boolean; // narration word timings
  macRenderShorts: boolean; // Shorts, their poster and thumbnail
  macFootageGather: boolean; // the footage-first gather, all but the vision looks
  macStills: boolean; // long videos' thumbnails
  macGameplay: boolean; // the highlight finder and TinoTV VOD download (retire the PC tasks first)
  /** MAC_VISION (Mac mini only, off until switched on): picture checks on the Mac's own vision model
   * (mac/vision_server.py); "fallback" while the PC relay is down, "always" for every check (src/assets/macvision.ts). */
  macVision: "off" | "fallback" | "always";
  /** APPLE_AESTHETICS (Mac mini only, off until switched on): Apple Vision's aesthetics score ranks candidate frames for
   * Short covers, thumbnails and first frames (src/assets/appleaesthetics.ts). */
  appleAesthetics: boolean;
  /** APPLE_SOUND_TAGS (Mac mini only, off until switched on): Apple Sound Analysis tags game audio (explosions,
   * gunfire, laughter, speech...) for the highlight finder and flags spoken lines (src/assets/applesound.ts). */
  appleSoundTags: boolean;
  /** The Mac addresses allowed the /routine pages over the LAN, on routineLanPort; empty: loopback only, as ever. */
  routineLanAllow: string[];
  routineLanPort: number;
  /**
   * Where a LAN routine's files (thumbnails, community pictures) must be for the browser that asked: "mac" copies
   * them over ssh (the factory on the PC, the Mac's Brave), "pc" lists them for the PC's puller (the factory on the
   * Mac, the PC's Brave; windows/pull-routine-files.mjs). ROUTINE_FILES_TO; empty picks by this machine.
   */
  routineFilesTo: "mac" | "pc";
  /** The PC folder the puller fills, as the PC's browser sees it (ROUTINE_PC_DIR). */
  routinePcDir: string;
  /** The owner's own recordings, cut into an inbox by the Windows tasks in C:\Claude	inotv-vods. */
  elevenLabsLowCredits: number; // warn the owner under this many usable credits (ELEVENLABS_LOW_CREDITS, 0 off)
  elevenLabsLowDays: number; // and under this many days of the current pace (ELEVENLABS_LOW_DAYS, 0 off)
  /** FORECAST_ENABLED: the dependency forecaster (src/forecast.ts): days-ahead warnings for quotas, logins, disks, backups. Off by default. */
  forecastEnabled: boolean;
  /** FORECAST_HORIZON_DAYS: warn when something runs out within this many days (default 3). */
  forecastHorizonDays: number;
  /** FORECAST_YOUTUBE_TOKEN_DAYS: the YouTube refresh token's lifetime (7 while the Google app is in Testing; 0 none known). */
  forecastYoutubeTokenDays: number;
  /** FORECAST_DISK_FLOOR_GB: the free space the disk forecast measures against (default 20). */
  forecastDiskFloorGb: number;
  /** FORECAST_PC_DISK_URL: where the PC says its free space as JSON {"freeGb": n} (empty: the PC disk is not forecast here). */
  forecastPcDiskUrl: string;
  /** CODEX_WEEKLY_CALLS: Codex's weekly allowance in answers (0: unknown, so only failures are watched). */
  codexWeeklyCalls: number;
  /**
   * CODEX_PAUSE_UNTIL (ISO time, empty: off): the factory makes no Codex call before then, so the owner's own Codex work
   * keeps the weekly allowance. Steps go where they go when Codex is out of allowance: Max, then the API key, and the
   * release gate's checks to Max, then the free fallback (Gemini or local Ollama). Passes by itself.
   */
  codexPauseUntil: string;
  /** CODEX_WEEK_RESET_DAY: the weekday Codex's allowance resets, 0 Sunday to 6 Saturday (default 1, Monday). */
  codexWeekResetDay: number;
  gameplayEnabled: boolean;
  gameplayRoot: string; // holds inbox/ (written by the finder) and published/ (read by Leonida Intel)
  gameplayExperiments: string; // the numbered test list the reviewer matches clips against
  gameplaySlots: string[]; // local publish times, at most one gameplay Short each
  gameplayReviewsPerDay: number; // clips heard and looked at a day (each costs a vision call)
  gameplayMinScore: number; // the reviewer's 1-10 score a clip needs to reach the owner
  gameplayMinScoreOwn: number; // the same bar for a clip the owner saved on Xbox on purpose (GAMEPLAY_MIN_SCORE_OWN, defaults to the above)
  gameplayApprovalHours: number; // an unanswered gameplay Short expires after this; under the links' 72 hours
  keepFreeWindows: string; // whole stretches the PC is kept free: "lane|from|until;...", ISO times (pcschedule.ts)
  gameplayRemindHours: number; // one reminder with fresh links this long after the notice; 0 = none
  gameplayDirect: boolean; // GAMEPLAY_DIRECT: the rebuilt Short (src/gameplaydirect.ts): full screen, starts on the action, voice, payoff, loop; one more vision call a kept clip
  gameplayOneTap: boolean; // GAMEPLAY_ONE_TAP: the card's Approve and Reject act on the tap, with no confirmation page (src/server.ts)
  gameplayRehearsalUntil: string; // local YYYY-MM-DD: clips reviewed up to this date reach Discord and never publish; empty = off
  shortRunFile: string; // the launch run (src/shortrun.ts): topics planned by date and slot; empty = none
  /** EVERYGAME_ENABLED: "The Story of Every [series] Game" (src/everygame.ts), a Short and a long video per planned series. Off by default. */
  everyGameEnabled: boolean;
  /** EVERYGAME_FILE: the plan of series, dates and slots; empty = everygame.json beside package.json. Each entry has its own "on". */
  everyGameFile: string;
  /** RUN_PREMAKE_HOURS: a planned Why is made this long before its slot and held (src/shortrun.ts); 0 = only entries with their own make time. */
  runPremakeHours: number;
  /** RUN_PREMAKE_UPLOAD_HOURS: a pre-made Short is uploaded (scheduled on YouTube) this long before its slot, no earlier. */
  runPremakeUploadHours: number;
  /** PREMAKE_REFRESH (default on): a pre-made Short whose game came out (or whose story's date passed) after its media
   * was gathered, or with under half its screen time on moving footage, gathers its media again and is made again before
   * it is uploaded when there is time before the slot; otherwise, or if the remake fails or is worse, it goes as made
   * (src/premakerefresh.ts). */
  premakeRefresh: boolean;
  /** RUN_SPARE_SLOTS: local "HH:MM" slots a ready spare from the run fills when nothing else has taken them. */
  runSpareSlots: string[];
  /** RUN_SPARE_MINUTES: a slot still empty this close to its time is given to a ready spare. */
  runSpareMinutes: number;
  /** UPLOAD_RETRY_MINUTES: a failed upload (YouTube or a cross-post) is tried again this long after, up to three tries. */
  uploadRetryMinutes: number;
  /** REVIEWER_WAIT_HOURS: a Short with no writer waits this long with its tries unspent; 0 = off. */
  reviewerWaitHours: number;
  /** SHORT_NARRATOR_WAIT_HOURS: a written Short with no narrator waits this long with its tries unspent; 0 = off. */
  shortNarratorWaitHours: number;
  /** UPLOAD_MOVES: after three failed tries an upload moves to that platform's next free slot this many times, then gives up. */
  uploadMoves: number;
  /** BREAKING_BUMP_SCORE: an overnight breaking Short this big moves the morning's first planned Short to the next open slot; 0 = off. */
  breakingBumpScore: number;
  /** VISION_HOLD: with the PC picture checker down, a Short with unchecked third-party pictures waits for it. */
  visionHold: boolean;
  /** LEONIDA_LINK: GTA VI videos name the Leonida Intel page for the day in their description (src/launchprep.ts). */
  leonidaLink: boolean;
  /** RUN_DOC_PRIVATE_HOURS: a planned documentary should be uploaded (private, scheduled) this long before its slot; the owner hears if not. */
  runDocPrivateHours: number;
  longStockNotOnPeople: boolean; // no stock shot on a chapter card or a line naming a real person; on by default
  codeScenes: boolean; // src/render/codescene.ts: drawn scenes from a line's sourced data, over a plate or a repeated still, never over footage
  /** MAP_PINS (default off): a sentence naming a place in its game shows the game's own map in 3D with a pin on it (src/assets/gamemaps.ts). */
  mapPins: boolean;
  /** GAME_LOOK (default off): the graphics take on the game's own palette, corners, HUD framing and a matched free face (src/render/gamelook.ts). */
  gameLook: boolean;
  shortPlateMax: number; // 0-1, the share of a Short that may sit on the bare plate before more media is fetched and, failing that, it is stopped
  shortPlateMaxBig: number; // the same line for one of the day's big stories, which have no better story to give the slot to (SHORT_PLATE_MAX_BIG)
  shortPlateFirstSeconds: number; // no bare plate in this many opening seconds of a Short; 0 = off (SHORT_PLATE_FIRST_SECONDS)
  shortFootageFirst: boolean; // footage before stills on Shorts: src/render/plan.ts footageFirst, the fill in src/assets/clipscore.ts (SHORT_FOOTAGE_FIRST)
  shortFootageShare: number; // percent of a Short's narration the gather tries to cover with moving footage, within the publisher's cap (SHORT_FOOTAGE_SHARE)
  shortClipTextCheck: boolean; // read each Short clip with the local OCR and cut away big burned-in trailer text (SHORT_CLIP_TEXT_CHECK)
  shortStakeFirst: boolean; // the hook carries a stake for the viewer (SHORT_STAKE_FIRST, src/editorial/shortrules.ts)
  shortRefuseThin: boolean; // a script that admits it has nothing goes back, then the story is dropped, big stories excepted (SHORT_REFUSE_THIN)
  sourceMinChars: number; // a news Short whose richest source says fewer characters than this is dropped before writing; 0 = off (SOURCE_MIN_CHARS)
  shortEndPayoff: boolean; // the last line is a payoff or runs back into the hook, not a question or "next Why tomorrow" (SHORT_END_PAYOFF)
  shortTightScript: boolean; // fewer full stops and plainer words for a quicker read (SHORT_TIGHT_SCRIPT, off)
  shortCraftRules: boolean; // the writers' room test's five craft rules (SHORT_CRAFT_RULES, on)
  shortArgumentShare: number; // 0-1, the share of news and Why Shorts written as one argument with no labelled take (SHORT_ARGUMENT_SHARE)
  shortMinWpm: number; // speed a Short's voice up to this many words a minute, 25% at most; 0 = as recorded. The owner's ear decides (SHORT_MIN_WPM, off)
  shortCappedStills: number; // the ceiling on trailer frames as stills for a tight-cap publisher (Rockstar), used only to fill what published art leaves blank; 0 = none (SHORT_CAPPED_STILLS)
  shortMediaBeforeVoice: boolean; // gather a Short's media before the voice, and refuse one that cannot be pictured before credit is spent (SHORT_MEDIA_BEFORE_VOICE)
  shortGatherMaxMinutes: number; // a Short's whole gather stops starting entries after this; past half of it a ranking's entries take no extra clips (SHORT_GATHER_MAX_MINUTES)
  shortEraMatch: boolean; // a Short about an older release shows that release, never its later remake (SHORT_ERA_MATCH, src/editorial/shortrules.ts)
  shortBright: boolean; // lighter top and bottom fades and vignette, brightest art and footage first (SHORT_BRIGHT)
  shortLabelsClean: boolean; // no NEWS or CONFIRMED on our own work, no stat chip the line does not mention, no card repeating the caption (SHORT_LABELS_CLEAN)
  planSlateMax: number; // 0-1, the share of a long video that may sit on the empty slate before its render is stopped
  releaseGateMaxSlate: number; // 0-1, the same on the finished picture at the release gate
  releaseGateMinFootage: number; // 0-1, a documentary's share of game footage when the game has plenty of it
  releaseGateMinFootageRanking: number; // 0-1, the same for a ranking
  primarySources: boolean; // Wikipedia research keeps each sentence's references and reads the most-cited originals, so scripts credit and the fact check reads the original (PRIMARY_SOURCES, src/discovery/wikirefs.ts, on)
  primarySourcesMax: number; // at most this many originals read for one brief (PRIMARY_SOURCES_MAX, default 4)
  attributionGuard: boolean; // "Wikipedia" on air and an attribution frame repeated within a minute or over 3 times go back to the writer once, then the friend pass varies them (ATTRIBUTION_GUARD, src/editorial/attribution.ts, on)
  factVault: FactVaultMode; // the Pulse Fact Vault (FACT_VAULT=off|read|write|enforce, src/factvault): verified game facts for the writers and the fact check; off by default
  factVaultFetchMax: number; // primary sources the vault reads per research step (FACT_VAULT_FETCH_MAX, default 6)
  factVaultNightly: number; // facts the nightly integrity job re-reads (FACT_VAULT_NIGHTLY, default 200)
  writerNotesGuard: boolean; // writer's notes (src/editorial/writernotes.ts) are sent back, and stop the video before the voice and at release; on by default
  docTestEvidence: boolean; // a run documentary may use approved gameplay tests as a source (src/editorial/testevidence.ts)
  shortSkeletons: boolean; // news Shorts rotate structures (opening, order, length, ending), none shared by two of the newest 30 (SHORT_SKELETONS, src/editorial/skeletons.ts, off)
  shortArguesCheck: boolean; // before release a Short needs a point not in the picture and some of Pulse's own material, else it goes back to the writer once, then out with a note (SHORT_ARGUES_CHECK, src/qa/argues.ts, off)
  dropAngle: boolean; // an official drop keeps the usual slot and gets one reframing idea; no long trailer or screenshot breakdowns (DROP_ANGLE, src/editorial/dropangle.ts, off)
  dropAngleHours: number; // an official drop goes out by this many hours after it landed, slot or not (DROP_ANGLE_HOURS)
  commentReplies: boolean; // answer good comments in a video's first hours
  openOnMotion: boolean; // Shorts open on the hook clip, not the hero still
  /** SHORT_OPEN_FOOTAGE: every Short opens on the game's own moving footage, its first 7 s screened ad-safe (src/openingstep.ts). */
  shortOpenFootage: boolean;
  /** SHORT_OPEN_WORDS: a caption over an opening on footage, in place of the headline: 1 or 2 of the writer's hook words, else the headline's subject, up to 4 words (0: the headline, as before). */
  shortOpenWords: number;
  /**
   * SHORT_FULL_COVER: every Short also renders cover.jpg, its opening with the whole headline and no caption, and that is
   * the cover wherever a platform lets us choose one: the YouTube custom thumbnail on the frame arm, Instagram's cover_url,
   * and on TikTok a social copy whose first 0.4 s show the cover, picked by the cover offset (src/social/cover.ts). Off:
   * covers are the raw first frame, as before, which with SHORT_OPEN_WORDS is two words and a caption fragment.
   */
  shortFullCover: boolean;
  /** SHORT_AD_SAFE_GATE: a Short whose first 7 s or cover frame shows a graphic kill, gore or the like fails QA (src/openingstep.ts). */
  shortAdSafeGate: boolean;
  /**
   * QA_AD_SWAP (default on, a bug fix): a frame the final visual check fails for ad safety (suggestive, nudity, gore) swaps
   * its shot for the retry like a text fault does, and the moment is remembered in the footage screen cache so no later
   * gather picks it (src/qa/retry.ts, src/assets/screencache.ts). Off: those faults drop nothing, as before 14 Nov 2026.
   */
  qaAdSwap: boolean;
  /**
   * SHOT_MISFIT_PERSON (default on, a bug fix): a narrated shot the shot reviewer scored under 2 whose line is about a
   * person the Short has a licensed photo of (named, or "he"/"she" with the name said elsewhere) shows that photo on the
   * retry, instead of more game footage that cannot show a tweet or a sale (src/qa/retry.ts rebindMisfitsToPeople).
   * 2-3 Dec 2026: the Minecraft why Short failed twice on "he went on Twitter and asked a corporation to buy that stake".
   */
  shotMisfitPerson: boolean;
  qaFlattenDepth: boolean; // QA_FLATTEN_DEPTH: an edge fault on a layered still renders it flat on the retry (src/qa/retry.ts)
  /**
   * CREDIT_SCRUB (default on): before a Short's fact check, a credit to an outlet or document the writer was not given
   * ("GameSpot's 2021 coverage says", "Bethesda's update notes say") is taken off and the fact kept (src/editorial/credits.ts).
   */
  creditScrub: boolean;
  /**
   * DESC_SOURCES_SCRUB (default on): before a Short's fact check, the description's "Sources:" line keeps only names among
   * the story's own sources (a publisher named only in background notes dropped two Why Shorts, 4 and 9 Dec 2026).
   */
  descSourcesScrub: boolean;
  /**
   * The 11 Nov research upgrades (src/strandframe.ts, src/whydied.ts, src/reviewer.ts, src/stance.ts), each off by default:
   * STRAND_FRAMES: one title shape and one thumbnail layout per long strand, 0 to 4 thumbnail words;
   * SHORT_TITLE_GAME_FIRST: a Short's title names the game first, then the why or how (applied before upload);
   * LONG_CHAPTER_CADENCE: chapter marks every 1 to 2 minutes with plain labels in long descriptions;
   * FUNNEL_ALL_LONGS: the funnel test cuts its Shorts from every long strand, not only the weekly guide;
   * WHY_DIED_ENABLED: the "why it died" documentary strand, its films proposed from the news desk (WHY_DIED_FILE,
   *   at most one every WHY_DIED_EVERY_DAYS days);
   * REVIEWER_PACK: the standard AI line, a sources link on the website and the private records for every upload;
   * AI_IMAGE_GATE: no AI-made picture that could pass for official game material or a real photo;
   * RANKING_STANCE: ranking titles argue a stance (no "top N" or year), and COMPLETE_CUT_MIN films of one series
   *   make a "complete" compilation proposal.
   */
  strandFrames: boolean;
  shortTitleGameFirst: boolean;
  longChapterCadence: boolean;
  funnelAllLongs: boolean;
  whyDied: boolean;
  whyDiedFile: string;
  whyDiedEveryDays: number;
  reviewerPack: boolean;
  aiImageGate: boolean;
  rankingStance: boolean;
  completeCutMin: number;
  weeklyEnabled: boolean; // Release Radar, Free This Week and the Weekly Recap
  radarDays: string[];
  freeDays: string[];
  recapDays: string[];
  recapLong: boolean; // Friday's recap is a 6-10 minute long video instead of a Short
  longWeeklyAfterTarget: boolean; // the weekly long video is still picked once the day's Shorts allowance is used
  weeklyExplainedTest: boolean; // the weekly long video alternates the round-up with one story explained (src/weeklytest.ts)
  weeklyExplainedLeadMinutes: number; // while the test runs, the weekly long video's production starts this long before its slot
  achievementDays: string[];
  climbersDays: string[]; // the weekly Steam climbers Short
  dealsDays: string[]; // the Steam deals Short
  dealsSlot: string; // its own local slot, so it never takes a weekly format's
  weeklySlot: string;
  longformDays: string[];
  longformSlot: string;
  longformSkip: string[]; // ISO dates (London) with no factory-made long video, e.g. one uploaded by hand
  longformApprovalMode: ApprovalMode;
  longformApprovalMinutes: number;
  longformMaxSeconds: number;
  longformClipsPerEntry: number;
  docEnabled: boolean; // monthly franchise documentary (long-form lane)
  /** ElevenLabs: the plan's monthly credits (Pro: 500,000); unused credits above two months' worth are lost at the reset. */
  elevenLabsMonthlyCredits: number;
  elevenLabsReserve: number; // credits never spent, a cushion against overage
  /** ELEVENLABS_SHORTS_DAILY_CHARS (0 = off): characters kept for each day's Shorts until the reset; long jobs use the rest. */
  elevenLabsShortsDailyChars?: number;
  /** ELEVENLABS_BALANCE_STALE_HOURS: how old a balance kept on disk may be and still stand in when the check goes unanswered (0: never). */
  elevenLabsBalanceStaleHours: number;
  surplusDocDays: string[]; // extra documentary days while credits would otherwise be lost
  surplusDocChars: number; // what one documentary costs in credits, roughly
  bankWindow: string; // local "HH:MM-HH:MM" when a banked documentary may start (it holds the factory for hours)
  docDays: string[];
  docSlot: string;
  docWeeks: number[]; // weeks of the month it runs: 1 = the first such weekday
  docLeadMinutes: number; // how long before the slot production starts
  /** Long videos (rankings, documentaries) start this long before their slot: script and voice the day before,
   * so the owner can record what the shot list wants and the render finds a gap between Shorts (28 Oct 2026). */
  longLeadMinutes: number;
  /** Narration slower than this is sped up (by up to 25%, pitch kept): MIN_WORDS_PER_MINUTE, 0 turns it off. */
  minWordsPerMinute: number;
  /** Every Short's take played this much faster, pitch kept (SHORT_SPEED; 1 = as recorded, 1.25 at most). Chosen 5 Nov 2026: 1.15. */
  shortSpeed: number;
  /** Share of news and Why Shorts written in the personal, opinionated voice (VOICE_TEST_SHARE; owner's test, 6 Nov 2026). */
  voiceTestShare: number;
  /** Share of Pulse Check Shorts whose take ends on a varied closing form instead of a spoken "My verdict:" line
   * (ENDING_FORMS_SHARE, frontier check 25 Nov 2026, src/editorial/endingforms.ts); 0, the default, changes nothing. */
  endingFormsShare: number;
  /** Share of news slots whose candidates pass the story premise gate first (STORY_PREMISE_GATE_SHARE, frontier check
   * 25 Nov 2026, src/editorial/premisegate.ts): no "nothing known", price list, patch notes or outage story without a
   * conflict or surprise. 0, the default, changes nothing. */
  storyPremiseGateShare: number;
  /** Buffer's API key and its Pulse TikTok channel (BUFFER_API_KEY, BUFFER_TIKTOK_CHANNEL): TikTok posts go out with no tap. */
  bufferApiKey: string;
  bufferTiktokChannel: string;
  /** The speed-up for this take (set per call, from shortSpeed): 1 = none. */
  speedFactor?: number;
  /** Long ElevenLabs narration: each take's pitch and brightness is measured and a take that strays from the
   * others (5% in pitch, 10% in centroid) is re-voiced once, the closer kept, at most 3 a narration
   * (VOICE_TAKE_CHECK, default on; 31 Oct 2026). */
  voiceTakeCheck: boolean;
  /** ElevenLabs stability (VOICE_STABILITY, default 0.5, eleven_v3's "Natural"): the owner's pick, sample C,
   * 11 Nov 2026, over 1.0 ("Robust", sample B of 29 Oct). eleven_v3 takes only 0, 0.5 and 1. */
  voiceStability: number;
  /** Writers may add eleven_v3 delivery tags ([chuckles], [sighs]) that only the voice sees (VOICE_TAGS,
   * default on; src/voice/tags.ts). */
  voiceTags: boolean;
  /** The "creator mic" EQ, compression and room on every narration after the speed-up (VOICE_MIC_CHAIN,
   * default on; sample C). */
  voiceMicChain: boolean;
  docMaxSeconds: number;
  docClipsPerChapter: number;
  /** The documentary mix follows the writer's beats and plays an era bed under each chapter's opening
   * (DOC_SOUND_BEATS, default on): off, the beats are still written but the mix and the voice ignore them. */
  docSoundBeats: boolean;
  /** Documentaries end on a rendered twenty-second card ("Up next": the newest public documentary, the
   * mark, a subscribe nudge) and their description's second line carries that link: DOC_END_CARD, default on. */
  docEndCard: boolean;
  /** A long video's series-grid (motif) thumbnail that the thumbnail check fails gets one repair, the same
   * grid in its next layout with other pictures, before another design takes its place: THUMB_MOTIF_REPAIR,
   * default on (owner, 31 Oct 2026: keep the grid look). */
  thumbMotifRepair: boolean;
  /** The long-video thumbnail rule: one recognisable hero from the right game, 1-4 big words, no frames, visors or
   * small panels (src/qa/thumbrule.ts). The GTA cover grid stays as the approved special case; a thumbnail that
   * fails the check gives way to the next design and never holds a release: THUMB_HERO_RULE, default on
   * (owner, 3-4 Nov 2026). */
  thumbHeroRule: boolean;
  /** Documentaries open on the signature three seconds (sting, mark, one line of the hook): DOC_COLD_OPEN, default on. */
  docColdOpen: boolean;
  /** The documentary's title lands as a card on the cold open's last beat instead of over its first seconds
   * (src/render/structure.ts titleDropWindow): DOC_TITLE_DROP, default on. */
  docTitleDrop: boolean;
  /** Open loops: the outline lists 2-4 questions, the chapters raise and answer them (checked), and the render
   * recalls the earlier shot when one is answered (src/editorial/openloops.ts): DOC_OPEN_LOOPS, default on. */
  docOpenLoops: boolean;
  /** The outro ends on the cold open's first image, in words (checked) and in its last shot with the move
   * reversed (src/render/structure.ts bookendEcho): DOC_BOOKEND_ENDING, default on. */
  docBookendEnding: boolean;
  /** A slim chapter index (current chapter lit) and the chapter's year in the corner: DOC_CHAPTER_INDEX, default on. */
  docChapterIndex: boolean;
  /** Series playlists under the owner's rule (src/seriesplaylists.ts, plan item 8): a video joins its playlist only once
   * it is public, so a scheduled video joins when confirmPublished sees it go live, not while it is still private. Off,
   * videos join at upload as before: SERIES_PLAYLISTS, default off. */
  seriesPlaylists: boolean;
  /** Sequels to winners (src/sequels.ts, plan item 9): a Why Short well ahead of the channel's own norm becomes the next
   * documentary, ahead of the breakout score, and a ranking Short the next long ranking: SEQUEL_WINNERS, default off. */
  sequelWinners: boolean;
  /** The friend pass (src/editorial/friendpass.ts, owner 11 Nov 2026): after a script's facts are settled, one mid-model
   * rewrite of the delivery only (the narrator's own take, a joke or two at companies, spoken rhythm, delivery tags),
   * kept only when no figure, name or quote moved and the fact check passes again. FRIEND_PASS lists the writers it
   * runs for ("shorts", "documentary"), "off" for none: default Shorts and documentary chapters. */
  friendPass: FriendPassFormat[];
  /** FRIEND_PASS_TIER: the model for the friend pass. "top" (Opus) wrote the edgier, funnier lines in the 11 Nov tuning
   * at about three times the mid model's few cents per Short; "mid" is the cheaper fallback. */
  friendPassTier: "top" | "mid";
  /** The clarity gate (src/editorial/clarity.ts, owner 13 Nov 2026: the scripts were "nonsensical / confusing / unclear"):
   * after writing, a judge reads the script cold, states its point, flags every confusing line and scores clarity 1-10;
   * flagged lines are rewritten and a score under CLARITY_MIN goes back to the writer once, then to a plain rewrite.
   * CLARITY_GATE lists the writers it runs for, as FRIEND_PASS does ("shorts", "documentary" chapters), "off" for none:
   * default both. Its steps are "clarity.judge" and "clarity.rewrite" (CODEX_CALLS=clarity routes both). */
  clarityGate: FriendPassFormat[];
  /** CLARITY_MIN: the lowest clarity score that passes without going back to the writer (default 8). */
  clarityMin: number;
  /** The humaniser (src/editorial/humanise, owner 14 Nov 2026: the Civilization Short said "Sid Meier's" every time):
   * progressive naming, no repeated openings or connectives, contractions, no AI-tell words or em dashes, exact spoken
   * numbers, relative dates, callbacks, capped filler and varied credits, on Shorts and documentary chapters before
   * voicing. HUMANISE=off (default), "check" (measure and log only) or "fix" (apply the safe fixes, send what needs a
   * rewrite to the delivery writer once, then fact-check the result and keep it only when it passes). Its rewrite step
   * is "humanise.rewrite" (CODEX_CALLS can route it). */
  humanise: "off" | "check" | "fix";
  /** The repeat guard inside the humaniser (src/editorial/humanise/repeats.ts, queue item 125, 9 Dec 2026): a sentence
   * said twice, a phrase of three content words said again, one name said three times or more in a Short.
   * REPEAT_GUARD (0-1, default 0 = off): above 0 every Short is counted and a repeated sentence is fixed; this share of
   * Shorts (split by episode id) also sends the phrase and name repeats to the writer. Needs HUMANISE. */
  repeatGuardShare: number;
  /** The explainers (src/editorial/explainers.ts, src/render/components/explainers, 20 Nov 2026): a line that explains HOW
   * something works gets a code-drawn animated explainer (steps, versus, cause and effect, a timeline with a playhead,
   * a price build, a cycle, a labelled screenshot or a 3D object) instead of a random still, every word from the script
   * and its sources. EXPLAINERS=off (default), "short" (Shorts only), "long" (documentary chapters only) or "all". */
  explainers: "off" | "short" | "long" | "all";
  /** The held-answer gate (src/editorial/payoff.ts, top creator gap plan gap 1, 18 Nov 2026: Pulse Shorts lose about 4
   * points a second through the facts, the take lands at 65% with 38% left and the title or first frame often states
   * the answer; all 27 breakout Shorts studied plant a question and pay it late). On news, breaking and Why Shorts in the
   * gate's arm the writer plans one question and its answer (script.payoff), holds the answer past 60% of the words,
   * keeps it out of the hook, headline, thumb_text and title, turns once in the middle third, takes a side in the first
   * two sentences, lands the verdict last, rotates stock take openers and ends with no ask; a cold reader of title,
   * first frame and hook alone must know the subject but not the answer. SHORT_PAYOFF_GATE=off (default), "check"
   * (record pass/fail and reasons on the script's payoff_gate, change nothing) or "fix" (send the draft back to the
   * writer once with the reasons, then accept it with a note; never drops a story). Rankings, deals and charts are
   * untouched. Its one model step is "payoff.judge" (CODEX_CALLS=payoff routes it). */
  shortPayoffGate: "off" | "check" | "fix";
  /** SHORT_PAYOFF_SHARE (0-1, default 0.5): the share of covered Shorts in the gate's arm, split by episode id; the rest
   * are the control arm, measured on the plan-free rules only. The arm is on script.payoff_gate.arm for the weekly
   * comparison. */
  shortPayoffShare: number;
  /** The script editor's desk (src/editorial/desk.ts, top creator gap plan writer check, 18 Nov 2026: blind judges
   * scored 24 published Pulse scripts at 3.9/10; an editor's loop run by hand on the same stories and facts took them to
   * 6.9, 23 of 24 improved, against 5.25 for 12 breakout human Shorts). On news, breaking and Why Shorts in the desk's arm
   * the writer states, in its own call, "The most interesting true thing is X, and it matters to Y because Z", the mode
   * and whether the story can carry a Short (desk_plan: absence, common knowledge, promotion or list kill it; a missing
   * key fact is recorded as source_gap). Then an editor ("desk.judge", mid tier, never the writer's plan or sources)
   * reads title, first-frame text and narration and scores clarity, hook, payoff, voice, human and overall 1-10 with
   * its biggest weakness, beside deterministic checks (banned lines, the full name over twice, a formula ending, a
   * repeated fact). SCRIPT_DESK=off (default), "check" (read once and record on script.desk, change nothing; a kill is
   * only recorded) or "fix" (under SCRIPT_DESK_MIN overall or any score under 5: one instruction, the biggest weakness,
   * through the edit-based reviser ("desk.rewrite"), the fact guard and the fact check, then read again; best version
   * kept; a killed story takes the thin route, a big story still goes out with a note). Control-arm Shorts get one read
   * so the weekly report can set desk score against real retention. It runs after the friend pass and the clarity gate,
   * before the humaniser, and after the payoff gate's rules, which it keeps (newProblems); CODEX_CALLS=desk routes both
   * steps. Cost by the price table (Opus 5.5 $4/$20, Sonnet 5.5 $2/$10 per million in/out): a read about $0.01 (Sonnet,
   * ~1,200 in, ~600 out with thinking), a rewrite about $0.08-0.10 (Opus edits on the writer's ~8k-token brief), its
   * fact check about $0.04 (Opus), the angle about $0.001 more writer output. Per desk-arm Short: $0.01 when the first
   * read clears, about $0.14 for one round, about $0.28 at the cap (3 reads, 2 rewrites, 2 fact checks); a control-arm
   * Short $0.01. At SCRIPT_DESK_SHARE 0.5 and two rounds on most Shorts, about $0.13 a covered Short on average. */
  scriptDesk: "off" | "check" | "fix";
  /** SCRIPT_DESK_SHARE (0-1, default 0.5): the share of covered Shorts in the desk's arm, split by episode id; the arm is
   * on script.desk.arm for the weekly comparison. */
  scriptDeskShare: number;
  /** SCRIPT_DESK_MIN (1-10, default 7): the overall score that clears the desk without a rewrite. */
  scriptDeskMin: number;
  /** SCRIPT_DESK_ROUNDS (1-3, default 2): rewrite rounds at most; the desk also stops when a read clears or no score
   * moves. The call cap follows: one read per version (rounds + 1) and one rewrite and fact check per round. */
  scriptDeskRounds: number;
  /** The writers' room (src/editorial/room.ts, ten/room_spec.md, 19 Nov 2026): a clean, separate path for the same Shorts
   * the desk covers (news, breaking and Why; not replies, search Shorts, GTA File parts or cut-downs), split by episode
   * id. SCRIPT_ROOM=off (default: nothing runs, nothing changes), "check" (the room's arm gets only the fact pack, one
   * call, recorded on script.room beside the normal script: a stated reason, verified quotes, a surprise, thin or not,
   * and whether the published script used any of it; nothing published changes) or "on" (the room writes the arm's
   * script: fact pack ("room.pack"), writer ("room.write": four angles, kill, point, three drafts), critics on title and
   * narration only ("room.critic", and "room.viewer" under SCRIPT_ROOM_VIEWER), edits ("room.edit"), layout into the
   * normal Script without changing a word ("room.layout"); the fact check, rumour labelling, monetisation and house
   * safety checks, air-time checks and attribution still run and can block; a block gets one edits-only repair
   * ("room.repair"), then the normal writer; a kill, a drop by both critics or a failed step falls back to the normal
   * writer, recorded). After the edit a voice pass ("room.voice") rewrites by ear and both critics read the versions
   * side by side; the better mean goes on, ties to the edited one. CODEX_CALLS=room routes every step. Calls a Short at
   * most: 1 pack, 1 write, 1 edit, 1 voice, 3 reads per critic (2 in practice), 2 layouts, 1 repair. */
  scriptRoom: "off" | "check" | "on";
  /** SCRIPT_ROOM_SHARE (0-1, default 0.5): the share of covered Shorts in the room's arm, split by episode id. */
  scriptRoomShare: number;
  /** SCRIPT_ROOM_VIEWER (default true): the viewer critic reads beside the editor critic. */
  scriptRoomViewer: boolean;
  /** SCRIPT_ROOM_ROUNDS (0-1, default 1): the edit round; 0 skips the edit (a pick that clears the bar is never edited). */
  scriptRoomRounds: number;
  /** SCRIPT_ROOM_VOICE (default true): the voice pass after the edit, kept only when the critics prefer it side by side. */
  scriptRoomVoice: boolean;
  /** SCRIPT_ROOM_MIN (1-10, default 8): the mean overall mark that clears the room (no editor mark under 7 either). */
  scriptRoomMin: number;
  /** SCRIPT_ROOM_LINKS (default false): the pack also reads up to three primary sources the articles link to (the
   * publisher's own post, a filing, an interview), only on hosts the factory already reads. */
  scriptRoomLinks: boolean;
  /** The first-second panel (src/panel/firstsecond.ts, 19 Nov 2026): what a viewer meets in the first second of a news,
   * breaking or Why Short (the first spoken sentence, the text on the first frame and the opening picture as the plan
   * describes it), read blind. Split by episode id like the desk. FIRST_SECOND_PANEL=off (default: nothing runs),
   * "check" (one audience read, "first.viewer": a stop mark 1 to 10, the reason and whether the first-frame text gives
   * the answer away; nothing changes) or "on" (the panel's arm: up to three alternative first-frame texts and, for a Short
   * the writers' room did not write, up to two alternative first sentences from one call, "first.write"; the audience
   * critic and the editor critic ("first.editor") mark every combination blind and the best is kept, the current
   * version winning ties; the control arm gets the one read). Calls a Short at most: 1 write and 2 reads. */
  firstSecondPanel: "off" | "check" | "on";
  /** FIRST_SECOND_PANEL_SHARE (0-1, default 0.5): the share of covered Shorts in the panel's arm, split by episode id. */
  firstSecondShare: number;
  /** The packaging panel (src/panel/packagingpanel.ts, 19 Nov 2026), long videos only: the audience critic is asked which
   * of the factory's own title and thumbnail-text candidates it would tap, blind, mixed among reference titles when
   * data/frontier/reference_titles.json exists ("packaging.viewer", one call a video). PACKAGING_PANEL=off (default),
   * "check" (the panel's order is recorded beside what the factory chose) or "on" (its first choice among the factory's
   * own candidates is used, never a reference title). */
  packagingPanel: "off" | "check" | "on";
  /** The shot plan panel (src/render/planpanel.ts, creator gap plan, 19 Nov 2026): blind critics read a Short's picture
   * plan as plain text before the render, for news, breaking and Why Shorts, split by episode id. SHOT_PLAN_PANEL=off
   * (default: nothing runs, nothing changes), "check" (the arm's plan as built gets one read by the picture editor critic,
   * "plan.critic", recorded with the plan's measurements; nothing changes) or "on" (up to SHOT_PLAN_CANDIDATES plans
   * from the same media, red ones dropped, one read each, the best kept, one weakest-line swap). */
  shotPlanPanel: "off" | "check" | "on";
  /** SHOT_PLAN_PANEL_SHARE (0-1, default 0.5): the share of covered Shorts in the panel's arm. */
  shotPlanPanelShare: number;
  /** SHOT_PLAN_CANDIDATES (1-3, default 3): plans built and read at most under "on". */
  shotPlanCandidates: number;
  /** FRAME_FOCUS (src/qa/framefocus.ts, 19 Nov 2026): after a Short passes render QA, one frame from the middle of each
   * spoken line goes to the free local vision model, which says whether the line's subject is visible, large, centred
   * and clear of text, with a mark from 0 to 3. "off" (default: nothing runs), "check" (the arm's marks are recorded on
   * assets.frame_focus and a "frame_focus" event; the video never changes) or "fix" (scaffolding: also records the lines
   * a fix would act on, otherwise the same as "check"). Time-boxed; a model failure never fails or holds the episode. */
  frameFocus: "off" | "check" | "fix";
  /** FRAME_FOCUS_SHARE (0-1, default 0.5): the share of Shorts in the check arm; the rest record only their arm. */
  frameFocusShare: number;
  /** The Pulse Check (src/editorial/newssegment.ts, plan item 10): every news Short's take ends on one of four readings,
   * the named segment viewers follow for. Why Shorts and rankings are untouched: NEWS_SEGMENT, default off. */
  newsSegment: boolean;
  /** The Pulse Check on every series Short too (format redesign plan item 6, src/series.ts): The Why and The GTA File
   * end their take on it, and Buy, Wait or Skip can ask for it (seriesPulseCheck). Kept apart from NEWS_SEGMENT, which is
   * already on for news, so nothing changes before 22 Nov: NEWS_SEGMENT_SERIES, default off. */
  newsSegmentSeries: boolean;
  /** The next-part line test (plan item 9, src/editorial/shortrules.ts nextLineRule): on The Why and The GTA File, one
   * spoken line naming the next part and its day, only when the launch run has that part planned and dated, on
   * alternate days (src/experiments.ts nextLineArm): SERIES_NEXT_LINE, default off. */
  seriesNextLine: boolean;
  /** Plan item 2: the day's rumour allowance scaled by this share; 0 stops rumour Shorts: RUMOUR_SHARE, default 1 (unchanged). */
  rumourShare: number;
  /** Plan item 2: the news writer's Shorts must reach this many seconds of narration (words at the narrator's pace); 0 is
   * off: SHORT_MIN_SECONDS, default 0. */
  shortMinSeconds: number;
  /** Plan item 2: false drops the late news slot (21:00 or later) from NEWS_SLOTS: NEWS_LATE_SLOT_ENABLED, default true. */
  newsLateSlotEnabled: boolean;
  /** Plan item 2: breaking news only on a HOME_SHELF game, or when the story desk rates it major: BREAKING_HOME_ONLY, default off. */
  breakingHomeOnly: boolean;
  /** GAME_DAY_CAP (src/gamecap.ts): Shorts a day that may name one game, "alias|alias=N; ..."; empty is off. News slot
   * candidates and the search pick naming a full game are dropped; breaking news and the GTA File part are never held. */
  gameDayCap: GameCap[];
  /** The home shelf, "|"-separated names a headline would use: HOME_SHELF, default GTA and Resident Evil. */
  homeShelf: string[];
  /** The series cover strip (src/render/components/SeriesStrip.tsx, format plan item 5): an amber strip at the top of
   * a series Short's opening poster and search thumbnail naming its series ("THE WHY", "THE GTA FILE", "BUY, WAIT OR
   * SKIP"), always in the same place. "strip" draws it, "off" leaves covers as they are: SERIES_COVER_STYLE, default off. */
  seriesCoverStyle: "off" | "strip";
  /** The part number in the strip ("THE WHY #24"), counted from the series' earlier Shorts: SERIES_EPISODE_NUMBERS,
   * default off. Only drawn when the strip is on. */
  seriesEpisodeNumbers: boolean;
  /** Buy, Wait or Skip (src/editorial/verdict.ts, format plan item 7): one game, one price, one verdict, in the deals
   * slot on its days. Prices from Steam (dollars first, pounds and euros beside), scores from Steam reviews and the
   * store's Metacritic figure, the lowest price from CheapShark: SERIES_VERDICT_ENABLED, default off. */
  seriesVerdictEnabled: boolean;
  /** Its days (SERIES_VERDICT_DAYS, default "tue,thu,sat"); the slot is DEALS_SLOT. */
  seriesVerdictDays: string[];
  /** The series channel page (src/channelpage.ts, format plan item 8): banner, description, featured Short and shelf
   * order, applied once through the YouTube API by src/tools/channel-page.ts --apply. Off, the tool only prints what
   * it would change: SERIES_CHANNEL_PAGE, default off. */
  seriesChannelPage: boolean;
  /** The Short a new visitor sees first on the channel page (a YouTube video id), when the page is applied:
   * SERIES_FEATURED_VIDEO, default empty (the featured Short is left as it is). */
  seriesFeaturedVideo: string;
  /** The Hype ask (src/youtube/hype.ts, plan item 11): a short line in a documentary's end card and pinned comment. YouTube
   * offers Hype only to Partner Programme channels of 500-500,000 subscribers, so leave this off until Pulse has joined;
   * with it on, the subscriber count is still checked before each ask: HYPE_ASK, default off. */
  hypeAsk: boolean;
  /** The Sunday growth report (src/growthreport.ts, plan item 12): subscribers per 1,000 views for each format, week on
   * week, and one line on what to back, to the alerts channel on Sundays at 10:00: GROWTH_REPORT, default off. */
  growthReport: boolean;
  /** GROWTH_REPORT_SPLIT: the Sunday report goes out over as many Discord messages as it needs instead of being cut at 3,900 characters (off). */
  growthReportSplit: boolean;
  /** Click-through per video from YouTube's Reporting API (src/reach.ts), in the Sunday report and the test queue: REACH_REPORT, default off. */
  reachReport: boolean;
  /** The weekly cross-platform analytics loop (src/analyticsloop.ts): Mondays from 09:00 it reads every platform, writes
   * data/reports/analytics/latest.md and latest.json for the PC to pull, reads TikTok's numbers from Buffer every six
   * hours and tags each crosspost fit or not fit for the report's test: ANALYTICS_LOOP, default off. Report only. */
  analyticsLoop: boolean;
  /** Up to six advice lines from that report added to the writers' lessons (src/loopfeedback.ts): ANALYTICS_LOOP_LESSONS, default off. */
  analyticsLoopLessons: boolean;
  /** The report's posting choices: fit Shorts ranked up to 25% higher for TikTok, and formats with 30+ Reels and no breakout
   * held back from Instagram (still 1 post in 5): ANALYTICS_LOOP_POSTING, default off. */
  analyticsLoopPosting: boolean;
  /** The report's story-pick multiplier (0.85 to 1.15, moved 0.05 a week at most) on the news slot's candidates; breaking
   * news never: ANALYTICS_LOOP_SCORING, default off. */
  analyticsLoopScoring: boolean;
  /** The weekly loop's "strong_fandom" pick multiplier (src/loopfeedback.ts FANDOM_WEIGHT_KEY), set from YouTube's
   * strong-identity fandom pattern while its evidence is strong, inside the same 0.85 to 1.15; applied to the news slot's
   * candidates only with ANALYTICS_LOOP_SCORING too: LOOP_FANDOM_WEIGHT, default off. */
  loopFandomWeight: boolean;
  /** The loop judges by median views (19 Nov audit, upgrade 2): the fit test, the TikTok fit boost and the capped platforms'
   * favours on middle views with 15 or more a side, series Shorts counted in the fit test, a test ended "inconclusive" after
   * 2 extensions, and a retention lesson only from 15 or more Shorts: LOOP_MEDIAN_JUDGE, default off. */
  loopMedianJudge: boolean;
  /** The main news Short writer split by value (19 Nov audit, upgrade 4): Claude for fit-length (35 s or under), strong-fandom
   * and series Shorts, Codex for the rest, whatever CODEX_CALLS says (needs CODEX_LLM and the runner); the writer is
   * recorded on every script either way: WRITER_SPLIT, default off. */
  writerSplit: boolean;
  /** Retention curve learning (src/retentionlearn.ts): every Short and long video's audience retention curve read once it
   * is 48 hours old, each drop lined up with what was on screen and in the narration, and the patterns across videos
   * written as plain-text lessons into the weekly analytics report (and so the writers' lessons under
   * ANALYTICS_LOOP_LESSONS) and the Sunday growth report: RETENTION_LEARN, default off. */
  retentionLearn: boolean;
  /** The pre-publish edit director (src/retentiondirector.ts): the retention model (src/retentionmodel.ts) predicts each
   * Short's curve once its shot plan is built, flags the weakest moments and, under "fix", swaps stills for unused
   * footage, puts the strongest picture in the first second and trims long card text where the model scores a gain;
   * "advise" only records the prediction and advice. Also retrains the model weekly from the stored curves and adds its
   * findings to the writers' lessons. RETENTION_DIRECTOR=off|advise|fix, default off. */
  retentionDirector: "off" | "advise" | "fix";
  /** Video replies to comments (src/commentreply.ts): once a day the best viewer question the community engine filed
   * (substantive, answerable from the video's confirmed facts, not hostile) gets its own Short, opening on the comment as
   * a card with the commenter's public handle and "You asked...", then a reply on the original comment pointing to it:
   * COMMENT_REPLY_SHORTS, default off. */
  commentReplyShorts: boolean;
  /** The reply Short's slot, local time (it is made from SLOT_LEAD_MINUTES + 90 before it): COMMENT_REPLY_SLOT, default 16:30. */
  commentReplySlot: string;
  /** Share of Shorts that get a thumbnail made for the search tile instead of their first frame (src/shortthumb.ts); 0.5 is a fair test: SHORT_SEARCH_THUMB_SHARE, default 0. */
  shortSearchThumbShare: number;
  /** YouTube autocomplete terms this video really answers, in its tags and one description line (src/searchterms.ts): SEARCH_TERMS, default off. */
  searchTerms: boolean;
  /** The Test & compare queue drops replaced uploads and puts the most clicks lost first (src/reach.ts abQueueView): AB_QUEUE_CLEAN, default off. */
  abQueueClean: boolean;
  /** Every post to the alerts channel also goes as one line to data/logs/alerts.jsonl (src/alertlog.ts): ALERT_LEDGER,
   * default off. */
  alertLedger: boolean;
  /** The daily digest of that ledger (src/alertdigest.ts): written to data/logs/alert_digest.md from 09:00 and posted
   * only when a kind of alert is new or rising: ALERT_DIGEST, default off. */
  alertDigest: boolean;
  /** The breakout documentary picker (src/docpick.ts, growth plan move 3): the next documentary is the candidate
   * that scores best on fame, a collapse-or-comeback arc, a news peg, demand and freshness, with no model call;
   * the score breakdown is logged and posted to Discord. Off, the writer picks from the lists as before:
   * DOC_BREAKOUT_PICKER, default on. */
  docBreakoutPicker: boolean;
  /** At most this many candidates get the slower lookups (Steam, Wikipedia, YouTube demand) a pick: DOC_PICK_LOOKUPS, default 8. */
  docPickLookups: number;
  /** DOC_PICK_SINGLE_SUBJECT: series surveys leave the running and a story is weighed by its shape: one person, one hunt or one failure (src/docpick.ts scoreShape). World-class audit fix 1. */
  docPickSingleSubject: boolean;
  /** FILM_SLATE_FILE: a ranked list of films (film_slate.json, from reports/Film slate November 2026.md); the first not yet made goes next. Empty = none. */
  filmSlateFile: string;
  /** Real evidence on screen (src/editorial/evidence.ts): on key beats (an announcement, a delay, an apology, a
   * review verdict, a sales milestone, a statement) the documentary shows the source's exact words as a full-frame
   * statement page, or the review aggregate as a score page, each with a source credit; never invented text:
   * DOC_EVIDENCE, default on. */
  docEvidence: boolean;
  /** Title shapes (src/editorial/titleshape.ts, growth plan moves 4 and 5): ranking and documentary titles that
   * lead with "Top N", a year, a count or "History of" are sent back to the writer, and a long video's failing
   * title gives way to a passing alternative before upload: TITLE_SHAPES, default on. */
  titleShapes: boolean;
  /** The Test & compare titles are three distinct angles (downfall, hidden side, comeback, why/how, claim):
   * TITLE_ANGLES, default on. */
  titleAngles: boolean;
  /** Title shapes a test has shown to work for this channel, let back in: TITLE_SHAPE_ALLOW (comma list of
   * top, year, count, history), default empty. */
  titleShapeAllow: string[];
  /** Tighter cuts in a documentary's first 3 minutes and a 10 s burst of quicker cuts every 2.5 minutes after
   * (src/render/structure.ts shotCap): DOC_CUT_RHYTHM, default on. */
  docCutRhythm: boolean;
  /** A documentary's first comment points at one chapter with its timestamp: DOC_PIN_MOMENT, default on. */
  docPinMoment: boolean;
  /** A community post and a poll are drafted for every documentary when it goes live, kept on the episode and
   * put in the publish notice for the owner to paste (the API cannot post them): COMMUNITY_DRAFTS, default on. */
  communityDrafts: boolean;
  crosspost: {
    facebook: boolean;
    instagram: boolean;
    tiktok: boolean;
    x: boolean;
    threads: boolean;
    bluesky: boolean;
  }; // which platforms get every public Short
  crosspostDelays: {
    facebook: number;
    instagram: number;
    tiktok: number;
    x: number;
    threads: number;
    bluesky: number;
  }; // minutes after the YouTube publish
  /** Threads login saved by /connect?account=threads ({ userId, token, refreshedAt }). */
  threadsLoginPath: string;
  threadsAppId: string;
  threadsAppSecret: string;
  /** Bluesky handle and app password saved by /connect?account=bluesky. */
  blueskyLoginPath: string;
  crosspostWindowHours: number; // how far back a Short is still worth posting
  /** TikTok gets only the day's strongest Shorts (by YouTube views per hour), this many a day; 0 = every Short. */
  tiktokDaily: number;
  /** Local hour (TIMEZONE) from which the day's TikTok picks are sent: 16 = US lunchtime. */
  tiktokFromHour: number;
  /** Fewest minutes between two TikTok posts (TIKTOK_GAP_MINUTES), so a backlog never lands as a burst; 0 = no gap. */
  tiktokGapMinutes: number;
  /** Hard daily caps for the other platforms (INSTAGRAM_DAILY, FACEBOOK_DAILY, THREADS_DAILY), counted over the last 24 hours; above 0 the day's best Shorts are picked as for TikTok; 0 = every Short, oldest first. */
  instagramDaily: number;
  facebookDaily: number;
  threadsDaily: number;
  /** Fewest minutes between two posts on each (INSTAGRAM_GAP_MINUTES, FACEBOOK_GAP_MINUTES, THREADS_GAP_MINUTES); 0 = no gap. */
  instagramGapMinutes: number;
  facebookGapMinutes: number;
  threadsGapMinutes: number;
  engageEnabled: boolean; // a daily community post on Facebook and Instagram
  /** The daily question picture on Instagram as well (ENGAGE_INSTAGRAM): off, 9 posts drew 0 likes by 29 Oct 2026. */
  engageInstagram: boolean;
  engageSlot: string; // local time it goes out
  /** The Short's first comment asks the video's own closing question (FIRST_COMMENT_QUESTION, src/social/firstcomment.ts). */
  firstCommentQuestion: boolean;
  /** Reads the public comment list to see whether first comments are really showing (FIRST_COMMENT_CHECK, src/social/commentcheck.ts). */
  firstCommentCheck: boolean;
  /**
   * FIRST_COMMENT_STRICT (upgrade queue item 19, off): every Short, of any format, gets the channel's comment only when
   * it ends on a real question of its own, posted as that question alone: no stock tail ("Bottom line", "Sources are
   * in the description"), no link, no hashtag, no mention. Long videos keep their pinned comment.
   */
  firstCommentStrict: boolean;
  /**
   * REPLY_OPENING_GUARD (item 19, off): a community-engine reply that opens with the same two words as one of the
   * channel's recent replies, or another reply in the same pass, is held and judged again on the next pass.
   */
  replyOpeningGuard: boolean;
  /**
   * RULE_OF_TWO (Meta's "Agents Rule of Two", off): a step that reads untrusted text holds no secrets and no write tools,
   * and the step that hearts, pins, replies or posts acts only on structured output from a fixed list. In the community
   * engine, comments that read as instructions never reach the reply model, its verdicts flagged as instructions are
   * dropped, and a public reply goes only for an allowed kind and never repeats six of the comment's words in a row;
   * the Studio routine's plan (/routine/viewers) carries comment ids and fixed actions, no comment text; the reply
   * Shorts' question picker passes over such comments.
   */
  ruleOfTwo: boolean;
  /** Replies lose their stock opener and do not all end on a question (REPLY_STYLE, src/youtube/replies.ts). */
  replyStyle: boolean;
  /** Answers a viewer who replies to our reply, up to REPLY_LIMITS.perThread in a thread (REPLY_FOLLOWUPS). */
  replyFollowups: boolean;
  /** Answers comments on our Instagram and Facebook reels (META_COMMENT_REPLIES, src/social/metacomments.ts). */
  metaCommentReplies: boolean;
  /**
   * The community engine (COMMUNITY_ENGINE, src/youtube/viewers.ts): every real viewer comment gets one friend-voice
   * reply, and hearts and one viewer pin per video are planned for the Studio routine (/routine/viewers). While on, it
   * replaces the older reply passes. Off by default.
   */
  communityEngine: boolean;
  /** Replies the engine sends in a day (COMMUNITY_REPLIES_PER_DAY) and in one 15-minute pass (COMMUNITY_REPLIES_PER_PASS). */
  communityRepliesPerDay: number;
  communityRepliesPerPass: number;
  /** Per-platform lines in the Sunday growth report and what went quiet in the alert digest (SOCIAL_SCOREBOARD). */
  socialScoreboard: boolean;
  /** A community post that found no pictures tries again instead of leaving the day empty (ENGAGE_RETRY). */
  engageRetry: boolean;
  /** Viewer requests are also read from the Shorts' comments the factory already holds (REQUESTS_FROM_SHORTS). */
  requestsFromShorts: boolean;
  /** The GTA VI launch's fixed community posts, 18-21 Nov (LAUNCH_COMMUNITY_POSTS, src/social/launchcommunity.ts). */
  launchCommunityPosts: boolean;
  /** The Meta login saved by /connect?account=meta; when present its page token wins over the .env tokens. */
  metaLoginPath: string;
  /** A Facebook Login for Business configuration id (FACEBOOK_LOGIN_CONFIG_ID), when the app uses one instead of scopes. */
  facebookLoginConfigId: string;
  /** Permissions the saved Meta login was granted (set from the login file; empty until the owner connects). */
  metaGranted?: string[];
  /** The YouTube link goes in the Facebook reel's first comment, not its caption, when the login may comment as the page. */
  facebookLinkComment: boolean;
  /** The Meta app the connect page signs in with (FACEBOOK_APP_ID, FACEBOOK_APP_SECRET). */
  facebookAppId: string;
  facebookAppSecret: string;
  facebookPageId: string;
  facebookPageToken: string;
  instagramAccountId: string;
  instagramToken: string;
  tiktokClientKey: string;
  tiktokClientSecret: string;
  tiktokTokenPath: string;
  tiktokBrowser: boolean; // post publicly through the signed-in Chrome profile (off: drafts go to the owner's TikTok inbox)
  twitchClientId: string; // IGDB pictures for games Steam cannot supply
  twitchClientSecret: string;
  xKeys: {
    consumerKey: string;
    consumerSecret: string;
    token: string;
    tokenSecret: string;
  };
  selectFromHourUtc: number;
  minGapHours: number;
  tickMinutes: number;
  maxStoryAgeHours: number;
  includeRumours: boolean;
  rumoursPerDay: number; // rumour Shorts a day at most, so the channel stays news first
  /** A Short taking off: this many times the usual views an hour in its first two days (src/hits.ts). */
  hitMultiple: number;
  /** ...and never fewer views an hour than this. */
  hitMinPerHour: number;
  /** How long the editors lean towards a hit's game. */
  hitHours: number;
  approvalMode: ApprovalMode;
  approvalTimeoutMinutes: number;
  publishWindowStartUtc: number;
  publishWindowEndUtc: number;
  visionQa: boolean;
  /** The Shorts' word-moment suite (src/render/wordlook.ts): off draws every word moment as the rubber stamp. */
  shortWordLooks: boolean;
  /** The long videos' craft on the Shorts (src/render/shortcraft.ts), each layer on its own: the Pulse-universe
   * cards in the rotation, the treatments of real photos, fillers for bare lines and the light camera moves. */
  shortCraftCards: boolean;
  shortCraftPhotos: boolean;
  shortCraftFillers: boolean;
  shortCraftCamera: boolean;
  /** The clean frame on every Short (src/render/cleanframe.ts): full-bleed, one overlay at a time, a small mark. */
  shortsClean: boolean;
  /** The graphics check before a long render (src/qa/graphicscheck.ts): every graphic as a cheap still, faulted
   * ones muted, so the full render runs once instead of again per faulted graphic. */
  graphicsPrepass: boolean;
  /** Long-video graphics fit their text and read as complete thoughts: the compare card's measured layout, kinetic lines whole, a scale card's giant word finishing its line (src/render/components/LongMoments.tsx, kinetic/words.ts). */
  graphicsFit: boolean;
  /** The pre-pass looks again at a faulted graphic and mutes it only if faulted twice (src/qa/graphicscheck.ts). Off: one look mutes. */
  graphicsSecondLook: boolean;
  /**
   * GRAPHICS_AUDIT (src/qa/gfxaudit.ts), at the plan stage of every Short and long video: "off"; "report" measures
   * reading time, clashes, fit, figures, alignment and meaning and logs them; "fix" also repairs what it can (holds,
   * moves, trims and drops) and fails a render only for a wrong graphic it cannot drop.
   */
  graphicsAudit: GraphicsAuditMode;
  /** GRAPHICS_FRAME_CHECK: after a Short renders, each card's settled frame is checked for clipped or overlapping text. */
  graphicsFrameCheck: boolean;
  /**
   * CARD_CHECK_SETTLE (default on): the Shorts graphics frame check looks at a card once its last part has landed
   * (the date card's new date, an explainer's last item), not a second in (src/gfxauditstep.ts cardDrawnBy).
   */
  cardCheckSettle: boolean;
  graphicsPrepassMax: number; // graphics checked as stills before the render, at most
  /** Full re-renders the post-render graphics check may ask for; past that it accepts the video with the faults muted. */
  graphicsRerenderPasses: number;
  graphicsPostcheckMax: number; // graphics sampled from the finished video, at most
  /** The release gate for documentaries (src/qa/releaseGate.ts): every shot scored against the words over it. */
  releaseGate: boolean;
  unattendedEditorial?: boolean;
  /** RELEASE_GATE_MAX_WEAK: unattended, the most screen time that may show only a generic visual (src/qa/releaseGate.ts). */
  releaseGateMaxWeak?: number;
  /** RELEASE_GATE_SHORT_MAX_WEAK: the same for a Short (src/qa/releaseGate.ts shortMismatches). */
  releaseGateShortMaxWeak?: number;
  /** SHORT_EDGE_READ (default on): a source subtitle cut off at the bottom of a finished Short fails it (src/qa/edgetext.ts). */
  shortEdgeRead?: boolean;
  releaseGateMinMean: number; // 0-3, the time-weighted mean a documentary needs to go out on its own
  releaseGateMaxZero: number; // 0-1, the share of screen time that may show the wrong thing
  /** A code reload (data/admin/reload-requested, src/reload.ts) never happens this close before a slot. */
  reloadMinutesBeforeSlot: number;
  /** A long video's media gather stops with what it has after this long (src/assets/gatherbudget.ts); 0 = no limit. */
  gatherMaxMinutes: number;
  /** Every yt-dlp and ffmpeg download child is killed after this long (src/lib/child.ts; read from the environment there too). */
  downloadTimeoutSeconds: number;
  /** A long-lane tick not completed for this long, with no render or upload running, is reported and its lease released (never under a healthy build's length, src/longlane.ts longStuckMinutes). */
  longTickStallMinutes: number;
  /** DEPLOY_WAIT_LONG (default on): /health reports long_running while the long lane builds a video, and mac/deploy.sh,
   *  and the merge gate wait for it (src/longlane.ts longBusyForDeploy); a direct push to the Mac's hook does not. */
  deployWaitLong: boolean;
  /** DEPLOY_WAIT_LONG_MAX_MINUTES (default 240): a long tick holding its lease longer than this counts as stuck, not busy (a real build past it is restarted by a deploy; the lane watchdog releases a lease after LONG_TICK_STALL_MINUTES anyway). Raised to a healthy build's length when that is longer: planning, the 3D clip wait and the render (src/longlane.ts longStuckMinutes). */
  deployWaitLongMaxMinutes: number;
  /** Languages each video's title and description are also set in on YouTube (empty switches it off). */
  localizeLanguages: string[];
  /** Python with faster-whisper (PC) or MLX Whisper (Mac) for the narration check; empty switches it off. */
  whisperPython: string;
  /** Python for the depth layers (src/render/parallax.py): its own environment, so OpenCV and Pillow stay
   * out of the speech recogniser's locked runtime (adding them there broke PulseGaming-ASR on 27 Oct 2026). */
  parallaxPython: string;
  /** Where nightly encrypted restore points go: a folder synced off the PC (the owner's Google Drive). */
  backupDir: string;
  footage: boolean;
  maxClips: number;
  clipRanking: "llm" | "rule"; // how trailer moments are matched to narration lines
  officialTrailers: boolean; // games not on Steam: the publisher's own YouTube trailer
  cutsceneFootage: boolean; // CUTSCENE_FOOTAGE: opt in to screened YouTube cutscene sections
  cutsceneScenes: boolean; // CUTSCENE_SCENES: seek named scenes in the cutscene search (chapters, captions, scene uploads); off by default
  /** SCENE_MATCH: a line that names a moment ("Ganondorf rises") gets an indexed or located clip only once the free local vision model sees it there (src/assets/scenecheck.ts); off: the index and the search decide alone. */
  sceneMatch: boolean;
  /**
   * SCENE_MATCH_CODEX (+ SCENE_MATCH_CODEX_MAX, default 40 calls a process): while the local vision model is down,
   * Codex (CODEX_VISION, the ChatGPT plan) makes the named-moment picture check instead; never Claude or a paid API.
   */
  sceneMatchCodex: boolean;
  sceneMatchCodexMax: number;
  /**
   * SCENE_MATCH_UNCHECKED: a named moment nobody could check (local model down, Codex not answering) is kept at the
   * scene index's matched time as a lower-confidence pick (said so in its reason) instead of being refused unseen.
   */
  sceneMatchUnchecked: boolean;
  /**
   * FOOTAGE_LOOK_CODEX (+ FOOTAGE_LOOK_CODEX_MAX, default 30 calls of six segments a process): footage first's segment
   * looks the local model could not make (the PC relay down) go to Codex (CODEX_VISION); never Claude or a paid API.
   */
  footageLookCodex: boolean;
  footageLookCodexMax: number;
  cutsceneQuotes: boolean; // CUTSCENE_QUOTES: collect caption quotes for future review
  cutsceneMaxSeconds: number; // CUTSCENE_MAX_SECONDS: per-Short budget, scaled for long videos
  /** SCENE_INDEX: the per-game scene index (src/sceneindex): built in the background, looked up before cutscenes are searched. Off: nothing is built or read. */
  sceneIndex: boolean;
  sceneIndexProxyHeight: number; // SCENE_INDEX_PROXY_HEIGHT: the kept low-resolution copy; 480 keeps text boxes readable
  sceneIndexOcrFps: number; // SCENE_INDEX_OCR_FPS: frames a second the text reader looks at
  sceneIndexChunkMinutes: number; // SCENE_INDEX_CHUNK_MINUTES: minutes of the source indexed in one piece of work
  sceneIndexMaxHours: number; // SCENE_INDEX_MAX_HOURS: no source longer than this
  sceneIndexTurnSteps: number; // SCENE_INDEX_TURN_STEPS: pieces of work in one background turn
  sceneIndexMinConfidence: number; // SCENE_INDEX_MIN_CONFIDENCE: a lookup below this falls back to the cutscene search
  /** GAME_FETCH: full movies and no-commentary playthroughs of every big release fetched into the scene index (src/sceneindex/gamefetch.ts); needs SCENE_INDEX. */
  gameFetch: boolean;
  gameFetchTitles: string; // GAME_FETCH_TITLES: "Title@release~window end; Title2", always fetched first
  gameFetchSignals: string; // GAME_FETCH_SIGNALS: owner,calendar,bigstory,videos,radar (empty: all)
  gameFetchHours: number; // GAME_FETCH_HOURS: hours between searches from release until a clean upload is found
  gameFetchRecheckHours: number; // GAME_FETCH_RECHECK_HOURS: hours between looks for a longer or better upload
  gameFetchRecheckDays: number; // GAME_FETCH_RECHECK_DAYS: days after release the looks go on (at least the spoiler window)
  moviePlan: boolean; // MOVIE_PLAN (default on): the owner's and the calendar's games get later movie chapters and clean playthroughs planned (src/sceneindex/movieplan.ts)
  gameFetchCleanChannels: string; // GAME_FETCH_CLEAN_CHANNELS: no-commentary channels the planner prefers (comma separated)
  /**
   * ARCHIVE_BACKLOG: the curated evergreen archive (src/sceneindex/archive.ts): a light index (captions, chapters,
   * storyboard frames, comments; no video downloaded) for every backlog game, one at a time, at night; needs SCENE_INDEX.
   */
  archiveBacklog: boolean;
  archiveFullTop: number; // ARCHIVE_FULL_TOP: the best-ranked games that also get the full index (proxy, Whisper, text reading)
  archiveHours: string; // ARCHIVE_HOURS: local hours the archive works, "22-7" (wraps midnight); "all" is any time
  archiveComments: number; // ARCHIVE_COMMENTS: top comments read for moment names per game (0: none)
  /** ARCHIVE_PROXY: "keep" (as before) or "delete": a full index's proxy is removed once every stretch is indexed. */
  archiveProxy: "keep" | "delete";
  /** ARCHIVE_SECTIONS: with no proxy on this machine, picture prechecks and describing fetch short low-resolution sections from YouTube. */
  archiveSections: boolean;
  /** SPOILER_GUARD: no late-story footage, words or stream cutscenes during a game's spoiler window (src/sceneindex/spoilers.ts). */
  spoilerGuard: boolean;
  /** STREAM_ASKS and VOD_MINER: the living list of things to test on stream and the moment miner (src/streamasks). */
  streamAsks: StreamAsksSettings;
  /** MATCH_SEMANTIC and VOD_TAGS: lines matched to pictures by meaning, the owner's recordings tagged (src/semantic). */
  semantic: SemanticSettings;
  /** SEARCH_SHORTS and its settings: the search-demand engine (src/searchq). Off by default. */
  searchShorts: SearchShortsSettings;
  /** SUBS_LEARN and its settings: subscribers per 1,000 views by format, and one slot a week moved towards the formats
   * that win subscribers (src/subslearn). Off by default; SUBS_LEARN_APPLY=false reports without moving. */
  subsLearn: SubsLearnSettings;
  /** PACKAGING_LAB=off|score|pick|retitle and its PACKAGING_* settings (src/packaging/settings.ts): off by default. */
  packaging: PackagingSettings;
  /** LIVE_CLIPS: big moments found while the owner is live on Twitch, sent to the gameplay lane within minutes (src/liveclips). */
  liveClips: LiveClipsSettings;
  /** STREAM_WEEKLY: the owner's week of streams as one 15 to 25 minute long video, "GTA 6 Week N" (src/streamweekly). Off by default. */
  streamWeekly: StreamWeeklySettings;
  /** The shared learning core (src/learn): version stamps, the change ledger, the holdout, the judge ledger, the bandit,
   * the lesson playbook, hook breadth and the weekly summary, each behind its own LEARN_* setting, all off by default. */
  learn: LearnSettings;
  /** HUD_READER: the GTA HUD and minimap reader for the owner's streams (src/hudreader), every output off by default. */
  hud: HudSettings;
  /** The platform levers (src/levers): answer packaging, live autofill, stream-archive links, podcast, Instagram trials, YPP tracker. */
  levers: LeverSettings;
  spoilerWindowDays: number; // SPOILER_WINDOW_DAYS: days after release a game's story is protected
  spoilerOpeningShare: number; // SPOILER_OPENING_SHARE: the share of the story, from its start, that counts as the opening
  /**
   * SPOILER_EARLY_FREE (owner, 26 Nov 2026, "Early story free"): games whose chapter 1 is free during their window and
   * whose later moments the reveal classifier found safe may be used (src/sceneindex/reveals.ts). ";"-separated;
   * default "Grand Theft Auto VI"; empty keeps the whole hold for every game.
   */
  spoilerEarlyFree: string[];
  /** CHARACTER_QUOTES: one real line from the game's cutscene, with its own voice, set up and answered by the narrator (src/charquotestep.ts). */
  characterQuotes: boolean;
  characterQuotesLong: number; // CHARACTER_QUOTES_LONG: the most quotes in one long video
  characterQuotesShort: number; // CHARACTER_QUOTES_SHORT: the most quotes in one Short (default 1; a second only when the story fits)
  /**
   * TRAILER_QUOTES (off by default until a preview is checked; built 15 Nov 2026): with CHARACTER_QUOTES on, an official trailer's spoken lines
   * (src/assets/trailerlines.ts) may be quoted like cutscene lines, inside the spoiler window too (a trailer is public),
   * and with GAME_AUDIO_BED a trailer clip whose stretch is mostly speech is heard through its isolated voice.
   */
  trailerQuotes: boolean;
  /**
   * GAME_SPEECH_DIALOGUE (off by default until proven; owner, 20 Nov 2026: the game's characters "talking with" the
   * narrator): with CHARACTER_QUOTES on, quotes become exchanges. Up to 2 in a Short and 12 in a long video; the
   * writer may answer, complete or contradict the narrator and the narrator may give a short verdict back ("He's not
   * wrong."); speakers are named from the dialogue where a story needs them (src/sceneindex/speakerdemand.ts);
   * official trailer lines count as a source (as TRAILER_QUOTES); a room-written Short may take one too; a clip
   * YouTube will not serve is cut from the scene index's own proxy; every clip is heard by Whisper before the voice
   * and dropped unless its words match the line; and the music bed and game bed duck further under the character.
   */
  gameSpeechDialogue: boolean;
  /** GAME_AUDIO_BED (off by default; owner, 12 Nov 2026): the footage's own game sound under the narration, ducked
   * well under the voice, up in the gaps between sentences, silent under a character quote (src/assets/gameaudio.ts). */
  gameAudioBed: boolean;
  gameAudioShare: number; // GAME_AUDIO_SHARE: share of videos that get the bed, split by episode (default 0.5)
  gameAudioUnderLufs: number; // GAME_AUDIO_UNDER_LUFS: the bed's loudness under the voice (default -30; narration is -16)
  gameAudioGapLufs: number; // GAME_AUDIO_GAP_LUFS: the bed's loudness in the gaps between sentences (default -24)
  gameAudioTrailers: boolean; // GAME_AUDIO_TRAILERS: trailer clips' sound too, 8 dB lower (default off: trailer music)
  gameAudioMusicDip: number; // GAME_AUDIO_MUSIC_DIP: the music bed's level where the game sound plays (default 0.6)
  /** GAME_SFX_STEMS (off by default until a listening check and a private test upload; built 20 Nov 2026): with GAME_AUDIO_BED,
   * trailers and picture-only library clips are heard through their game-sound stems, score and voices taken out by
   * Demucs on the PC (src/assets/gamesfx.ts, made by src/tools/gamesfx.ts). */
  gameSfxStems: boolean;
  /** ACE_BEDS (off by default; built 20 Nov 2026): Pulse's own ACE-Step music (src/render/acebeds.ts): era and genre beds
   * the music plan picks from (chiptune for old games, synthwave, orchestral fantasy, documentary tension, upbeat
   * rankings) and the Pulse ident on a Short's opening sting. */
  aceBeds: boolean;
  officialStillFrames: number; // stills-only publishers (Nintendo): frames of their trailer matched to lines; 0 is off
  docSandboxChapters: number; // DOC_SANDBOX_CHAPTERS: a sandbox writes only this many chapters; 0 is all
  docDropRefusedChapter: boolean; // DOC_DROP_REFUSED_CHAPTER: a chapter the writer still refuses after widening its sources is dropped and the documentary goes on, while DOC_MIN_CHAPTERS can still be met and it is not the first (src/editorial/longrescue.ts); on by default
  docMinChapters: number; // DOC_MIN_CHAPTERS: the fewest chapters a documentary goes out with (default 5)
  longPollCandidate: boolean; // LONG_POLL_CANDIDATE: the viewer poll winner joins the weekly ranking's shortlist when it is missing (src/editorial/longrescue.ts); on by default
  longPollFallback: boolean; // LONG_POLL_FALLBACK: a topic refusal that cites the poll is asked again without it, then falls back to the top of the shortlist; on by default
  outputAudit: boolean; // OUTPUT_AUDIT: once a day, each lane's planned slots over the last week against what went public, a warning for any lane under half its plan or no long video for LONG_DROUGHT_DAYS, with the failed attempts grouped by cause (src/outputaudit.ts); on by default
  longDroughtDays: number; // LONG_DROUGHT_DAYS: days without a public long video before the warning (default 7)
  peopleInsets: boolean; // PEOPLE_INSETS: a licensed photo inset of each real person a Short names, on their name, and the tracklist card on a soundtrack story (src/render/people.ts)
  /** MENTION_* (src/render/mentions.ts, src/assets/mentions.ts): a small picture of the exact thing a word names pops
   * up on that word, one setting per kind, all off by default; MENTION_MAX_PER_SHORT caps a Short (a long video adds
   * one a minute). */
  mentionGames: boolean; // MENTION_GAMES: another game's official Steam capsule on its name; compared games side by side
  mentionLogos: boolean; // MENTION_LOGOS: a studio's or publisher's own logo (Wikidata's, on Commons) on its name only
  mentionCharacters: boolean; // MENTION_CHARACTERS: a fictional character's official art from the publisher's site
  mentionRealPlaces: boolean; // MENTION_REALPLACES: a free Commons photo of a real place beside its game version
  mentionPlatforms: boolean; // MENTION_PLATFORMS: a row of Pulse-drawn platform marks when platforms are listed
  mentionReceipts: boolean; // MENTION_RECEIPTS: "Bloomberg reported": the outlet and date, from the story's own sources
  mentionOutlets: boolean; // MENTION_OUTLETS (default on): a news outlet or magazine the story cites (Edge, IGN, Bloomberg) shows its own logo or masthead on its name (Wikidata's, on Commons), cached
  mentionInworld: boolean; // MENTION_INWORLD (default on): an in-game brand, shop, radio station or place the script names ("Scooter Bros") shows its real in-game logo, sign or a frame of it: our own frames first, then official art, then a game wiki's in-game picture; never generated
  mentionMaxPerShort: number; // MENTION_MAX_PER_SHORT: most mention insets in a Short (default 5)
  longPip: boolean; // LONG_PIP (default off): in long videos, a picture-in-picture group on a console, handheld, VR headset, engine, storefront or studio the narration names (the console, its logo and a game's box art; src/assets/pip.ts), standing in for its line's weak card
  shortPip: boolean; // SHORT_PIP (default off): the same groups in Shorts (a Samsung TV and the Samsung logo on "Samsung TVs", a service's logo and a TV running it), on the word, at least 2 s, top of the frame clear of the captions, the hook and any face Apple Vision finds; a strong card is cut short for it, never removed
  shortVivid: boolean; // SHORT_VIVID: a Short's picture under a lighter scrim and vignette, for the clean frame
  /** APPLE_SMART_CROP (Mac mini only, off until switched on): Apple Vision follows the subject so a wide clip's
   * upright crop keeps the action in frame, not the middle third (src/render/smartcrop.ts). */
  appleSmartCrop: boolean;
  /** FACE_TOP_CROP (default on; false turns it off): a smart-cropped clip with a face sits so the head is a third down the frame, not the chest. */
  faceTopCrop: boolean;
  /** APPLE_SUBJECT_LIFT (Mac mini only, off until switched on): Apple Vision's foreground mask cuts the subject out
   * for thumbnails and the Short's opening poster, ahead of the depth model (src/assets/applevision.ts). */
  appleSubjectLift: boolean;
  /** APPLE_HW_ENCODE (Mac mini only, off until switched on): clip cuts and other in-between encodes on the Mac's
   * VideoToolbox encoder (src/lib/videoenc.ts); final masters stay on libx264. */
  appleHwEncode: boolean;
  /** FILL_FRAME (off until switched on): a picture of the wrong shape (a 16:9 still in a Short, a portrait cover in a
   * long video) is extended to fill the frame by FLUX.2 klein on the PC instead of sitting over its blurred copy,
   * labelled "EDGES EXTENDED BY AI" (src/gpuvis/fill.ts). Needs the PC's GPU service at GPUVIS_URL. */
  fillFrame: boolean;
  /** UPSCALE_STILLS (off until switched on): low-resolution stills and pre-2010 games' screenshots enlarged by
   * Real-ESRGAN on the PC, pixel art by whole pixels (src/gpuvis/upscale.ts). Needs GPUVIS_URL. */
  upscaleStills: boolean;
  /** THUMB_CANDIDATES (off until switched on): GPU-made thumbnail candidates (extended and relit art) beside the
   * usual designs, all ranked by the local vision model; the top three become the thumbnail and the Test & compare
   * variants (src/gpuvis/thumbs.ts). */
  thumbCandidates: boolean;
  /** The PC's GPU picture service (src/gpuvis/server.ts); on the Mac the PC's address over the cable. */
  gpuvisUrl: string;
  ytdlpPath: string;
  /**
   * YTDLP_COOKIES_FILE (default empty: off): the cookies of a separate, disposable 18+ Google account (never the
   * Pulse or Orryy channel accounts), exported on the Mac mini by mac/ytcookies.sh, so the game footage fetcher alone
   * can fetch age-restricted uploads signed in (src/lib/ytsignin.ts). Its signed-in calls have their own bot-check
   * pause and, since 25 Nov 2026, a ration (src/lib/ytguard.ts): YT_SIGNED_PER_HOUR (4; YT_SIGNED_HOURLY still read),
   * YT_SIGNED_DAILY (30), YT_SIGNED_MIN_GAP_SECONDS (300) and YT_SIGNED_BG_SHARE (0.3), Shorts first, long videos next,
   * background library building last. YT_ANON_LANE (auto) retires anonymous fetching for YT_ANON_RETIRE_DAYS (14)
   * after two lifts whose first anonymous answer was a bot check; searches go to the Data API (YOUTUBE_API_KEY) within
   * YT_API_SEARCHES_PER_DAY (40; YT_API_SEARCH=off to stop). All read from the environment by the guard. Nothing else
   * uses the cookies except the opt-in switches below, and never on Pulse's own videos.
   */
  ytdlpCookiesFile: string;
  /**
   * SIGNED_CLIPS (default off): a Short's or long video's YouTube clip pull that met an age gate (or the anonymous
   * lane's bot-check pause) is tried once more signed in with YTDLP_COOKIES_FILE (src/lib/child.ts, src/lib/ytsignin.ts
   * signedPull). Read from the environment by the asset modules; mirrored here for the doctor and the docs.
   */
  signedClips: boolean;
  /**
   * YT_SIGNED_CLIP_SHARE (default 0.5): the most of the signed-in hour that background users other than the game
   * fetcher (the light index, the trend feed) may use together (src/lib/ytguard.ts); a Short's or long video's own clip
   * pulls go by priority instead.
   */
  ytSignedClipShare: number;
  /**
   * SIGNED_LIGHT_INDEX (default off): the light index reads an age-gated upload's details and captions again signed in
   * (skip-download only), within YT_SIGNED_CLIP_SHARE (src/sceneindex/light.ts). Read from the environment there.
   */
  signedLightIndex: boolean;
  /**
   * TREND_FEED (default off): every 3 hours the download account's subscriptions feed (YTDLP_COOKIES_FILE, at most 2
   * signed-in calls, metadata only) is read for new gaming uploads, kept as labelled story leads for discovery
   * (src/discovery/trendfeed.ts). TREND_CHANNELS: the channel handles the account should subscribe to
   * (src/tools/trendchannels.ts prints them for the owner); the feed itself is whatever the account subscribes to.
   */
  trendFeed: boolean;
  trendChannels: string[];
  /**
   * AGE_ALARM (default off): every hour one videos.list call (1 quota unit) checks Pulse's uploads from the last 14 days
   * for YouTube's age restriction and sends one Discord line per newly restricted video (src/agealarm.ts). Uses the
   * channel's own API login, never the download account.
   */
  ageAlarm: boolean;
  /** Games the owner plays (and records): long videos about them send them a "record these moments" list. */
  ownerGames: string[];
  captureChecklist: boolean; // send that list on Discord when a long video or documentary covers one of their games
  longRenderIgnoreShortWindows?: boolean; // proofs only (src/tools/gtaguide-proofenv.ts): a sandbox's long render never waits for the live Shorts' windows (LONG_RENDER_IGNORE_SHORT_WINDOWS, off)
  footageLibrary: string; // the owner's own recordings (NVIDIA: Videos\\<Game>\\...); empty = off
  /** GAME_LIBRARY (default on): Shorts pick each sentence's scene and still from the game media library and scene indexes (src/assets/shortlibrary.ts). */
  gameLibrary: boolean;
  /** SHORT_FOOTAGE_GATE (default on): a Short with no moving footage, or no footage to open on, is held when footage of its game exists. */
  shortFootageGate: boolean;
  /** SHORT_FOOTAGE_WAIT (default on): a Short the footage gate would hold while YouTube downloads are paused waits for the
   * pause to lift and gathers again from scratch, once, as a spare for the next empty slot; one already held that way is
   * tried once more after the pause lifts (src/premakerefresh.ts footageWaitPlan). */
  shortFootageWait: boolean;
  /** SHORT_FOOTAGE_WAIT_MAX_HOURS (default 4): a YouTube download pause with more than this left is not waited out; the Short goes out on its stills. */
  shortFootageWaitMaxHours: number;
  pexelsApiKey: string; // licensed stock for the real-world part of picture stories
  /**
   * More picture libraries (src/assets/libraries.ts, press.ts, stock.ts), each screened, licence-recorded and
   * credited like Wikimedia Commons and Pexels. All on by default (owner, 1 Nov 2026):
   *  - libraryPress (LIBRARY_PRESS): publishers' own press and newsroom sites (Xbox Wire, PlayStation Blog, Sony
   *    Interactive, CD PROJEKT RED, the Steam Deck press kit), editorial use, "Image: <Publisher> press" on screen;
   *  - libraryOpenverse (LIBRARY_OPENVERSE): Openverse (Flickr and other archives), CC0 / CC BY / CC BY-SA only;
   *  - libraryPixabay (LIBRARY_PIXABAY): Pixabay video and photos as a second stock library; needs PIXABAY_API_KEY
   *    (free), skipped without it;
   *  - libraryArchive (LIBRARY_ARCHIVE): Internet Archive films whose licence is public domain, CC0 or CC BY.
   */
  libraryPress: boolean;
  libraryOpenverse: boolean;
  libraryPixabay: boolean;
  pixabayApiKey: string;
  libraryArchive: boolean;
  /**
   * New sources (src/sources, 20 Nov 2026), each robots.txt-polite and terms-recorded:
   *  - pressKits (PRESS_KITS, default on): publishers' press kits indexed per game with each asset's terms (only
   *    editorial or press use kept), ranked first among stills and put first in news Shorts' press pictures;
   *  - achievementArt (ACHIEVEMENT_ART, default on): real achievement icons, names and unlock shares on Pulse's own
   *    card; STEAM_API_KEY (optional, free) switches Steam's data to the official Web API schema;
   *  - wikiLeads (WIKI_LEADS, default on): fan wiki trivia, timelines and development notes as story leads, each a
   *    fact candidate only once its cited primary source backs it; the writers get the primary's text, never the wiki.
   */
  pressKits: boolean;
  achievementArt: boolean;
  steamApiKey: string;
  wikiLeads: boolean;
  amazonUkTag: string; // Amazon Associates UK tracking ID
  amazonUsTag: string; // Amazon Associates US tracking ID, when there is one
  amazonMoreTags: {
    ca?: string;
    de?: string;
    fr?: string;
    it?: string;
    es?: string;
    au?: string;
  }; // other national stores
  youtubeChannelId: string; // the only channel the factory may connect to
  /** The twin channel: every Short re-voiced in this language and uploaded to a second channel; "" = off. */
  twinLanguage: string;
  twinChannelId: string; // the second channel's id, checked when it is connected (/connect?account=es)
  twinDelayMinutes: number; // the twin follows the original by this long
  oauthRedirectUri: string; // where Google returns after consent; this PC's own address works for the desktop OAuth client
  musicBed: boolean;
  /** SIGNATURE_MUSIC (default off): each named series opens on its own sting over its own bed, documentaries on
   * the docs set with rises cut to the chapters (src/render/signature.ts, library from src/tools/musiclab). */
  signatureMusic: boolean;
  /** HOOK_TAKES (default 0, off): a Short's hook line is voiced this many extra times on ElevenLabs, the takes
   * scored with the in-context read (energy, clarity by Whisper, pace, breaths, match to the rest) and the best
   * spliced in (src/voice/hooktakes.ts). Only the hook's characters are spent again, and every take is logged. */
  hookTakes: number;
  /** HOOK_TARGET_WPM (default 175): the pace a hook is scored against, as heard (after SHORT_SPEED). */
  hookTargetWpm: number;
  /** 2.5D depth layers for long videos' stills (src/render/parallax.ts). */
  parallax: boolean;
  /** BLENDER_SCENES (default off), BLENDER_SHARE, BLENDER_CAP_MINUTES, BLENDER_URL, BLENDER_WAIT_MINUTES: original 3D
   * clips from the PC's Blender in place of a long video's flat graphics (src/render/blender.ts). */
  blender: BlenderSettings;
  /** Share of Shorts whose wide stills get depth layers, drifted like a camera move (src/render/shortdepth.ts); 0.5 is a fair test, 1 all: SHORT_PARALLAX_SHARE, default 0. */
  shortParallaxShare: number;
  /**
   * The Shorts' sound plan (src/render/untemplate.ts). "v3": today's soundscape, the brand sting at the first and last
   * frame and whooshes, tick and swell between. "sparse": no fixed sting; 0 to 4 effects, each where a card, stamp or
   * scene arrives (about one Short in five plays none); never the same sequence as any of the newest 30 Shorts where a
   * choice exists; the music dips for the voice's own pause before the verdict when it is 0.7 s or more. Applies to
   * the share of Shorts in SHORT_SOUND_SPARSE_SHARE, split by episode and recorded as assets.shortSoundArm:
   * SHORT_SOUND_PLAN, default v3.
   */
  shortSoundPlan: "v3" | "sparse";
  /** Share of Shorts on the sparse sound plan while SHORT_SOUND_PLAN=sparse; 1 all: SHORT_SOUND_SPARSE_SHARE, default 0.5. */
  shortSoundSparseShare: number;
  /**
   * More than one Short layout (src/render/untemplate.ts): three openings (today's headline card, the picture full
   * frame with captions only, the headline (or the thumbnail words) as one uncut lower-third line that leaves after
   * the hook) and two closings (today's return to the headline card, holding on the payoff), chosen so no opening takes
   * more than 40% of the newest 30 Shorts whose shape the test chose (Shorts off the test all open on the card, so the
   * channel as a whole stays mostly card at any share under 1). The cover and custom thumbnail keep today's card. A
   * retry keeps the shape first chosen. Clean-frame Shorts only (one overlay at a time). Applies to the share in
   * SHORT_LAYOUTS_SHARE, recorded as assets.shortShape: SHORT_LAYOUTS (on|off), default off.
   */
  shortLayouts: boolean;
  /** Share of Shorts given a chosen layout while SHORT_LAYOUTS=on; 1 all: SHORT_LAYOUTS_SHARE, default 0.5. */
  shortLayoutsShare: number;
  /**
   * Every Short's first shot lasts at least this many seconds, its frames taken from the second shot so the length
   * and the voice do not move. Today a Short opening on a still cuts after 0.4 s (the 12-frame brand sting over the
   * hero still, src/render/plan.ts STING_FRAMES), a flicker on 30% of Shorts. 1.5 is the recommended value. Its own
   * test, independent of SHORT_LAYOUTS: applies to the share in SHORT_FIRST_SHOT_SHARE, recorded as
   * assets.shortFirstShot: SHORT_FIRST_SHOT_MIN_S, default 0 (off).
   */
  shortFirstShotMinSeconds: number;
  /** Share of Shorts whose first shot is held while SHORT_FIRST_SHOT_MIN_S is above 0; 1 all: SHORT_FIRST_SHOT_SHARE, default 0.5. */
  shortFirstShotShare: number;
  /** The documentary evidence board style (src/evidencestyle.ts; owner, 26 Nov 2026): date cards, typed case cards, red
   * stamps and, for mystery and lore episodes, the stills pinned to a board joined by red string. EVIDENCE_STYLE, default off. */
  evidenceStyle: boolean;
  /** With EVIDENCE_STYLE, the share of eligible episodes in the board arm, split by episode (EVIDENCE_STYLE_SHARE, default 0.5). */
  evidenceStyleShare: number;
  /** The 3D photo orbit (src/render/orbit.ts): the best wide key art of each chapter gets a depth mesh and the
   * camera swings round its subject, about once a chapter (DEPTH_ORBIT, default off until proven). Needs PARALLAX. */
  depthOrbit: boolean;
  /** At most this many stills get the 3D photo maps in one video (DEPTH_ORBIT_MAX, default 16). */
  depthOrbitMax: number;
  /** The depth camera (src/render/depthcam.ts): wide stills filmed as 3D photos on a gentle path timed to the stressed
   * word, with a focus rack, haze on the far depths and the odd light leak, instead of the three-layer drift, in long
   * videos and Shorts; the place behind the subject is painted from the background only (PARALLAX_DEEP, default off
   * until proven). Needs PARALLAX. */
  parallaxDeep: boolean;
  /** At most this many stills a video get the depth camera's maps (PARALLAX_DEEP_MAX, default 40). */
  parallaxDeepMax: number;
  /** A documentary chapter's title breather over a 3D wall of the chapter's own stills (src/render/boldideas.ts;
   * CHAPTER_WALL, default off until proven). */
  chapterWall: boolean;
  /** A line's short stressed phrase set huge behind a layered still's subject, in place of its caption
   * (DEPTH_TYPE, default off until proven). */
  depthType: boolean;
  /** A line comparing two chapters' games shows both games' pictures behind a sliding wipe
   * (COMPARE_WIPE, default off until proven). */
  compareWipe: boolean;
  /** The subject pop-out (src/render/popout.ts): a still's subject steps in front of the title drop and every
   * other chapter opener's title when it fits (SUBJECT_POP, default off until proven). Needs PARALLAX. */
  subjectPop: boolean;
  /** 3D game boxes (src/render/boxart.ts): a ranking entry's box turns in on its card; a documentary's "it came
   * out" sentence turns the game's box in beside the picture (BOX_3D, default off until proven). */
  box3d: boolean;
  /** GTA_KIT (src/render/gtakit.ts, default off until proven): in a GTA story, a line naming a place on the map, a
   * dollar figure with what it is, or two names set against each other gets the gta-components kit's place card, cash
   * readout or head-to-head, in Pulse's style, in Shorts and long videos. Off: nothing changes. */
  gtaKit: boolean;
  /**
   * The long videos' 3D and look craft in Shorts (src/render/shortupgrades.ts, src/shortupgradestep.ts), each on by
   * default but only where its long-video switch is on too, so the long switch stays the one kill switch:
   * SHORT_MAP_PINS (with MAP_PINS), SHORT_GAME_LOOK (GAME_LOOK), SHORT_BLENDER (BLENDER_SCENES), SHORT_BOX_3D
   * (BOX_3D), SHORT_DEPTH_TYPE (DEPTH_TYPE), SHORT_COMPARE_WIPE (COMPARE_WIPE) and SHORT_DEPTH_ORBIT (DEPTH_ORBIT).
   * SHORT_BLENDER_WAIT_MINUTES (default 25) is the most a Short waits for its 3D clip, and SHORT_BLENDER_MARGIN_MINUTES
   * (default 45) the time it keeps before its slot: a Short with no slot (news) never waits for one.
   */
  shortUpgrades: ShortUpgradeSwitches;
  /** AI upscaling of old games' footage and stills (src/assets/upscale.ts): Real-ESRGAN on this machine's GPU at
   * gather time, cached by file hash (UPSCALE, default off until proven; also off where no model files are found). */
  upscale: boolean;
  /** Which model: "anime" (realesr-animevideov3, the default: flat game art), "general" or "x4plus" (UPSCALE_MODEL). */
  upscaleModel: "anime" | "general" | "x4plus";
  /** The folder with the Real-ESRGAN weights (UPSCALE_MODEL_DIR). */
  upscaleModelDir: string;
  /** Only pictures and footage at most this many lines tall are upscaled: never modern HD (UPSCALE_MAX_HEIGHT, default 576). */
  upscaleMaxHeight: number;
  /** Seconds of footage upscaled at most in one video, so it fits the gather budget (UPSCALE_MAX_SECONDS, default 150). */
  upscaleMaxSeconds: number;
  /** Zoom-to-the-detail annotations on long videos' stills (src/assets/annotate.ts). */
  annotate: boolean;
  /** A long video's real-world photos (Commons photos, portraits, sketches) only on the sentence they were picked for,
   *  never as filler; unpinned ones not shown (src/render/longplan.ts realWorldImage). On by default. */
  realPhotosPinnedOnly: boolean;
  /** At most this many stock clips per theme ("office at night", "counting cash") in one video (src/assets/repeats.ts). */
  stockThemeMax: number;
  /** Finished episodes' media is deleted after this many days (src/retention.ts; the DB row stays). */
  mediaKeepDays: number;
  /** Below this much free disk, finished episodes' media goes sooner, oldest first (the Mac's 256 GB SSD). */
  mediaMinFreeGb: number;
  /** ...but never media younger than this many days (a just-published video's files stay for its checks). */
  mediaFloorDays: number;
  /**
   * Footage first for long videos (src/assets/footagefirst.ts): once per video, before the picture top-up, each
   * released game's chapter gathers Creative Commons gameplay until moving footage can fill FOOTAGE_SHARE_TARGET
   * percent of its narration; junk (mods, kids' videos, reactions, remasters, menus) is refused; the planner
   * never repeats a moment within a chapter. On by default (owner, 31 Oct 2026).
   */
  footageFirst: boolean;
  footageShareTarget: number; // percent of a game chapter's narrated time on moving footage
  footageSources: number; // CC BY videos per chapter at most
  footagePullSeconds: number; // seconds downloaded from each
  footageVisionMax: number; // segment frames checked on this PC per chapter at most
  footageFirstMaxMinutes: number; // the whole pass stops starting new chapters after this long; 0 = no limit
  /** Drawn concept sketches for documentary lines nothing filmed can show (src/assets/illustrate.ts); off by default. */
  illustrate: boolean;
  /** The server that draws them with FLUX.2 klein 4B (Apache 2.0): the Mac's sketch service (mac/sketch.sh) by default. */
  illustrateUrl: string;
  /** "klein": the Mac's sketch service (POST /draw); "comfy": ComfyUI with the klein workflow (the PC route). */
  illustrateBackend: "klein" | "comfy";
  /** At most this many sketches per documentary, so a run cannot take all night. */
  illustrateMax: number;
  /** Each sketch's time to queue, draw and download; past it the job is dropped. */
  illustrateTimeoutSeconds: number;
  /** The whole video's drawing time: no sketch starts that could run past it (0 = no limit). */
  illustrateBudgetSeconds: number;
  /** A placeholder PNG instead of the model: dry runs and the trial without the GPU. */
  illustrateStub: boolean;
  /** A few concept sketches of lines with movement brought to life by this PC's own video model (Wan 2.2 TI2V 5B through ComfyUI; src/assets/localvideo.ts); off by default. */
  illustrateVideo: boolean;
  /** The ComfyUI server for those motion clips (the PC's); separate from the sketches' server. */
  illustrateVideoUrl: string;
  /** At most this many AI motion clips per documentary: each holds the GPU about 3 minutes. */
  illustrateVideoMax: number;
  /** Each clip's time to upload, animate and download; past it the job is dropped from ComfyUI's queue. */
  illustrateVideoTimeoutSeconds: number;
  /** A slow-zoom clip of the sketch made by ffmpeg instead of the model: dry runs and tests without the GPU. */
  illustrateVideoStub: boolean;
  /** Sketches animated on screen (drawn on, stop-motion paper, flipbook, light table, cork board; src/render/sketchplan.ts). Off: the static framed print. */
  sketchAnimation: boolean;
  /** A filler visual (kinetic type, diagram, document, drawn scene, silhouettes, in-game reconstruction) for each documentary line still bare or on stock after the top-up (src/assets/fillers.ts). Off: those lines stay on the chapter's footage. */
  fillers: boolean;
  /** Photos and portraits in documentaries arriving as instant prints, tape, pins, trays, screens and more (src/render/photoplan.ts). Off: the static framed print and full-bleed screenshots. */
  photoTreatments: boolean;
  /**
   * The documentary's camera grammar (src/render/camera.ts): pushes and whips through the cut, hand-drawn
   * marks on named details, freeze frames, beat-driven pushes, two-stage Ken Burns, rack focus, a vertigo
   * push, a lens look and a texture flicker on explainers. Since 31 Oct 2026 it covers every long video
   * (documentaries, rankings, weekly recaps; src/longformat.ts). LONG_CAMERA: "all" (default), "off", or a
   * list; the older name DOC_CAMERA is read when LONG_CAMERA is not set.
   */
  longCamera: CameraTechnique[];
  /** A ranking's entries each get a short burst of quicker cuts at their middle, the pace a Short keeps
   * (src/render/structure.ts entryBursts), on top of DOC_CUT_RHYTHM: LONG_ENTRY_PACE, default on. */
  longEntryPace: boolean;
  /** The ranking writer opens on a 5-10 word first line, a Short's hook length, which the signature cold
   * open then shows (src/editorial/longform.ts): LONG_PUNCHY_HOOK, default on. Off: under 15 words, as before. */
  longPunchyHook: boolean;
  /**
   * The rules from the Inspiration study (reports/Inspiration playlist forensics.md; src/editorial/longrules.ts). All
   * off by default; a miss costs at most one revision and is then a style warning.
   * LONG_YOU_PER_1000: the least "you" per 1,000 words in a long video, measured on the script (0: not measured).
   * GUIDE_YOU_PER_1000: the same in a guide, used only when LONG_YOU_PER_1000 is on (default 35).
   */
  longYouPer1000: number;
  guideYouPer1000: number;
  /**
   * DOC_META_GUARD: a chapter that talks about its brief instead of the story ("this excerpt", "shouldn't be recorded")
   * is sent back, and dropped if it still does. The FFXIV documentary of 4 Nov carried one, voiced.
   */
  docMetaGuard: boolean;
  /**
   * DOC_CHAPTER_CHECKPOINT: a documentary keeps its outline and finished chapters on disk, so a restart resumes them
   * instead of writing every chapter again (src/editorial/doccheckpoint.ts). DOC_CHECKPOINT_HOURS: how old one may be.
   */
  docChapterCheckpoint: boolean;
  docCheckpointHours: number;
  /** LONG_SENTENCE_GATE: the mean sentence stays under this many words on rankings and guides (0: not measured). */
  longSentenceGate: number;
  /** LONG_HOOK_YOU_MIN: the least "you" words in a long video's opening, which the whole-video floor cannot see (0: off). */
  longHookYouMin: number;
  /** LONG_HOOK_STACK: the opening stacks the stakes, 3 to this many named surprises, a trust line and a saved promise (0: the older opening). */
  longHookStack: number;
  /** LONG_OPEN_LOOPS_MAX: the most open loops a guide plans; rankings get real ones, up to 3 (0: as before). */
  longOpenLoopsMax: number;
  /**
   * The long-video opening contract (src/editorial/longcontract.ts, top creator gap plan gap 3, 18 Nov 2026: San Andreas
   * kept 63% at 36 s and 32% at 3 minutes; its opening began on "a familiar city can mislead your next purchase"):
   * the first sentence serves the title (no buyer framing unless it's a buyer's guide), the title's question by word 40,
   * one finish line planted before 1:30 and paid in the last 15% (an open loop marked finish_line), at most 90 words
   * before the first chapter (140 with a quoted primary source), a dated source quote in the first 30 s where the
   * sources hold one, chapters handed over by contrast, two honest "I" takes a documentary chapter, and the first two
   * minutes of the edit cut about twice as fast as the body (twoSpeedCap). LONG_OPENING_CONTRACT=off (default), "check"
   * (measure and record on the episode, change nothing) or "fix" (the writers get the rules, a missed opening goes back
   * once and is then accepted with a note, and the edit gets its two speeds). Supersedes LONG_HOOK_STACK's stakes line
   * in "fix". Its judge step is "long.judge" (CODEX_CALLS can route it).
   */
  longOpeningContract: "off" | "check" | "fix";
  /**
   * Rankings and commentary as arguments (src/editorial/argues.ts, gap 4: "Every Mainline GTA Game, Ranked" got 2 views
   * with no "I", equal entries and a title restated on the thumbnail): every ranking entry ends on an "I" verdict, the
   * contested placement and the fight inside 30 s, unequal time (bottom third under 60 s, top three twice the rest),
   * "I" at 20 per 1,000 words and a verdict thumbnail; a run entry with format "claims" is a "claims tested"
   * commentary (verdict by 2:15, three to six numbered claims ruled true, half true or wrong, rumours flagged); and the
   * documentary picker leaves franchise histories alone unless a brief names a thesis, something exclusive and a
   * finish line. LONG_ARGUES=off (default), "check" (record, change nothing) or "fix" (rules to the writers, one
   * send-back each, then accepted with a note; the picker sticks to single stories).
   */
  longArgues: "off" | "check" | "fix";
  /** LOOP_NAME_PAYOFF: a payoff says out loud that it's the promise being kept. */
  loopNamePayoff: boolean;
  /** LONG_VERDICT_STAMPS: confirmed, reported and busted, spoken and stamped in a guide, under the rumour rules. */
  longVerdictStamps: boolean;
  /** LONG_GUIDE_FORMAT: a run entry with format "guide" (src/shortrun.ts) follows the player's journey. Off: it runs as a documentary. */
  longGuideFormat: boolean;
  /** GUIDE_CHAPTER_ACTION: each guide chapter ends in a job for day one. */
  guideChapterAction: boolean;
  /**
   * The weekly guide strand (src/longguide.ts, upgrade queue item 9): GUIDE_WEEKLY turns it on (off by default);
   * GUIDE_WEEKLY_FILE names the plan (guides.json beside package.json when empty). One long guide a week in one fixed
   * title frame, from the owner's own play first, fact-checked against the plan's confirmed facts file.
   */
  guideWeekly: boolean;
  guideWeeklyFile: string;
  /**
   * GTA_GUIDES (upgrade queue item 58, src/gtaguide.ts; off by default): post-launch GTA 6 guide lists take a share of
   * the long slots, GTA_GUIDE_SHARE (default 0.5, decided per slot). GTA_GUIDE_FACTS: the fact files, comma separated
   * (the three guide_facts_gta6*.md beside package.json when empty). Off, the long lane is exactly as before.
   */
  gtaGuides: boolean;
  gtaGuideShare: number;
  gtaGuideFacts: string[];
  /**
   * VERSUS_LONG (src/versus.ts; off by default): a then-vs-now long video (GTA 6 against GTA 5 or Red Dead 2, one system
   * a chapter) takes a share of the long slots, VERSUS_SHARE (default 0.5, decided per slot, before the guide's share),
   * each recorded in the "versus" arm against the long rankings. A pair made in the last 30 days is not made again, so
   * with every pair made the slot goes on to the guide or the ranking. Off, the long lane is exactly as before.
   * Pace: two pairs, each once in 30 days, so the 6-a-side verdict (src/tools/versus-results.ts) takes about three
   * months; more pairs (a kind in VERSUS_KINDS and its baseline facts) make it faster.
   */
  versusLong: boolean;
  versusShare: number;
  /** GUIDE_OWN_FIRST: a weekly guide's chapters ask the owner's recordings for every footage target, not half. */
  guideOwnFirst: boolean;
  /**
   * Full game retrospectives (src/retrospective.ts, upgrade queue item 26), 40 to 90 minutes, from a plan file
   * (RETRO_FILE; retros.json beside package.json when empty). RETRO_ENABLED turns the strand on (off by default) and
   * each game in the plan has its own "on". A game runs only after its spoiler window and once its full-story movie
   * is filed in the scene index: RETRO_MIN_INDEXED of it indexed, at least RETRO_MIN_HEARD heard lines.
   */
  retroEnabled: boolean;
  retroFile: string;
  retroMinIndexed: number;
  retroMinHeard: number;
  /** Character quotes: the most per story or best-moments chapter, per other chapter, and in the whole video. */
  retroQuotesStory: number;
  retroQuotesOther: number;
  retroQuotesMax: number;
  /**
   * A chapter's publisher footage: the per-Short cap (PUBLISHER_FOOTAGE_SECONDS, a one-minute Short) scaled to the
   * chapter's length times RETRO_FOOTAGE_SCALE, at most RETRO_CHAPTER_FOOTAGE_MAX seconds a chapter.
   */
  retroFootageScale: number;
  retroChapterFootageMax: number;
  /** RETRO_OWN_FIRST: the owner's recordings are asked for every footage target of a retrospective's chapters. */
  retroOwnFirst: boolean;
  /** RETRO_SANDBOX_CHAPTERS: a sandbox writes only these ("1,story:1": chapter numbers or a section's k-th). */
  retroSandboxChapters: string;
  /**
   * Moving footage in long videos (owner, 12 Nov 2026: "nearly all moving footage from start to finish"). Each is off
   * by default and measured in a sandbox first:
   * - LONG_INWORLD_TEXT: a long video's clips of the game's own footage keep in-world text (signs, HUD, the game's
   *   subtitles); only text that is not from the game is refused (src/assets/cliptext.ts overlayWords): channel and
   *   uploader marks, links, burned-in uploader captions, a fixed caption at the frame's edge.
   * - LONG_WATERMARK_CROP: a clip refused for a small fixed corner mark is cut again cropped away from that corner when
   *   the crop keeps at least LONG_WATERMARK_CROP_KEEP of the picture (src/assets/cutscenes.ts overlayCornerCrop).
   * - RETRO_REMASTER_FOOTAGE: a retrospective's reception and legacy chapters may show remaster or Definitive Edition
   *   footage, credited as such on screen; story chapters never do.
   * - LONG_MOVING_FIRST: the long planner shows any unplayed clip of the chapter before a still, and a still with
   *   footage still to come stays up LONG_ACCENT_STILL_SECONDS at most (src/render/longplan.ts).
   */
  longInWorldText: boolean;
  longWatermarkCrop: boolean;
  longWatermarkCropKeep: number;
  retroRemasterFootage: boolean;
  longMovingFirst: boolean;
  longAccentStillSeconds: number;
  /**
   * LONG_INDEX_FIRST: a long video's chapter whose game has a scene index gathers from the game's own movie (the
   * index's upload) before trailers and generic gameplay, so its footage allowance goes to the game's own scenes
   * first; later trailer and gameplay clips are trimmed to what the allowance leaves (src/pipeline.ts gatherMedia).
   */
  longIndexFirst: boolean;
  /**
   * LONG_LINE_GAMES (5 Dec 2026, default off): a long video's line about another game gathers that game's footage for its
   * sentence. Keep off until the planner bars a clip of another game from the chapter's other lines (src/render/longplan.ts
   * entryClips takes every clip of the chapter as filler today).
   */
  longLineGames: boolean;
  /**
   * LONG_SHOWS_SAID_MIN (5 Dec 2026, 0 = off): the least share of a long video's checked lines whose picture shows what
   * the line says (src/qa/showssaid.ts); below it the release decision holds the video for re-sourcing.
   */
  longShowsSaidMin: number;
  /**
   * LONG_EXACT_SHOTS (5 Dec 2026, default off): before a long ranking is planned, each line's brief is looked up in its
   * game's scene index and the moment is cut from a local whole copy (src/assets/exactshots.ts), then plays over its
   * whole sentence. No request is made: games with no index or no local copy keep today's pictures.
   */
  longExactShots: boolean;
  /**
   * SHORT_EXACT_SHOTS (9 Dec 2026, default off): a Short's line naming a specific mechanic, place or scene plays that
   * moment from its game's scene index (sure matches only), cut from a local copy and checked, over its own words.
   */
  shortExactShots: boolean;
  /**
   * LONG_CLIP_REMAINDERS: a clip used for a shorter slot is not spent: the long planner may play its unseen
   * remainder later from where the first shot stopped (a per-shot source offset, src/render/longplan.ts).
   */
  longClipRemainders: boolean;
  /**
   * LONG_CHAPTER_FOOTAGE: every long video's chapters each get their own publisher footage allowance, as a
   * retrospective's do (src/retrostep.ts longChapterFootageCaps, RETRO_FOOTAGE_SCALE, RETRO_CHAPTER_FOOTAGE_MAX), in
   * place of one per-Short allowance for the whole video. A rights dial: the owner's call.
   */
  longChapterFootage: boolean;
  /**
   * The Shorts-to-long funnel test (src/funnel.ts, upgrade queue item 18): FUNNEL_TEST turns it on (off by default).
   * Each weekly guide gets FUNNEL_SHORTS Shorts cut from it, one a day in the cutdown slot within FUNNEL_DAYS of its
   * release; FUNNEL_SHARE of them (by episode id) say and show the link in their last 5 seconds and get the related
   * link, the rest are the control. With it on, the related-video routine links only Shorts cut from a long video
   * and lists the other Shorts it linked before (FUNNEL_CLEAR_DAYS back) for their link to be removed.
   */
  funnelTest: boolean;
  funnelShare: number;
  funnelShorts: number;
  funnelDays: number;
  funnelClearDays: number;
  /** LONG_SAME_PICTURE_MAX_SECONDS: no one still for more than this in any minute (src/render/picturecap.ts; 0: off). */
  longSamePictureMaxSeconds: number;
  /**
   * LONG_STILL_MAX_SHOWS (25 Nov 2026, the Mass Effect ranking: one IGDB screenshot shown 11 times for 52 s, because the
   * same picture downloaded into two folders counted as two): a hard cap on how many times one picture (by its source,
   * src/render/stillcap.ts pictureKey) is put on screen in a long video. Past it a line gets unplayed footage, then one
   * more showing on the depth camera of a picture not seen for a minute, and only then (counted) a repeat. 0: off, the
   * plan as before. Default 2.
   */
  longStillMaxShows: number;
  /**
   * LONG_MIN_MOVING_SHARE (25 Nov 2026: the same video was 0.6% moving footage): the share of every chapter that should
   * be moving footage where footage exists, 0-1. Each ranking entry asks its Steam trailers for that many seconds of
   * clean moments on top of the ones matched to its sentences, and the planner plays a chapter's unplayed footage
   * before any still (as LONG_MOVING_FIRST does). 0: off. Default 0.5.
   */
  longMinMovingShare: number;
  /**
   * LONG_ENTRY_CLIP_TARGETS: how many of a ranking entry's sentences ask the trailers for their own moment (was 6, the
   * first six; the rest only ever got stills). Default 24.
   */
  longEntryClipTargets: number;
  /**
   * LONG_HARVEST_FACTOR (4 Dec 2026, owner: long videos need "almost all moving footage constantly"): each long chapter
   * (a ranking entry or a documentary chapter) cuts its trailers end to end until it has its narration's length times
   * this in footage, in cuts of up to LONG_HARVEST_CLIP_SECONDS (src/assets/clipscore.ts Harvest). 0: off, the old
   * fill (LONG_MIN_MOVING_SHARE). Default 1.3.
   */
  longHarvestFactor: number;
  longHarvestClipSeconds: number;
  /**
   * LONG_MOVING_FILL: after the long plan is built, every still or plain-plate shot in a chapter that still has unseen
   * footage of its own game is played as that footage instead (unplayed clips first, then the unseen rest of a clip),
   * by the planner's own rules for loose footage; a picture matched to the line, a named character, a face, a real
   * photo or a sketch stays as a brief accent, and a chapter's opener, the last shot and lines naming a person or
   * another game are left alone (src/render/movingfill.ts). Default on.
   */
  longMovingFill: boolean;
  /**
   * LONG_MOVING_MIN: a long video whose planned moving share is under this goes back to gather more footage for its
   * thinnest chapters (at most LONG_MOVING_ROUNDS rounds), then renders whatever it has, said in the log and the
   * "moving_gate" event; 0: no gate. Default 0.6, to rise to 0.8 once proven.
   */
  longMovingMin: number;
  longMovingRounds: number;
  /**
   * LONG_FOOTAGE_PRECHECK (11 Dec 2026, src/assets/footagecheck.ts): a long ranking's games are checked for moving
   * footage that can be had now without a YouTube request (Steam and store trailers, whole local copies, the owner's
   * recordings, archive.org longplays) as soon as its plan names them, and every long video is checked again before
   * it waits for the narrator; a topic projected under LONG_MOVING_MIN, or with more than LONG_FOOTAGE_BARE_MAX of its
   * entries bare, is dropped there (slot released, "long topic skipped: not enough footage") and left off the long
   * pick for LONG_FOOTAGE_SKIP_DAYS. True when LONG_FOOTAGE_PRECHECK is "true" or "log" (see longFootagePrecheckMode).
   */
  longFootagePrecheck: boolean;
  /**
   * LONG_FOOTAGE_PRECHECK: "drop" (true: a video short of footage is dropped before the voice, the skip lists and the
   * per-slot cap act), "log" (the default: measured once before the voice and recorded with would_drop, never dropped,
   * no note, no skip list) or "off" (false). Log by default since 11 Dec 2026: the projection could not yet tell the
   * videos that failed from the ones that went out (FFXIV published at 5.8%, Cyberpunk failed at 32%).
   */
  longFootagePrecheckMode: "drop" | "log" | "off";
  longFootageBareMax: number;
  longFootageSkipDays: number;
  /**
   * ARCHIVE_LONGPLAYS (11 Dec 2026, src/assets/archivelongplay.ts): a long video's game chapters take moving footage
   * from the game's longplay on archive.org (World of Longplays and the like), matched strictly to the game and its
   * original platform, cut over HTTP and cached (ARCHIVE_LONGPLAY_DIR; the Mac's external drive beside the YouTube
   * library when writable, at most ARCHIVE_LONGPLAY_MAX_GB), through the same clip checks as licensed gameplay.
   * ARCHIVE_LONGPLAY_WINDOWS windows of ARCHIVE_LONGPLAY_WINDOW_SECONDS per chapter. Default on.
   */
  archiveLongplays: boolean;
  archiveLongplayDir: string;
  archiveLongplayMaxGb: number;
  archiveLongplayWindows: number;
  archiveLongplayWindowSeconds: number;
  /**
   * ARCHIVE_LONGPLAY_LICENSED_ONLY: only longplays whose uploader gave a public domain, CC0, CC BY or CC BY-SA licence
   * (default false: most World of Longplays items state none; the clips are muted and credited to their uploader).
   * Kept false on purpose: the owner's standing rule is to dial footage back only once a claim actually appears.
   */
  archiveLongplayLicensedOnly: boolean;
  /**
   * LONG_FOOTAGE_PRECHECK_MIN: the projected moving share a long video must reach to be written and voiced (0-1,
   * default 0.5). Apart from the render's LONG_MOVING_MIN on purpose (review, 11 Dec 2026): the precheck only stops the
   * videos that would die on the empty slate, while the render's moving gate stays as strict as it is set.
   */
  longFootagePrecheckMin: number;
  /**
   * STEAM_EDITIONS: a ranking entry may take a later Steam edition of the same game (a Legendary, Deluxe or "(2010)
   * Edition", a remaster or a collection that contains it) where the year rule used to refuse any page more than a
   * year off: Mass Effect 1, 2, 3 and Andromeda all lost their Steam trailers and screenshots to it. Remakes and
   * reboots are still refused (src/assets/steamedition.ts). Default on.
   */
  steamEditions: boolean;
  /** LONG_TOPUP_STEAM: a long video's thin chapter is topped up with Steam screenshots too (src/assets/steamtopup.ts). */
  longTopupSteam?: boolean;
  /**
   * STEAM_LOOKUP_RETRY: seconds to wait before asking Steam's store again when it refuses (403, 429, a server fault),
   * e.g. "20,60". Without it a refusal read as "not on Steam" and the game lost its trailers and screenshots
   * (Half-Life 2 chapter, 4 Dec 2026, a long video stopped on the empty slate). Also finds the pages Steam's search
   * no longer lists (the Half-Life 2 episodes). Empty (the default): off.
   */
  steamLookupRetry?: number[];
  /**
   * STORE_TRAILERS: official trailers straight from the platform stores' own public product data and CDNs (Microsoft
   * Store, PlayStation, Epic Games Store, Nintendo eShop), for games not on Steam or short of Steam footage, after the
   * game library and before any YouTube search (src/assets/storetrailers.ts). Polite by construction: robots.txt, an
   * honest User-Agent, 1.5 s or more between requests per host, everything cached, a day's stop on a 403 or 429.
   * Counted under PUBLISHER_FOOTAGE_SECONDS. Default off.
   */
  storeTrailers: boolean;
  /** STORE_TRAILERS_STORES: which stores, in order (comma list of playstation, xbox, epic, nintendo). Default all four. */
  storeTrailersStores: string[];
  /** STORE_TRAILERS_MIN_FREE_GB: no store trailer is downloaded while the data disk has less free than this. Default 20. */
  storeTrailersMinFreeGb: number;
  /**
   * LONG_NAMED_ART: a ranking sentence that names a character (the writer's `person`, or a name in its keywords)
   * gets that character's official IGDB picture, only when IGDB lists them in a game of the series, pinned to that
   * sentence and opening it (src/assets/namedart.ts). Default on.
   */
  longNamedArt: boolean;
  /** LONG_NAMED_ART_MAX: named pictures fetched per entry at most. */
  longNamedArtMax: number;
  /**
   * LONG_THIN_CARD_SHARE: a chapter whose footage and pictures cannot give its sentences a picture each under
   * LONG_STILL_MAX_SHOWS takes graphics cards up to this share of its lines, before any repeat (src/assets/fillers.ts
   * thinChapter). 0: off. Default 0.6.
   */
  longThinCardShare: number;
  /** LONG_CARD_SHARE: fillers may also take lines with a still of their own until this share of sentences carries a card, 0-1 (0: off). */
  longCardShare: number;
  /** LONG_STILL_XFADE_FRAMES: a long video's dissolve between stills, in frames: a test dial only (9: as today, 0: hard cuts). */
  longStillXfadeFrames: number;
  /** LONG_MIN_WPM: a test dial only: rankings slower than this are sped up, documentaries never (0: off). */
  longMinWpm: number;
  /**
   * A documentary's sound craft (src/render/soundfx.ts, 31 Oct 2026), each part on by default: SOUND_JL_CUTS
   * (a clip's game sound leads or trails its picture), SOUND_GAME_POCKETS (game sound up in long pauses),
   * SOUND_FOLEY (treatments and devices make their own small sounds), SOUND_RISERS (a riser into each
   * reveal beat), SOUND_CHAPTER_BUTTONS (a soft final hit on each chapter's last word), SOUND_PHRASE_EDITS
   * (bed changes on the bar line), SOUND_VOICE_POCKET (the music dips at 2-4 kHz under speech) and
   * SOUND_VOICE_FX (telephone band on message quotes, reverb swell on reveal lines). Off: the old mix.
   */
  soundCraft: SoundCraft;
  dryRun: boolean;
  maxAttempts: number;
  remotionConcurrency: number;
  remotionGl: RemotionGl;
  /** Render speed and resume (src/render/renderspeed.ts, 14 Nov 2026): every part off by default. */
  renderSpeed: RenderSpeed;
  browserExecutable: string;
}

/** A share setting: a number clamped to 0-1; empty or not a number, the default. */
function shareOf(raw: string, fallback: number): number {
  const n = Number(raw.trim());
  return raw.trim() === "" || !Number.isFinite(n) ? fallback : Math.min(1, Math.max(0, n));
}

export function loadConfig(): Config {
  const approvalMode = str("APPROVAL_MODE", "timeout") as ApprovalMode;
  if (!["manual", "timeout", "auto"].includes(approvalMode)) {
    throw new Error(
      `APPROVAL_MODE must be manual, timeout or auto, got "${approvalMode}"`,
    );
  }
  if (
    !VOICE_PROVIDERS.includes(str("VOICE_PROVIDER", "auto") as VoiceProvider)
  ) {
    throw new Error(
      `VOICE_PROVIDER must be one of ${VOICE_PROVIDERS.join(", ")}`,
    );
  }
  const youtubePrivacy = str("YOUTUBE_PRIVACY", "public") as PrivacyStatus;
  if (!["public", "unlisted", "private"].includes(youtubePrivacy)) {
    throw new Error(
      `YOUTUBE_PRIVACY must be public, unlisted or private, got "${youtubePrivacy}"`,
    );
  }
  const remotionGl = str("REMOTION_GL", "swangle") as RemotionGl;
  if (!REMOTION_GLS.includes(remotionGl))
    throw new Error(
      `REMOTION_GL must be one of ${REMOTION_GLS.join(", ")}, got "${remotionGl}"`,
    );
  const railwayDomain = str("RAILWAY_PUBLIC_DOMAIN");
  // Logins saved by the factory's own connect pages sit beside the TikTok token, outside the repo.
  // A PC path copied to the Mac (D:/pulse-data/tokens/...) means the same file in data/tokens there.
  const tiktokTokenPath = relocatedFile(
    str("TIKTOK_TOKEN_PATH"),
    process.platform,
    path.resolve(str("DATA_DIR", "./data"), "tokens"),
  );
  const tokenDir = tiktokTokenPath
    ? path.dirname(tiktokTokenPath)
    : path.resolve(str("DATA_DIR", "./data"), "tokens");
  const cfg: Config = {
    port: int("PORT", 8080),
    publicUrl: str(
      "PUBLIC_URL",
      railwayDomain ? `https://${railwayDomain}` : "http://localhost:8080",
    ).replace(/\/$/, ""),
    siteUrl: str("SITE_URL").replace(/\/$/, ""),
    dataDir: path.resolve(str("DATA_DIR", "./data")),
    databaseUrl: str("DATABASE_URL"),
    appSecret: str("APP_SECRET"),
    adminToken: str("ADMIN_TOKEN"),

    anthropicModel: str("CLAUDE_MODEL", "claude-opus-5-5"),
    claudeModelMid: str("CLAUDE_MODEL_MID", "claude-sonnet-5-5"),
    claudeModelLow: str("CLAUDE_MODEL_LOW", "claude-haiku-5-5"),
    codexLlm: bool("CODEX_LLM", false),
    codexCalls: str("CODEX_CALLS", "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
    codexVision: bool("CODEX_VISION", false),
    codexGrammarFallback: bool("CODEX_GRAMMAR_FALLBACK", true),
    factRepair: bool("FACT_REPAIR", true),
    letterWatchNames: bool("LETTER_WATCH_NAMES", true),
    longFactDiscipline: bool("LONG_FACT_DISCIPLINE", false),
    docFactDiscipline: bool("DOC_FACT_DISCIPLINE", true),
    docFactCutPercent: Math.min(40, Math.max(0, int("DOC_FACT_CUT_PERCENT", 20))),
    visionPaidFallback: bool("VISION_PAID_FALLBACK", false),
    codexTimeoutMinutes: int("CODEX_TIMEOUT_MINUTES", 20),
    codexShortTimeoutMinutes: int("CODEX_SHORT_TIMEOUT_MINUTES", 12),
    codexPython: str("CODEX_PYTHON", defaultCodexPython(process.platform)),
    codexRunnerDir: str(
      "CODEX_RUNNER_DIR",
      defaultCodexRunnerDir(process.platform, os.homedir()),
    ),
    claudeViaMax: bool("CLAUDE_VIA_MAX", false),
    maxWeekCapPercent: int("MAX_WEEK_CAP_PERCENT", 60),
    apiCycleUsd: dollars("API_CYCLE_USD"),
    apiReserveUsd: dollars("API_RESERVE_USD"),
    apiSpendDir: str("API_SPEND_DIR", ""),
    maxForCodexSites: bool("MAX_FOR_CODEX_SITES", false),
    maxTimeoutMinutes: Math.max(1, int("MAX_TIMEOUT_MINUTES", 15)),
    maxConcurrency: Math.max(1, int("MAX_CONCURRENCY", 2)),
    claudeBin: str(
      "CLAUDE_BIN",
      process.platform === "darwin" ? "/opt/homebrew/bin/claude" : "claude",
    ),
    maxUsageUrl: str(
      "MAX_USAGE_URL",
      process.env.GAMELIB_REMOTE?.trim()
        ? `${process.env.GAMELIB_REMOTE.trim().replace(/\/$/, "")}/claude-budget`
        : "",
    ),
    voiceProvider: str("VOICE_PROVIDER", "auto") as VoiceProvider,
    localTtsUrl: str("LOCAL_TTS_URL", "http://127.0.0.1:8765").replace(
      /\/$/,
      "",
    ),
    localVoiceId: str("LOCAL_TTS_VOICE_ID", "TX3LPaxmHKxFdv7VOQHJ"),
    localSpeakingRate: Number(str("LOCAL_TTS_SPEAKING_RATE", "1.0")),
    // The PC's start.bat means nothing on the Mac, which reaches the PC's Liam over the LAN instead.
    localTtsStart: usablePath(str("LOCAL_TTS_START"), process.platform),
    syntheticMedia: bool("SYNTHETIC_MEDIA_DISCLOSURE", true),
    elevenLabsApiKey: str("ELEVENLABS_API_KEY"),
    elevenLabsVoiceId: str("ELEVENLABS_VOICE_ID", "TX3LPaxmHKxFdv7VOQHJ"),
    elevenLabsModel: str("ELEVENLABS_MODEL", "eleven_multilingual_v2"),
    // "id:Name,id:Name,..."; names are for the Discord card and the analytics join.
    voicePool: str("ELEVENLABS_VOICE_POOL")
      .split(",")
      .map((v) => v.trim())
      .filter(Boolean)
      .map((v) => {
        const [id, ...name] = v.split(":");
        return { id: id!.trim(), name: name.join(":").trim() || id!.trim() };
      }),
    voiceRotation: Math.max(1, int("VOICE_ROTATION", 2)),

    discordWebhookUrl: str("DISCORD_WEBHOOK_URL"),
    discordTiktokWebhookUrl: str("DISCORD_TIKTOK_WEBHOOK_URL"),
    healthcheckPingUrl: str("HEALTHCHECK_PING_URL"),

    legacyTokenDir: str("PULSE_TOKEN_DIR"),
    googleClientId: str("GOOGLE_CLIENT_ID", str("YOUTUBE_CLIENT_ID")),
    googleClientSecret: str(
      "GOOGLE_CLIENT_SECRET",
      str("YOUTUBE_CLIENT_SECRET"),
    ),
    youtubeRefreshToken: str("YOUTUBE_REFRESH_TOKEN"),
    youtubePrivacy,
    youtubeVetoMinutes: int("YOUTUBE_VETO_MINUTES", 0),

    dailyTarget: int("SHORTS_PER_DAY", int("DAILY_TARGET", 3)),
    timezone: str("TIMEZONE", "Europe/London"),
    newsSlots: newsSlotsFor(
      str("NEWS_SLOTS", "13:00,17:00,22:00")
      .split(",")
      .map((t) => t.trim())
      .filter((t) => /^\d\d:\d\d$/.test(t))
      .sort(),
      bool("NEWS_LATE_SLOT_ENABLED", true),
    ),
    slotLeadMinutes: int("SLOT_LEAD_MINUTES", 75),
    slotGraceMinutes: int("SLOT_GRACE_MINUTES", 30),
    maxProducing: int("MAX_PRODUCING", 2),
    whySlotSeat: bool("WHY_SLOT_SEAT", true),
    sameStoryGuard: bool("SAME_STORY_GUARD", true),
    longReslot: bool("LONG_RESLOT", true),
    longReslotGraceHours: int("LONG_RESLOT_GRACE_HOURS", 3),
    minUploadGapMinutes: int("MIN_UPLOAD_GAP_MINUTES", 60),
    discoverMinutes: int("DISCOVER_MINUTES", 3),
    breakingEnabled: bool("BREAKING_ENABLED", true),
    // One a day (owner, 1 Nov 2026); a second only at BREAKING_BIG_SCORE or above.
    breakingPerDay: int("BREAKING_PER_DAY", 1),
    breakingScoreMin: int("BREAKING_SCORE_MIN", 75),
    breakingMaxAgeMinutes: int("BREAKING_MAX_AGE_MINUTES", 90),
    breakingCooldownHours: int("BREAKING_COOLDOWN_HOURS", 2),
    sprintExtra: int("SPRINT_EXTRA", 3),
    sprintScoreMin: int("SPRINT_SCORE_MIN", 60),
    breakingApprovalMinutes: int("BREAKING_APPROVAL_MINUTES", 20),
    breakingWindow: str("BREAKING_WINDOW", "07:00-03:00"),
    quotaUnitsPerDay: int("QUOTA_UNITS_PER_DAY", 10000),
    uploadCallsPerDay: int("UPLOAD_CALLS_PER_DAY", 100),
    searchCallsPerDay: int("SEARCH_CALLS_PER_DAY", 100),
    evergreenEnabled: bool("EVERGREEN_ENABLED", true),
    evergreenDays: str("EVERGREEN_DAYS", "tue,sat")
      .toLowerCase()
      .split(",")
      .map((d) => d.trim().slice(0, 3))
      .filter(Boolean),
    evergreenSlot: str("EVERGREEN_SLOT", "20:00"),
    focusTopic: str("FOCUS_TOPIC", ""),
    focusUntil: str("FOCUS_UNTIL", ""),
    focusNote: str("FOCUS_NOTE", ""),
    calendarFile: str("CALENDAR_FILE", "calendar.md"),
    searchGapsFile: str("SEARCH_GAPS_FILE", "search_gaps.md"),
    deskVoiceId: str("DESK_VOICE_ID", ""),
    deskVoiceName: str("DESK_VOICE_NAME", "Alice"),
    deskShare: Math.max(0, Math.min(1, Number(str("DESK_SHARE", "0.5")))),
    narratorTestVoiceId: str("NARRATOR_TEST_VOICE_ID", ""),
    narratorTestVoiceName: str("NARRATOR_TEST_VOICE_NAME", "Alice"),
    narratorTestShare: Math.max(
      0,
      Math.min(1, Number(str("NARRATOR_TEST_SHARE", "0.5"))),
    ),
    shortSuiteShare: Math.max(
      0,
      Math.min(1, Number(str("SHORT_SUITE_SHARE", "0.5"))),
    ),
    mascotShare: Math.max(0, Math.min(1, Number(str("MASCOT_SHARE", "0")))),
    captionPhrases: bool("CAPTION_PHRASES", false),
    experimentVerdictDate: str("EXPERIMENT_VERDICT_DATE", "2026-11-08"),
    growthTests: bool("GROWTH_TESTS", true),
    shortsPerDayMax: Math.max(0, int("SHORTS_PER_DAY_MAX", 0)),
    shortMediaRichTarget: Math.max(
      0,
      Math.min(1, Number(str("SHORT_MEDIA_RICH_TARGET", "0.85")) || 0.85),
    ),
    narratorName: str("NARRATOR_NAME", "Liam"),
    focusMatch: str("FOCUS_MATCH", ""),
    focusPlaylist: str("FOCUS_PLAYLIST", ""),
    waveFrom: str("LAUNCH_WAVE_FROM", ""),
    waveTo: str("LAUNCH_WAVE_TO", ""),
    whyEnabled: bool("WHY_ENABLED", true),
    whyDays: str("WHY_DAYS", "mon,tue,wed,thu,fri,sat,sun")
      .toLowerCase()
      .split(",")
      .map((d) => d.trim().slice(0, 3))
      .filter(Boolean),
    // Story-first mix (owner, 1 Nov 2026): two Why Shorts a day by default. WHY_SLOTS wins; an older
    // WHY_SLOT alone still means that one slot.
    whySlot: whySlotsFrom(str("WHY_SLOTS"), str("WHY_SLOT"))[0]!,
    whySlots: whySlotsFrom(str("WHY_SLOTS"), str("WHY_SLOT")),
    whyFreshDays: Math.max(0, int("WHY_FRESH_DAYS", 14)),
    whyAnswerCheck: bool("WHY_ANSWER_CHECK", true),
    whyPassFallback: bool("WHY_PASS_FALLBACK", true),
    shortFactRepair: bool("SHORT_FACT_REPAIR", true),
    whySerialEnabled: bool("WHY_SERIAL_ENABLED", false),
    whyTargetSeconds: parseBand(str("WHY_TARGET_SECONDS", "45-60")),
    whyLengthAb: bool("WHY_LENGTH_AB", false),
    whyHomeShare: Math.min(1, Math.max(0, Number(str("WHY_HOME_SHARE", "0")) || 0)),
    whyHomeFranchises: parseHomeFranchises(
      str("WHY_HOME_FRANCHISES", "Grand Theft Auto|Resident Evil"),
    ),
    callbackShorts: bool("CALLBACK_SHORTS", false),
    callbackSlot: str("CALLBACK_SLOT", "12:00").trim(),
    callbackDays: str("CALLBACK_DAYS", "mon,tue,wed,thu,fri,sat,sun")
      .toLowerCase()
      .split(",")
      .map((d) => d.trim().slice(0, 3))
      .filter(Boolean),
    callbackFile: str("CALLBACK_FILE", ""),
    seriesGtaFileEnabled: bool("SERIES_GTA_FILE_ENABLED", false),
    seriesGtaFileSlot: str("SERIES_GTA_FILE_SLOT", "18:30"),
    seriesGtaFileRunFile: str("SERIES_GTA_FILE_RUN_FILE", ""),
    gtaDaily: bool("GTA_DAILY", false),
    gtaDailyStart: str("GTA_DAILY_START", "2026-11-19"),
    gtaDailySlot: str("GTA_DAILY_SLOT", "21:00"),
    gtaDailyDays: Math.max(1, int("GTA_DAILY_DAYS", 28)),
    challenge: {
      enabled: bool("CHALLENGE_SERIES", false),
      quietDays: Math.max(1, int("CHALLENGE_END_DAYS", 7)),
      ideasFile: str("CHALLENGE_IDEAS_FILE", ""),
    },
    premiereDocs: bool("PREMIERE_DOCS", false),
    storyRecap: {
      enabled: bool("STORY_RECAP", false),
      minHours: Math.max(1, int("STORY_RECAP_MIN_HOURS", 15)),
      minLines: Math.max(0, int("STORY_RECAP_MIN_LINES", 400)),
      needEnd: bool("STORY_RECAP_NEED_END", true),
    },
    shortLengths: parseShortLengths(str("SHORT_LENGTHS", "")),
    instagramMaxSeconds: Math.max(0, int("INSTAGRAM_MAX_SECONDS", 0)),
    breakingBigScore: Math.max(0, int("BREAKING_BIG_SCORE", 95)),
    bigStoryMode: (["off", "report", "make"] as const).find(
      (m) => m === str("BIG_STORY_MODE", "report"),
    ) ?? "report",
    bigStorySize: Math.max(1, int("BIG_STORY_SIZE", 70)),
    bigStoryHuge: Math.max(1, int("BIG_STORY_HUGE", 90)),
    bigStoryMaxAgeHours: Math.max(1, int("BIG_STORY_MAX_AGE_HOURS", 36)),
    bigStoryPerDay: Math.max(0, int("BIG_STORY_PER_DAY", 3)),
    bigStoryBumps: str("BIG_STORY_BUMPS", "deals,spare,evergreen,why")
      .split(",")
      .map((x) => x.trim())
      .filter(Boolean),
    bigStoryRetryHours: Math.max(0, int("BIG_STORY_RETRY_HOURS", 6)),
    dailyTargetShortsOnly: bool("DAILY_TARGET_SHORTS_ONLY", true),
    launchCalendarFile: str("LAUNCH_CALENDAR_FILE", ""),
    chatterSources: str("CHATTER_SOURCES", "")
      .split(",")
      .map((x) => x.trim())
      .filter(Boolean),
    claudeMonthlyCredit: Math.max(0, Number(str("CLAUDE_MONTHLY_CREDIT", "100")) || 0),
    claudeCreditRenewDay: Math.max(1, int("CLAUDE_CREDIT_RENEW_DAY", 1)),
    claudeCreditWarnDays: Math.max(1, int("CLAUDE_CREDIT_WARN_DAYS", 10)),
    demandCheck: bool("DEMAND_CHECK", true),
    demandMinViews: Math.max(0, int("DEMAND_MIN_VIEWS", 20000)),
    demandLookups: Math.max(0, int("DEMAND_LOOKUPS", 12)),
    // 21 since 26 Nov 2026: readings are fresh for DEMAND_CACHE_DAYS (7), so the older stand-in covers days 7 to 21.
    demandStaleDays: Math.max(0, int("DEMAND_STALE_DAYS", 21)),
    demandCacheDays: Math.max(1, int("DEMAND_CACHE_DAYS", 7)),
    demandApiPerDay: Math.max(0, int("DEMAND_API_PER_DAY", 8)),
    repeatMax: Math.max(0, int("REPEAT_MAX", 3)),
    // Off: with uploads on their own bucket of 100 a day there is no use-it-or-lose-it quota to spend.
    spareUploads: bool("SPARE_UPLOADS", false),
    spareSlots: str("SPARE_SLOTS", "19:00,15:00,11:00")
      .split(",")
      .map((x) => x.trim())
      .filter(Boolean),
    evergreenApprovalMode: str(
      "EVERGREEN_APPROVAL_MODE",
      "manual",
    ) as ApprovalMode,
    evergreenApprovalMinutes: int("EVERGREEN_APPROVAL_MINUTES", 120),
    evergreenMaxSeconds: int("EVERGREEN_MAX_SECONDS", 95),
    longformEnabled: bool("LONGFORM_ENABLED", true),
    cutdownsEnabled: bool("CUTDOWNS_ENABLED", false), // on once a sandbox run has been checked
    cutdownSlot: str("CUTDOWN_SLOT", "15:30"),
    cutdownsPerLong: int("CUTDOWNS_PER_LONG", 3),
    macWorkerHost: str("MAC_WORKER_HOST", "pulse-mac"),
    macMinFreeGb: int("MAC_MIN_FREE_GB", 40),
    macWaitMinutes: int("MAC_WAIT_MINUTES", 10),
    macRenderConcurrency: int("MAC_RENDER_CONCURRENCY", 6),
    macAsr: bool("MAC_ASR", false),
    macRenderShorts: bool("MAC_RENDER_SHORTS", false),
    macFootageGather: bool("MAC_FOOTAGE_GATHER", false),
    macStills: bool("MAC_STILLS", false),
    macGameplay: bool("MAC_GAMEPLAY", false),
    macVision: macVisionMode(str("MAC_VISION", "off")),
    appleAesthetics: bool("APPLE_AESTHETICS", false),
    appleSoundTags: bool("APPLE_SOUND_TAGS", false),
    routineLanAllow: str("ROUTINE_LAN_ALLOW", "")
      .split(",")
      .map((x) => x.trim())
      .filter(Boolean),
    routineLanPort: int("ROUTINE_LAN_PORT", 8081),
    routineFilesTo: routineFilesTo(str("ROUTINE_FILES_TO", ""), process.platform),
    routinePcDir: str("ROUTINE_PC_DIR", "C:\\PulseFactory\\factory\\data\\routine-files"),
    elevenLabsLowCredits: int("ELEVENLABS_LOW_CREDITS", 100_000),
    elevenLabsLowDays: int("ELEVENLABS_LOW_DAYS", 5),
    forecastEnabled: bool("FORECAST_ENABLED", false),
    forecastHorizonDays: int("FORECAST_HORIZON_DAYS", 3),
    forecastYoutubeTokenDays: int("FORECAST_YOUTUBE_TOKEN_DAYS", 0),
    forecastDiskFloorGb: int("FORECAST_DISK_FLOOR_GB", 20),
    forecastPcDiskUrl: str("FORECAST_PC_DISK_URL", ""),
    codexWeeklyCalls: int("CODEX_WEEKLY_CALLS", 0),
    codexPauseUntil: str("CODEX_PAUSE_UNTIL", ""),
    codexWeekResetDay: int("CODEX_WEEK_RESET_DAY", 1),
    // A dry run (every sandbox and rehearsal) leaves the owner's real inbox alone unless it asks otherwise: 4 Nov
    // 2026, a sandbox Short took clips out of the live inbox because nothing told it not to.
    gameplayEnabled: bool("GAMEPLAY_ENABLED", !bool("DRY_RUN", false)),
    gameplayRoot: str(
      "GAMEPLAY_ROOT",
      path.join(os.homedir(), "Videos", "Pulse Gameplay"),
    ),
    gameplayExperiments: str(
      "GAMEPLAY_EXPERIMENTS",
      path.join(
        os.homedir(),
        "gaming-studio",
        "pulse-gaming",
        "docs",
        "GTA6_EXPERIMENT_SHORTS.md",
      ),
    ),
    // US evening (16:00 and 18:30 Eastern), clear of the news, deals, evergreen and long-form slots.
    gameplaySlots: str("GAMEPLAY_SLOTS", "21:00,23:30")
      .split(",")
      .map((t) => t.trim())
      .filter((t) => /^\d\d:\d\d$/.test(t))
      .sort(),
    gameplayReviewsPerDay: int("GAMEPLAY_REVIEWS_PER_DAY", 30),
    gameplayMinScore: int("GAMEPLAY_MIN_SCORE", 7),
    gameplayMinScoreOwn: int(
      "GAMEPLAY_MIN_SCORE_OWN",
      int("GAMEPLAY_MIN_SCORE", 7),
    ),
    gameplayApprovalHours: Math.min(70, int("GAMEPLAY_APPROVAL_HOURS", 48)),
    keepFreeWindows: str("KEEP_FREE_WINDOWS", ""),
    gameplayRemindHours: int("GAMEPLAY_REMIND_HOURS", 12),
    gameplayDirect: bool("GAMEPLAY_DIRECT", false),
    gameplayOneTap: bool("GAMEPLAY_ONE_TAP", false),
    gameplayRehearsalUntil: str("GAMEPLAY_REHEARSAL_UNTIL", ""),
    shortRunFile: str("SHORT_RUN_FILE", ""),
    everyGameEnabled: bool("EVERYGAME_ENABLED", false),
    everyGameFile: str("EVERYGAME_FILE", ""),
    runPremakeHours: Math.max(0, int("RUN_PREMAKE_HOURS", 0)),
    runPremakeUploadHours: Math.max(0, int("RUN_PREMAKE_UPLOAD_HOURS", 2)),
    premakeRefresh: bool("PREMAKE_REFRESH", true),
    runSpareSlots: str("RUN_SPARE_SLOTS", "")
      .split(",")
      .map((x) => x.trim())
      .filter(Boolean),
    runSpareMinutes: Math.max(16, int("RUN_SPARE_MINUTES", 45)),
    uploadRetryMinutes: Math.max(1, int("UPLOAD_RETRY_MINUTES", 10)),
    reviewerWaitHours: Math.max(0, int("REVIEWER_WAIT_HOURS", 0)),
    shortNarratorWaitHours: Math.max(0, int("SHORT_NARRATOR_WAIT_HOURS", 0)),
    uploadMoves: Math.max(0, int("UPLOAD_MOVES", 1)),
    breakingBumpScore: Math.max(0, int("BREAKING_BUMP_SCORE", int("BREAKING_BIG_SCORE", 95))),
    visionHold: bool("VISION_HOLD", true),
    leonidaLink: bool("LEONIDA_LINK", true),
    runDocPrivateHours: Math.max(0, int("RUN_DOC_PRIVATE_HOURS", 2)),
    longStockNotOnPeople: bool("LONG_STOCK_NOT_ON_PEOPLE", true),
    codeScenes: bool("CODE_SCENES", false),
    mapPins: bool("MAP_PINS", false),
    gameLook: bool("GAME_LOOK", false),
    shortPlateMax: Number(str("SHORT_PLATE_MAX", "0.10")) || 0.1,
    shortPlateMaxBig: Number(str("SHORT_PLATE_MAX_BIG", "0.35")) || 0.35,
    shortPlateFirstSeconds: Math.max(0, int("SHORT_PLATE_FIRST_SECONDS", 5)),
    shortFootageFirst: bool("SHORT_FOOTAGE_FIRST", true),
    shortFootageShare: Math.max(0, Math.min(85, int("SHORT_FOOTAGE_SHARE", 65))),
    shortClipTextCheck: bool("SHORT_CLIP_TEXT_CHECK", true),
    shortStakeFirst: bool("SHORT_STAKE_FIRST", true),
    shortRefuseThin: bool("SHORT_REFUSE_THIN", true),
    sourceMinChars: Math.max(0, int("SOURCE_MIN_CHARS", 600)),
    shortEndPayoff: bool("SHORT_END_PAYOFF", true),
    shortTightScript: bool("SHORT_TIGHT_SCRIPT", false),
    shortCraftRules: bool("SHORT_CRAFT_RULES", true),
    shortArgumentShare: Math.max(
      0,
      Math.min(1, Number(str("SHORT_ARGUMENT_SHARE", "0.5"))),
    ),
    shortMinWpm: Math.max(0, int("SHORT_MIN_WPM", 0)),
    shortCappedStills: Math.max(0, int("SHORT_CAPPED_STILLS", 6)),
    shortMediaBeforeVoice: bool("SHORT_MEDIA_BEFORE_VOICE", true),
    shortGatherMaxMinutes: Math.max(1, int("SHORT_GATHER_MAX_MINUTES", 25)),
    shortEraMatch: bool("SHORT_ERA_MATCH", true),
    shortBright: bool("SHORT_BRIGHT", true),
    shortLabelsClean: bool("SHORT_LABELS_CLEAN", true),
    planSlateMax: Number(str("PLAN_SLATE_MAX", "0.08")) || 0.08,
    releaseGateMaxSlate: Number(str("RELEASE_GATE_MAX_SLATE", "0.08")) || 0.08,
    releaseGateMinFootage: Number(str("RELEASE_GATE_MIN_FOOTAGE", "0.1")) || 0.1,
    releaseGateMinFootageRanking: Number(str("RELEASE_GATE_MIN_FOOTAGE_RANKING", "0.05")) || 0.05,
    primarySources: bool("PRIMARY_SOURCES", true),
    primarySourcesMax: int("PRIMARY_SOURCES_MAX", 4),
    attributionGuard: bool("ATTRIBUTION_GUARD", true),
    factVault: factVaultMode(process.env.FACT_VAULT),
    factVaultFetchMax: int("FACT_VAULT_FETCH_MAX", 6),
    factVaultNightly: int("FACT_VAULT_NIGHTLY", 200),
    writerNotesGuard: bool("WRITER_NOTES_GUARD", true),
    docTestEvidence: bool("DOC_TEST_EVIDENCE", false),
    shortSkeletons: bool("SHORT_SKELETONS", false),
    shortArguesCheck: bool("SHORT_ARGUES_CHECK", false),
    dropAngle: bool("DROP_ANGLE", false),
    dropAngleHours: Math.max(1, Number(str("DROP_ANGLE_HOURS", "12")) || 12),
    commentReplies: bool("COMMENT_REPLIES", true),
    openOnMotion: bool("OPEN_ON_MOTION", true),
    shortOpenFootage: bool("SHORT_OPEN_FOOTAGE", false),
    shortOpenWords: Math.min(2, Math.max(0, int("SHORT_OPEN_WORDS", 0))),
    shortFullCover: bool("SHORT_FULL_COVER", false),
    shortAdSafeGate: bool("SHORT_AD_SAFE_GATE", false),
    qaAdSwap: bool("QA_AD_SWAP", true),
    qaFlattenDepth: bool("QA_FLATTEN_DEPTH", true),
    shotMisfitPerson: bool("SHOT_MISFIT_PERSON", true),
    creditScrub: bool("CREDIT_SCRUB", true),
    descSourcesScrub: bool("DESC_SOURCES_SCRUB", true),
    strandFrames: bool("STRAND_FRAMES", false),
    shortTitleGameFirst: bool("SHORT_TITLE_GAME_FIRST", false),
    longChapterCadence: bool("LONG_CHAPTER_CADENCE", false),
    funnelAllLongs: bool("FUNNEL_ALL_LONGS", false),
    whyDied: bool("WHY_DIED_ENABLED", false),
    whyDiedFile: str("WHY_DIED_FILE", ""),
    whyDiedEveryDays: Math.max(1, int("WHY_DIED_EVERY_DAYS", 14)),
    reviewerPack: bool("REVIEWER_PACK", false),
    aiImageGate: bool("AI_IMAGE_GATE", false),
    rankingStance: bool("RANKING_STANCE", false),
    completeCutMin: Math.min(6, Math.max(4, int("COMPLETE_CUT_MIN", 4))),
    weeklyEnabled: bool("WEEKLY_ENABLED", true),
    radarDays: str("RADAR_DAYS", "mon")
      .toLowerCase()
      .split(",")
      .map((d) => d.trim().slice(0, 3))
      .filter(Boolean),
    freeDays: str("FREE_DAYS", "thu")
      .toLowerCase()
      .split(",")
      .map((d) => d.trim().slice(0, 3))
      .filter(Boolean),
    recapLong: bool("RECAP_LONG", false), // on once a sandbox run has been checked
    // 25 Nov 2026 (queue item 54): Friday's long video is not a Short, so the day's Shorts allowance must not hold it
    // back. false restores the old behaviour (only spare Shorts once the allowance is used).
    longWeeklyAfterTarget: bool("LONG_WEEKLY_AFTER_TARGET", true),
    // The owner-approved test (1 Nov 2026): the weekly long video takes turns between the round-up and the week's
    // biggest story explained (src/weeklytest.ts). Needs RECAP_LONG and LONGFORM_ENABLED; false = round-up only.
    weeklyExplainedTest: bool("WEEKLY_EXPLAINED_TEST", true),
    // A 15-20 minute explainer takes longer to gather and render than a round-up; both arms start this early so
    // the test stays fair (the round-up on its own starts 300 minutes ahead).
    weeklyExplainedLeadMinutes: int("WEEKLY_EXPLAINED_LEAD_MINUTES", 480),
    recapDays: str("RECAP_DAYS", "fri")
      .toLowerCase()
      .split(",")
      .map((d) => d.trim().slice(0, 3))
      .filter(Boolean),
    climbersDays: str("CLIMBERS_DAYS", "sun")
      .toLowerCase()
      .split(",")
      .map((d) => d.trim().slice(0, 3))
      .filter(Boolean),
    dealsDays: str("DEALS_DAYS", "")
      .toLowerCase()
      .split(",")
      .map((d) => d.trim().slice(0, 3))
      .filter(Boolean),
    dealsSlot: str("DEALS_SLOT", "16:30"),
    achievementDays: str("ACHIEVEMENT_DAYS", "wed")
      .toLowerCase()
      .split(",")
      .map((d) => d.trim().slice(0, 3))
      .filter(Boolean),
    weeklySlot: str("WEEKLY_SLOT", "20:00"),
    longformDays: str("LONGFORM_DAYS", "sun")
      .toLowerCase()
      .split(",")
      .map((d) => d.trim().slice(0, 3))
      .filter(Boolean),
    longformSlot: str("LONGFORM_SLOT", "19:00"),
    longformSkip: str("LONGFORM_SKIP", "")
      .split(",")
      .map((d) => d.trim())
      .filter(Boolean),
    longformApprovalMode: str("LONGFORM_APPROVAL_MODE", "auto") as ApprovalMode,
    longformApprovalMinutes: int("LONGFORM_APPROVAL_MINUTES", 180),
    longformMaxSeconds: int("LONGFORM_MAX_SECONDS", 1560), // 3,200 words at a natural pace, with room
    longformClipsPerEntry: int("LONGFORM_CLIPS_PER_ENTRY", 2),
    docEnabled: bool("DOC_ENABLED", true),
    elevenLabsMonthlyCredits: int("ELEVENLABS_MONTHLY_CREDITS", 500_000),
    elevenLabsReserve: int("ELEVENLABS_RESERVE", 10_000),
    elevenLabsShortsDailyChars: Math.max(0, int("ELEVENLABS_SHORTS_DAILY_CHARS", 0)),
    elevenLabsBalanceStaleHours: int("ELEVENLABS_BALANCE_STALE_HOURS", 12),
    surplusDocDays: str("SURPLUS_DOC_DAYS", "tue,thu,sat")
      .toLowerCase()
      .split(",")
      .map((d) => d.trim().slice(0, 3))
      .filter(Boolean),
    surplusDocChars: int("SURPLUS_DOC_CHARS", 35_000),
    bankWindow: str("BANK_WINDOW", "23:45-03:00"),
    docDays: str("DOC_DAYS", "sat")
      .toLowerCase()
      .split(",")
      .map((d) => d.trim().slice(0, 3))
      .filter(Boolean),
    docSlot: str("DOC_SLOT", "19:00"),
    docWeeks: str("DOC_WEEKS", "1")
      .split(",")
      .map((w) => Number(w.trim()))
      .filter((w) => w >= 1 && w <= 5),
    docLeadMinutes: int("DOC_LEAD_MINUTES", 600),
    longLeadMinutes: int("LONG_LEAD_MINUTES", 30 * 60),
    minWordsPerMinute: int("MIN_WORDS_PER_MINUTE", 145),
    bufferApiKey: str("BUFFER_API_KEY", ""),
    bufferTiktokChannel: str("BUFFER_TIKTOK_CHANNEL", ""),
    voiceTestShare: Math.min(1, Math.max(0, Number(str("VOICE_TEST_SHARE", "0")) || 0)),
    endingFormsShare: Math.min(1, Math.max(0, Number(str("ENDING_FORMS_SHARE", "0")) || 0)),
    storyPremiseGateShare: Math.min(1, Math.max(0, Number(str("STORY_PREMISE_GATE_SHARE", "0")) || 0)),
    shortSpeed: Math.min(1.25, Math.max(1, Number(str("SHORT_SPEED", "1")) || 1)),
    voiceTakeCheck: bool("VOICE_TAKE_CHECK", true),
    // Not a number keeps the default rather than 0, the most erratic delivery.
    voiceStability: ((n) => (Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0.5))(Number(str("VOICE_STABILITY", "0.5"))),
    voiceTags: voiceTagsSetting(),
    voiceMicChain: bool("VOICE_MIC_CHAIN", true),
    docMaxSeconds: int("DOC_MAX_SECONDS", 3000),
    docClipsPerChapter: int("DOC_CLIPS_PER_CHAPTER", 4),
    docSoundBeats: bool("DOC_SOUND_BEATS", true),
    docEndCard: bool("DOC_END_CARD", true),
    thumbMotifRepair: bool("THUMB_MOTIF_REPAIR", true),
    thumbHeroRule: bool("THUMB_HERO_RULE", true),
    docColdOpen: bool("DOC_COLD_OPEN", true),
    docTitleDrop: bool("DOC_TITLE_DROP", true),
    docOpenLoops: bool("DOC_OPEN_LOOPS", true),
    docBookendEnding: bool("DOC_BOOKEND_ENDING", true),
    docChapterIndex: bool("DOC_CHAPTER_INDEX", true),
    seriesPlaylists: bool("SERIES_PLAYLISTS", false),
    sequelWinners: bool("SEQUEL_WINNERS", false),
    newsSegment: bool("NEWS_SEGMENT", false),
    newsSegmentSeries: bool("NEWS_SEGMENT_SERIES", false),
    seriesNextLine: bool("SERIES_NEXT_LINE", false),
    rumourShare: rumourShareFrom(str("RUMOUR_SHARE", "1")),
    shortMinSeconds: Math.max(0, int("SHORT_MIN_SECONDS", 0)),
    newsLateSlotEnabled: bool("NEWS_LATE_SLOT_ENABLED", true),
    breakingHomeOnly: bool("BREAKING_HOME_ONLY", false),
    gameDayCap: parseGameDayCap(str("GAME_DAY_CAP", "")),
    homeShelf: parseHomeShelf(str("HOME_SHELF", "GTA|Grand Theft Auto|Resident Evil")),
    seriesCoverStyle: str("SERIES_COVER_STYLE", "off").toLowerCase() === "strip" ? "strip" : "off",
    seriesEpisodeNumbers: bool("SERIES_EPISODE_NUMBERS", false),
    seriesVerdictEnabled: bool("SERIES_VERDICT_ENABLED", false),
    seriesVerdictDays: str("SERIES_VERDICT_DAYS", "tue,thu,sat")
      .toLowerCase()
      .split(",")
      .map((d) => d.trim().slice(0, 3))
      .filter(Boolean),
    seriesChannelPage: bool("SERIES_CHANNEL_PAGE", false),
    seriesFeaturedVideo: str("SERIES_FEATURED_VIDEO", "").trim(),
    friendPass: friendPassFrom(process.env.FRIEND_PASS),
    friendPassTier: str("FRIEND_PASS_TIER", "top") === "mid" ? "mid" : "top",
    clarityGate: friendPassFrom(process.env.CLARITY_GATE),
    clarityMin: Math.min(10, Math.max(1, int("CLARITY_MIN", 8))),
    humanise: ((v) => (v === "check" || v === "fix" ? v : "off"))(str("HUMANISE", "off").trim().toLowerCase()),
    repeatGuardShare: Math.min(1, Math.max(0, ((n) => (Number.isFinite(n) ? n : 0))(Number(str("REPEAT_GUARD", "0"))))),
    explainers: ((v) => (v === "short" || v === "long" || v === "all" ? v : "off"))(str("EXPLAINERS", "off").trim().toLowerCase()),
    shortPayoffGate: ((v) => (v === "check" || v === "fix" ? v : "off"))(str("SHORT_PAYOFF_GATE", "off").trim().toLowerCase()),
    shortPayoffShare: Math.min(1, Math.max(0, ((n) => (Number.isFinite(n) ? n : 0.5))(Number(str("SHORT_PAYOFF_SHARE", "0.5"))))),
    scriptDesk: ((v) => (v === "check" || v === "fix" ? v : "off"))(str("SCRIPT_DESK", "off").trim().toLowerCase()),
    scriptDeskShare: Math.min(1, Math.max(0, ((n) => (Number.isFinite(n) ? n : 0.5))(Number(str("SCRIPT_DESK_SHARE", "0.5"))))),
    scriptDeskMin: Math.min(10, Math.max(1, int("SCRIPT_DESK_MIN", 7))),
    scriptDeskRounds: Math.min(3, Math.max(1, int("SCRIPT_DESK_ROUNDS", 2))),
    scriptRoom: ((v) => (v === "check" || v === "on" ? v : "off"))(str("SCRIPT_ROOM", "off").trim().toLowerCase()),
    scriptRoomShare: Math.min(1, Math.max(0, ((n) => (Number.isFinite(n) ? n : 0.5))(Number(str("SCRIPT_ROOM_SHARE", "0.5"))))),
    scriptRoomViewer: str("SCRIPT_ROOM_VIEWER", "true").trim().toLowerCase() !== "false",
    scriptRoomRounds: Math.min(1, Math.max(0, int("SCRIPT_ROOM_ROUNDS", 1))),
    scriptRoomVoice: str("SCRIPT_ROOM_VOICE", "true").trim().toLowerCase() !== "false",
    scriptRoomMin: Math.min(10, Math.max(1, int("SCRIPT_ROOM_MIN", 8))),
    scriptRoomLinks: str("SCRIPT_ROOM_LINKS", "false").trim().toLowerCase() === "true",
    firstSecondPanel: ((v) => (v === "check" || v === "on" ? v : "off"))(str("FIRST_SECOND_PANEL", "off").trim().toLowerCase()),
    firstSecondShare: Math.min(1, Math.max(0, ((n) => (Number.isFinite(n) ? n : 0.5))(Number(str("FIRST_SECOND_PANEL_SHARE", "0.5"))))),
    packagingPanel: ((v) => (v === "check" || v === "on" ? v : "off"))(str("PACKAGING_PANEL", "off").trim().toLowerCase()),
    shotPlanPanel: ((v) => (v === "check" || v === "on" ? v : "off"))(str("SHOT_PLAN_PANEL", "off").trim().toLowerCase()),
    shotPlanPanelShare: Math.min(1, Math.max(0, ((n) => (Number.isFinite(n) ? n : 0.5))(Number(str("SHOT_PLAN_PANEL_SHARE", "0.5"))))),
    shotPlanCandidates: Math.min(3, Math.max(1, int("SHOT_PLAN_CANDIDATES", 3))),
    frameFocus: parseFocusMode(process.env.FRAME_FOCUS),
    frameFocusShare: parseFocusShare(process.env.FRAME_FOCUS_SHARE),
    hypeAsk: bool("HYPE_ASK", false),
    growthReport: bool("GROWTH_REPORT", false),
    growthReportSplit: bool("GROWTH_REPORT_SPLIT", false),
    reachReport: bool("REACH_REPORT", false),
    analyticsLoop: bool("ANALYTICS_LOOP", false),
    analyticsLoopLessons: bool("ANALYTICS_LOOP_LESSONS", false),
    analyticsLoopPosting: bool("ANALYTICS_LOOP_POSTING", false),
    analyticsLoopScoring: bool("ANALYTICS_LOOP_SCORING", false),
    loopFandomWeight: bool("LOOP_FANDOM_WEIGHT", false),
    loopMedianJudge: bool("LOOP_MEDIAN_JUDGE", false),
    writerSplit: bool("WRITER_SPLIT", false),
    retentionLearn: bool("RETENTION_LEARN", false),
    retentionDirector: ((m) => (m === "advise" || m === "fix" ? m : "off"))(str("RETENTION_DIRECTOR", "off").trim().toLowerCase()),
    commentReplyShorts: bool("COMMENT_REPLY_SHORTS", false),
    commentReplySlot: str("COMMENT_REPLY_SLOT", "16:30").trim(),
    shortSearchThumbShare: Number(str("SHORT_SEARCH_THUMB_SHARE", "0")) || 0,
    searchTerms: bool("SEARCH_TERMS", false),
    abQueueClean: bool("AB_QUEUE_CLEAN", false),
    alertLedger: bool("ALERT_LEDGER", false),
    alertDigest: bool("ALERT_DIGEST", false),
    docBreakoutPicker: bool("DOC_BREAKOUT_PICKER", true),
    docPickLookups: int("DOC_PICK_LOOKUPS", 8),
    docPickSingleSubject: bool("DOC_PICK_SINGLE_SUBJECT", false),
    filmSlateFile: str("FILM_SLATE_FILE", ""),
    docEvidence: bool("DOC_EVIDENCE", true),
    titleShapes: bool("TITLE_SHAPES", true),
    titleAngles: bool("TITLE_ANGLES", true),
    titleShapeAllow: str("TITLE_SHAPE_ALLOW", "")
      .toLowerCase()
      .split(",")
      .map((x) => x.trim())
      .filter(Boolean),
    docCutRhythm: bool("DOC_CUT_RHYTHM", true),
    docPinMoment: bool("DOC_PIN_MOMENT", true),
    communityDrafts: bool("COMMUNITY_DRAFTS", true),
    crosspost: {
      facebook: bool("CROSSPOST_FACEBOOK", true),
      instagram: bool("CROSSPOST_INSTAGRAM", true),
      tiktok: bool("CROSSPOST_TIKTOK", true),
      x: bool("CROSSPOST_X", true),
      threads: bool("CROSSPOST_THREADS", true),
      bluesky: bool("CROSSPOST_BLUESKY", true),
    },
    crosspostDelays: {
      x: int("CROSSPOST_X_DELAY", 5),
      facebook: int("CROSSPOST_FACEBOOK_DELAY", 30),
      instagram: int("CROSSPOST_INSTAGRAM_DELAY", 60),
      tiktok: int("CROSSPOST_TIKTOK_DELAY", 90),
      threads: int("CROSSPOST_THREADS_DELAY", 45),
      bluesky: int("CROSSPOST_BLUESKY_DELAY", 20),
    },
    threadsLoginPath: str(
      "THREADS_LOGIN_PATH",
      path.join(tokenDir, "threads.json"),
    ),
    threadsAppId: str("THREADS_APP_ID"),
    threadsAppSecret: str("THREADS_APP_SECRET"),
    blueskyLoginPath: str(
      "BLUESKY_LOGIN_PATH",
      path.join(tokenDir, "bluesky.json"),
    ),
    crosspostWindowHours: int("CROSSPOST_WINDOW_HOURS", 36),
    tiktokDaily: int("TIKTOK_DAILY", 0),
    tiktokFromHour: int("TIKTOK_FROM_HOUR", 16),
    tiktokGapMinutes: int("TIKTOK_GAP_MINUTES", 0),
    instagramDaily: int("INSTAGRAM_DAILY", 0),
    facebookDaily: int("FACEBOOK_DAILY", 0),
    threadsDaily: int("THREADS_DAILY", 0),
    instagramGapMinutes: int("INSTAGRAM_GAP_MINUTES", 0),
    facebookGapMinutes: int("FACEBOOK_GAP_MINUTES", 0),
    threadsGapMinutes: int("THREADS_GAP_MINUTES", 0),
    engageEnabled: bool("ENGAGE_ENABLED", true),
    engageInstagram: bool("ENGAGE_INSTAGRAM", false),
    engageSlot: str("ENGAGE_SLOT", "15:00"),
    firstCommentQuestion: bool("FIRST_COMMENT_QUESTION", false),
    firstCommentCheck: bool("FIRST_COMMENT_CHECK", false),
    firstCommentStrict: bool("FIRST_COMMENT_STRICT", false),
    replyOpeningGuard: bool("REPLY_OPENING_GUARD", false),
    ruleOfTwo: bool("RULE_OF_TWO", false),
    replyStyle: bool("REPLY_STYLE", false),
    replyFollowups: bool("REPLY_FOLLOWUPS", false),
    metaCommentReplies: bool("META_COMMENT_REPLIES", false),
    communityEngine: bool("COMMUNITY_ENGINE", false),
    communityRepliesPerDay: int("COMMUNITY_REPLIES_PER_DAY", 20),
    communityRepliesPerPass: int("COMMUNITY_REPLIES_PER_PASS", 4),
    socialScoreboard: bool("SOCIAL_SCOREBOARD", false),
    engageRetry: bool("ENGAGE_RETRY", false),
    requestsFromShorts: bool("REQUESTS_FROM_SHORTS", false),
    launchCommunityPosts: bool("LAUNCH_COMMUNITY_POSTS", false),
    metaLoginPath: str("META_LOGIN_PATH", path.join(tokenDir, "meta.json")),
    facebookLoginConfigId: str("FACEBOOK_LOGIN_CONFIG_ID"),
    facebookLinkComment: bool("FACEBOOK_LINK_COMMENT", true),
    facebookAppId: str("FACEBOOK_APP_ID"),
    facebookAppSecret: str("FACEBOOK_APP_SECRET"),
    facebookPageId: str("FACEBOOK_PAGE_ID"),
    facebookPageToken: str("FACEBOOK_PAGE_TOKEN"),
    instagramAccountId: str("INSTAGRAM_BUSINESS_ACCOUNT_ID"),
    instagramToken: str("INSTAGRAM_ACCESS_TOKEN"),
    tiktokClientKey: str("TIKTOK_CLIENT_KEY"),
    tiktokClientSecret: str("TIKTOK_CLIENT_SECRET"),
    tiktokTokenPath,
    // Off by default: every Short posted through the automated browser from 19 Oct got 0 views (no For You
    // distribution), while drafts the owner posts from the app reached 939 views a week.
    tiktokBrowser: bool("TIKTOK_BROWSER", false),
    twitchClientId: str("TWITCH_CLIENT_ID"),
    twitchClientSecret: str("TWITCH_CLIENT_SECRET"),
    xKeys: {
      consumerKey: str("TWITTER_API_KEY"),
      consumerSecret: str("TWITTER_API_SECRET"),
      token: str("TWITTER_ACCESS_TOKEN"),
      tokenSecret: str("TWITTER_ACCESS_SECRET"),
    },
    selectFromHourUtc: int("SELECT_FROM_HOUR_UTC", 9),
    minGapHours: int("MIN_GAP_HOURS", 4),
    tickMinutes: int("TICK_MINUTES", 10),
    maxStoryAgeHours: int("MAX_STORY_AGE_HOURS", 24),
    includeRumours: bool("INCLUDE_RUMOURS", false),
    rumoursPerDay: int("RUMOURS_PER_DAY", 1),
    hitMultiple: Number(str("HIT_MULTIPLE", "6")) || 6,
    hitMinPerHour: int("HIT_MIN_PER_HOUR", 40),
    hitHours: int("HIT_HOURS", 72),
    approvalMode,
    approvalTimeoutMinutes: int("APPROVAL_TIMEOUT_MINUTES", 60),
    publishWindowStartUtc: int("PUBLISH_WINDOW_START_UTC", 7),
    publishWindowEndUtc: int("PUBLISH_WINDOW_END_UTC", 22),
    visionQa: bool("VISION_QA", true),
    shortWordLooks: bool("SHORT_WORD_LOOKS", true),
    shortCraftCards: bool("SHORT_CRAFT_CARDS", true),
    shortCraftPhotos: bool("SHORT_CRAFT_PHOTOS", true),
    shortCraftFillers: bool("SHORT_CRAFT_FILLERS", true),
    shortCraftCamera: bool("SHORT_CRAFT_CAMERA", true),
    shortsClean: bool("SHORTS_CLEAN", true),
    graphicsPrepass: bool("GRAPHICS_PREPASS", true),
    graphicsFit: bool("GRAPHICS_FIT", true),
    graphicsSecondLook: bool("GRAPHICS_SECOND_LOOK", false),
    graphicsAudit: graphicsAuditMode(process.env.GRAPHICS_AUDIT),
    graphicsFrameCheck: bool("GRAPHICS_FRAME_CHECK", false),
    cardCheckSettle: bool("CARD_CHECK_SETTLE", true),
    graphicsPrepassMax: int("GRAPHICS_PREPASS_MAX", 200),
    graphicsRerenderPasses: int("GRAPHICS_RERENDER_PASSES", 1),
    graphicsPostcheckMax: int("GRAPHICS_POSTCHECK_MAX", 32),
    releaseGate: bool("RELEASE_GATE", true),
    unattendedEditorial: bool("UNATTENDED_EDITORIAL", false),
    releaseGateMaxWeak: ((n) => (Number.isFinite(n) && n >= 0 && n <= 1 ? n : 0.1))(Number(str("RELEASE_GATE_MAX_WEAK", "0.1"))),
    shortEdgeRead: bool("SHORT_EDGE_READ", true),
    releaseGateShortMaxWeak: ((n) => (Number.isFinite(n) && n >= 0 && n <= 1 ? n : 0.2))(Number(str("RELEASE_GATE_SHORT_MAX_WEAK", "0.2"))),
    releaseGateMinMean: Number(str("RELEASE_GATE_MIN_MEAN", "2.0")) || 2.0,
    releaseGateMaxZero: Math.max(
      0,
      Math.min(1, Number(str("RELEASE_GATE_MAX_ZERO", "0.03")) || 0.03),
    ),
    reloadMinutesBeforeSlot: int("RELOAD_MINUTES_BEFORE_SLOT", 30),
    gatherMaxMinutes: int("GATHER_MAX_MINUTES", 45),
    downloadTimeoutSeconds: int("DOWNLOAD_TIMEOUT_SECONDS", 300),
    longTickStallMinutes: int("LONG_TICK_STALL_MINUTES", 150),
    deployWaitLong: bool("DEPLOY_WAIT_LONG", true),
    deployWaitLongMaxMinutes: int("DEPLOY_WAIT_LONG_MAX_MINUTES", 240),
    localizeLanguages: str("LOCALIZE_LANGUAGES", "es,pt,de,fr,ja")
      .split(",")
      .map((l) => l.trim())
      .filter(Boolean),
    whisperPython: str("WHISPER_PYTHON", defaultWhisperPython()),
    parallaxPython: str("PARALLAX_PYTHON", defaultParallaxPython()),
    backupDir: str(
      "BACKUP_DIR",
      defaultBackupDir(process.platform, os.homedir()),
    ),
    footage: bool("TRAILER_FOOTAGE", true),
    maxClips: int("MAX_TRAILER_CLIPS", 8), // enough for the hook, four beats, the take and the loop
    clipRanking: (str("CLIP_RANKING", "llm") === "rule" ? "rule" : "llm") as
      "llm" | "rule",
    officialTrailers: bool("OFFICIAL_TRAILERS", true),
    cutsceneFootage: bool("CUTSCENE_FOOTAGE", false),
    // Off unless asked for: the Mac runs CUTSCENE_FOOTAGE=true, and the scene search must not switch on with it unreviewed.
    cutsceneScenes: bool("CUTSCENE_SCENES", false),
    sceneMatch: bool("SCENE_MATCH", false),
    sceneMatchCodex: bool("SCENE_MATCH_CODEX", false),
    sceneMatchCodexMax: Math.max(0, int("SCENE_MATCH_CODEX_MAX", 40)),
    sceneMatchUnchecked: bool("SCENE_MATCH_UNCHECKED", false),
    footageLookCodex: bool("FOOTAGE_LOOK_CODEX", false),
    footageLookCodexMax: Math.max(0, int("FOOTAGE_LOOK_CODEX_MAX", 30)),
    cutsceneQuotes: bool("CUTSCENE_QUOTES", false),
    cutsceneMaxSeconds: Math.max(0, int("CUTSCENE_MAX_SECONDS", 20)),
    sceneIndex: bool("SCENE_INDEX", false),
    sceneIndexProxyHeight: Math.min(1080, Math.max(240, int("SCENE_INDEX_PROXY_HEIGHT", 480))),
    sceneIndexOcrFps: Math.min(5, Math.max(0.5, Number(str("SCENE_INDEX_OCR_FPS", "2")) || 2)),
    sceneIndexChunkMinutes: Math.max(1, int("SCENE_INDEX_CHUNK_MINUTES", 10)),
    sceneIndexMaxHours: Math.max(1, int("SCENE_INDEX_MAX_HOURS", 12)),
    sceneIndexTurnSteps: Math.max(1, int("SCENE_INDEX_TURN_STEPS", 3)),
    sceneIndexMinConfidence: Math.min(1, Math.max(0, Number(str("SCENE_INDEX_MIN_CONFIDENCE", "0.45")) || 0.45)),
    gameFetch: bool("GAME_FETCH", false),
    gameFetchTitles: str("GAME_FETCH_TITLES", ""),
    gameFetchSignals: str("GAME_FETCH_SIGNALS", ""),
    gameFetchHours: Math.max(1, int("GAME_FETCH_HOURS", 3)),
    gameFetchRecheckHours: Math.max(6, int("GAME_FETCH_RECHECK_HOURS", 24)),
    gameFetchRecheckDays: Math.max(1, int("GAME_FETCH_RECHECK_DAYS", 28)),
    moviePlan: bool("MOVIE_PLAN", true),
    gameFetchCleanChannels: str("GAME_FETCH_CLEAN_CHANNELS", ""),
    archiveBacklog: bool("ARCHIVE_BACKLOG", false),
    archiveFullTop: Math.max(0, int("ARCHIVE_FULL_TOP", 15)),
    archiveHours: str("ARCHIVE_HOURS", "22-7"),
    archiveComments: Math.max(0, int("ARCHIVE_COMMENTS", 300)),
    archiveProxy: str("ARCHIVE_PROXY", "keep") === "delete" ? "delete" : "keep",
    archiveSections: bool("ARCHIVE_SECTIONS", false),
    spoilerGuard: bool("SPOILER_GUARD", false),
    streamAsks: streamAsksSettings(process.env),
    semantic: semanticSettings(process.env),
    // Facts files resolve against the factory folder the server runs in, like SHORT_RUN_FILE.
    searchShorts: searchShortsSettings(process.env),
    subsLearn: subsLearnSettings(process.env),
    packaging: packagingSettings(process.env),
    liveClips: liveClipsSettings(process.env),
    streamWeekly: streamWeeklySettings(process.env),
    learn: learnSettings(process.env),
    hud: hudSettings(process.env),
    levers: leverSettings(process.env),
    spoilerWindowDays: Math.max(0, int("SPOILER_WINDOW_DAYS", 28)),
    spoilerOpeningShare: Math.min(0.5, Math.max(0.02, Number(str("SPOILER_OPENING_SHARE", "0.1")) || 0.1)),
    spoilerEarlyFree: (process.env.SPOILER_EARLY_FREE ?? "Grand Theft Auto VI")
      .split(/[;\n]+/)
      .map((g) => g.trim())
      .filter(Boolean),
    characterQuotes: bool("CHARACTER_QUOTES", false),
    characterQuotesLong: Math.max(0, int("CHARACTER_QUOTES_LONG", 3)),
    characterQuotesShort: Math.min(2, Math.max(1, int("CHARACTER_QUOTES_SHORT", 1))),
    trailerQuotes: bool("TRAILER_QUOTES", false),
    gameSpeechDialogue: bool("GAME_SPEECH_DIALOGUE", false),
    gameAudioBed: bool("GAME_AUDIO_BED", false),
    gameAudioShare: Math.min(1, Math.max(0, Number(str("GAME_AUDIO_SHARE", "0.5")) || 0)),
    gameAudioUnderLufs: Math.min(-18, Math.max(-50, Number(str("GAME_AUDIO_UNDER_LUFS", "-30")) || -30)),
    gameAudioGapLufs: Math.min(-16, Math.max(-50, Number(str("GAME_AUDIO_GAP_LUFS", "-24")) || -24)),
    gameAudioTrailers: bool("GAME_AUDIO_TRAILERS", false),
    gameAudioMusicDip: Math.min(1, Math.max(0, Number(str("GAME_AUDIO_MUSIC_DIP", "0.6")) || 0)),
    gameSfxStems: bool("GAME_SFX_STEMS", false),
    aceBeds: bool("ACE_BEDS", false),
  officialStillFrames: int("OFFICIAL_STILL_FRAMES", 0),
  peopleInsets: bool("PEOPLE_INSETS", true),
  mentionGames: bool("MENTION_GAMES", false),
  mentionLogos: bool("MENTION_LOGOS", false),
  mentionCharacters: bool("MENTION_CHARACTERS", false),
  mentionRealPlaces: bool("MENTION_REALPLACES", false),
  mentionPlatforms: bool("MENTION_PLATFORMS", false),
  mentionReceipts: bool("MENTION_RECEIPTS", false),
  mentionOutlets: bool("MENTION_OUTLETS", true),
  mentionInworld: bool("MENTION_INWORLD", true),
  mentionMaxPerShort: Math.min(8, Math.max(0, int("MENTION_MAX_PER_SHORT", 5))),
  longPip: bool("LONG_PIP", false),
  shortPip: bool("SHORT_PIP", false),
  shortVivid: bool("SHORT_VIVID", false),
  appleSmartCrop: bool("APPLE_SMART_CROP", false),
  /** FACE_TOP_CROP: a smart-cropped clip with a face in it sits so the head is a third down the frame, not the chest (default on; false turns it off). */
  faceTopCrop: bool("FACE_TOP_CROP", true),
  appleSubjectLift: bool("APPLE_SUBJECT_LIFT", false),
  appleHwEncode: bool("APPLE_HW_ENCODE", false),
  fillFrame: bool("FILL_FRAME", false),
  upscaleStills: bool("UPSCALE_STILLS", false),
  thumbCandidates: bool("THUMB_CANDIDATES", false),
  gpuvisUrl: str("GPUVIS_URL", "http://127.0.0.1:8799"),
  docSandboxChapters: int("DOC_SANDBOX_CHAPTERS", 0),
  docDropRefusedChapter: bool("DOC_DROP_REFUSED_CHAPTER", true),
  docMinChapters: Math.max(1, int("DOC_MIN_CHAPTERS", 5)),
  longPollCandidate: bool("LONG_POLL_CANDIDATE", true),
  longPollFallback: bool("LONG_POLL_FALLBACK", true),
  outputAudit: bool("OUTPUT_AUDIT", true),
  longDroughtDays: Math.max(1, int("LONG_DROUGHT_DAYS", 7)),
    ytdlpPath: usablePath(str("YTDLP_PATH"), process.platform) || "yt-dlp",
    ytdlpCookiesFile: ((v) => (v ? path.resolve(v) : ""))(usablePath(str("YTDLP_COOKIES_FILE").trim(), process.platform)),
    signedClips: bool("SIGNED_CLIPS", false),
    signedLightIndex: bool("SIGNED_LIGHT_INDEX", false),
    ageAlarm: bool("AGE_ALARM", false),
    trendFeed: bool("TREND_FEED", false),
    trendChannels: trendChannelList(process.env.TREND_CHANNELS),
    ytSignedClipShare: ((n) => (Number.isFinite(n) && n >= 0 ? Math.min(1, n) : 0.5))(Number(str("YT_SIGNED_CLIP_SHARE", "0.5"))),
    ownerGames: str("OWNER_GAMES", "Grand Theft Auto V, Grand Theft Auto VI")
      .split(",")
      .map((g) => g.trim())
      .filter(Boolean),
    captureChecklist: bool("CAPTURE_CHECKLIST", true),
    longRenderIgnoreShortWindows: bool("LONG_RENDER_IGNORE_SHORT_WINDOWS", false),
    // The owner's recordings under ~/Videos/<Game>/: USERPROFILE on Windows, the home folder anywhere else (on the Mac
    // this read "Videos", relative to the factory folder, so the owner's footage was never found there).
    footageLibrary: str("FOOTAGE_LIBRARY", path.join(process.env.USERPROFILE || os.homedir(), "Videos")),
    gameLibrary: bool("GAME_LIBRARY", true),
    shortFootageGate: bool("SHORT_FOOTAGE_GATE", true),
    shortFootageWait: bool("SHORT_FOOTAGE_WAIT", true),
    shortFootageWaitMaxHours: Math.max(0, int("SHORT_FOOTAGE_WAIT_MAX_HOURS", 4)),
    pexelsApiKey: str("PEXELS_API_KEY"),
    libraryPress: bool("LIBRARY_PRESS", true),
    pressKits: bool("PRESS_KITS", true),
    achievementArt: bool("ACHIEVEMENT_ART", true),
    steamApiKey: str("STEAM_API_KEY"),
    wikiLeads: bool("WIKI_LEADS", true),
    libraryOpenverse: bool("LIBRARY_OPENVERSE", true),
    libraryPixabay: bool("LIBRARY_PIXABAY", true),
    pixabayApiKey: str("PIXABAY_API_KEY"),
    libraryArchive: bool("LIBRARY_ARCHIVE", true),
    amazonUkTag: str("AMAZON_AFFILIATE_TAG"),
    amazonUsTag: str("AMAZON_US_TAG"),
    amazonMoreTags: {
      ca: str("AMAZON_CA_TAG") || undefined,
      de: str("AMAZON_DE_TAG") || undefined,
      fr: str("AMAZON_FR_TAG") || undefined,
      it: str("AMAZON_IT_TAG") || undefined,
      es: str("AMAZON_ES_TAG") || undefined,
      au: str("AMAZON_AU_TAG") || undefined,
    },
    oauthRedirectUri: str(
      "OAUTH_REDIRECT_URI",
      "http://localhost:8080/oauth/callback",
    ),
    youtubeChannelId: str("YOUTUBE_CHANNEL_ID", "UCvgNDjtTezrpxL8oUe6mYwA"),
    twinLanguage: str("TWIN_LANGUAGE", "").toLowerCase().slice(0, 2),
    twinChannelId: str("TWIN_YOUTUBE_CHANNEL_ID", ""),
    twinDelayMinutes: int("TWIN_DELAY_MINUTES", 30),
    musicBed: bool("MUSIC_BED", true),
    signatureMusic: bool("SIGNATURE_MUSIC", false),
    hookTakes: Math.min(5, Math.max(0, int("HOOK_TAKES", 0))),
    hookTargetWpm: Math.min(240, Math.max(120, int("HOOK_TARGET_WPM", 175))),
    parallax: bool("PARALLAX", true),
    blender: blenderSettings(process.env),
    shortParallaxShare: Math.min(1, Math.max(0, Number(str("SHORT_PARALLAX_SHARE", "0")) || 0)),
    shortSoundPlan: str("SHORT_SOUND_PLAN", "v3").trim().toLowerCase() === "sparse" ? "sparse" : "v3",
    shortSoundSparseShare: shareOf(str("SHORT_SOUND_SPARSE_SHARE", "0.5"), 0.5),
    shortLayouts: ["on", "true", "1", "yes"].includes(str("SHORT_LAYOUTS", "off").trim().toLowerCase()),
    shortLayoutsShare: shareOf(str("SHORT_LAYOUTS_SHARE", "0.5"), 0.5),
    shortFirstShotMinSeconds: Math.min(4, Math.max(0, Number(str("SHORT_FIRST_SHOT_MIN_S", "0")) || 0)),
    shortFirstShotShare: shareOf(str("SHORT_FIRST_SHOT_SHARE", "0.5"), 0.5),
    evidenceStyle: bool("EVIDENCE_STYLE", false),
    evidenceStyleShare: Math.min(1, Math.max(0, Number(str("EVIDENCE_STYLE_SHARE", "0.5")) || 0)),
    depthOrbit: bool("DEPTH_ORBIT", false),
    depthOrbitMax: Math.max(0, int("DEPTH_ORBIT_MAX", 16)),
    parallaxDeep: bool("PARALLAX_DEEP", false),
    parallaxDeepMax: Math.max(0, int("PARALLAX_DEEP_MAX", 40)),
    chapterWall: bool("CHAPTER_WALL", false),
    depthType: bool("DEPTH_TYPE", false),
    compareWipe: bool("COMPARE_WIPE", false),
    subjectPop: bool("SUBJECT_POP", false),
    box3d: bool("BOX_3D", false),
    gtaKit: bool("GTA_KIT", false),
    shortUpgrades: {
      mapPins: bool("SHORT_MAP_PINS", true),
      gameLook: bool("SHORT_GAME_LOOK", true),
      blender: bool("SHORT_BLENDER", true),
      blenderWaitMinutes: Math.max(1, int("SHORT_BLENDER_WAIT_MINUTES", 25)),
      blenderMarginMinutes: Math.max(10, int("SHORT_BLENDER_MARGIN_MINUTES", 45)),
      box3d: bool("SHORT_BOX_3D", true),
      depthType: bool("SHORT_DEPTH_TYPE", true),
      compareWipe: bool("SHORT_COMPARE_WIPE", true),
      depthOrbit: bool("SHORT_DEPTH_ORBIT", true),
    },
    upscale: bool("UPSCALE", false),
    upscaleModel:
      (["anime", "general", "x4plus"] as const).find(
        (m) => m === str("UPSCALE_MODEL", "anime").toLowerCase(),
      ) ?? "anime",
    upscaleModelDir: str("UPSCALE_MODEL_DIR", defaultUpscaleModels()),
    upscaleMaxHeight: Math.max(0, int("UPSCALE_MAX_HEIGHT", 576)),
    upscaleMaxSeconds: Math.max(0, int("UPSCALE_MAX_SECONDS", 150)),
    annotate: bool("ANNOTATE", true),
    realPhotosPinnedOnly: bool("REAL_PHOTOS_PINNED_ONLY", true),
    stockThemeMax: int("STOCK_THEME_MAX", 2),
    mediaKeepDays: Math.max(1, int("MEDIA_KEEP_DAYS", 14)),
    mediaMinFreeGb: Math.max(0, int("MEDIA_MIN_FREE_GB", 40)),
    mediaFloorDays: Math.max(0, int("MEDIA_FLOOR_DAYS", 2)),
    footageFirst: bool("FOOTAGE_FIRST", true),
    footageShareTarget: Math.max(
      0,
      Math.min(100, int("FOOTAGE_SHARE_TARGET", 60)),
    ),
    footageSources: Math.max(1, int("FOOTAGE_SOURCES", 6)),
    footagePullSeconds: Math.max(60, int("FOOTAGE_PULL_SECONDS", 240)),
    footageVisionMax: Math.max(12, int("FOOTAGE_VISION_MAX", 120)),
    footageFirstMaxMinutes: Math.max(0, int("FOOTAGE_FIRST_MAX_MINUTES", 40)),
    illustrate: bool("ILLUSTRATE_ENABLED", false),
    illustrateUrl: str("ILLUSTRATE_URL", "http://127.0.0.1:8798"),
    illustrateBackend: (/^comfy/i.test(str("ILLUSTRATE_BACKEND", "klein").trim()) ? "comfy" : "klein") as "klein" | "comfy",
    illustrateMax: int("ILLUSTRATE_MAX", 24),
    illustrateTimeoutSeconds: int("ILLUSTRATE_TIMEOUT_SECONDS", 180),
    illustrateBudgetSeconds: Math.max(0, int("ILLUSTRATE_BUDGET_SECONDS", 1500)),
    illustrateStub: bool("ILLUSTRATE_STUB", false),
    illustrateVideo: bool("ILLUSTRATE_VIDEO_ENABLED", false),
    illustrateVideoUrl: str("ILLUSTRATE_VIDEO_URL", "http://127.0.0.1:8188"),
    illustrateVideoMax: int("ILLUSTRATE_VIDEO_MAX", 6),
    illustrateVideoTimeoutSeconds: int("ILLUSTRATE_VIDEO_TIMEOUT_SECONDS", 600),
    illustrateVideoStub: bool("ILLUSTRATE_VIDEO_STUB", false),
    sketchAnimation: bool("SKETCH_ANIMATION", true),
    fillers: bool("FILLERS_ENABLED", true),
    photoTreatments: bool("PHOTO_TREATMENTS", true),
    longCamera: parseCameraSetting(
      process.env.LONG_CAMERA ?? process.env.DOC_CAMERA,
    ),
    longEntryPace: bool("LONG_ENTRY_PACE", true),
    longPunchyHook: bool("LONG_PUNCHY_HOOK", true),
    longYouPer1000: int("LONG_YOU_PER_1000", 0),
    guideYouPer1000: int("GUIDE_YOU_PER_1000", 35),
    docMetaGuard: bool("DOC_META_GUARD", false),
    docChapterCheckpoint: bool("DOC_CHAPTER_CHECKPOINT", true),
    docCheckpointHours: int("DOC_CHECKPOINT_HOURS", 36),
    longSentenceGate: int("LONG_SENTENCE_GATE", 0),
    longHookStack: int("LONG_HOOK_STACK", 0),
    longHookYouMin: int("LONG_HOOK_YOU_MIN", 0),
    longOpenLoopsMax: int("LONG_OPEN_LOOPS_MAX", 0),
    longOpeningContract: modeOf(str("LONG_OPENING_CONTRACT", "off")),
    longArgues: modeOf(str("LONG_ARGUES", "off")),
    loopNamePayoff: bool("LOOP_NAME_PAYOFF", false),
    longVerdictStamps: bool("LONG_VERDICT_STAMPS", false),
    longGuideFormat: bool("LONG_GUIDE_FORMAT", false),
    guideChapterAction: bool("GUIDE_CHAPTER_ACTION", false),
    guideWeekly: bool("GUIDE_WEEKLY", false),
    guideWeeklyFile: str("GUIDE_WEEKLY_FILE", ""),
    gtaGuides: bool("GTA_GUIDES", false),
    gtaGuideShare: Math.min(1, Math.max(0, Number(str("GTA_GUIDE_SHARE", "0.5")) || 0)),
    gtaGuideFacts: str("GTA_GUIDE_FACTS", "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
    versusLong: bool("VERSUS_LONG", false),
    versusShare: Math.min(1, Math.max(0, Number(str("VERSUS_SHARE", "0.5")) || 0)),
    guideOwnFirst: bool("GUIDE_OWN_FIRST", true),
    retroEnabled: bool("RETRO_ENABLED", false),
    retroFile: str("RETRO_FILE", ""),
    retroMinIndexed: Math.min(1, Math.max(0, Number(str("RETRO_MIN_INDEXED", "0.95")) || 0)),
    retroMinHeard: Math.max(0, int("RETRO_MIN_HEARD", 400)),
    retroQuotesStory: Math.max(0, int("RETRO_QUOTES_STORY", 3)),
    retroQuotesOther: Math.max(0, int("RETRO_QUOTES_OTHER", 1)),
    retroQuotesMax: Math.max(0, int("RETRO_QUOTES_MAX", 40)),
    retroFootageScale: Math.max(0, Number(str("RETRO_FOOTAGE_SCALE", "1")) || 0),
    retroChapterFootageMax: Math.max(0, int("RETRO_CHAPTER_FOOTAGE_MAX", 150)),
    retroOwnFirst: bool("RETRO_OWN_FIRST", true),
    retroSandboxChapters: str("RETRO_SANDBOX_CHAPTERS", ""),
    longInWorldText: bool("LONG_INWORLD_TEXT", false),
    longWatermarkCrop: bool("LONG_WATERMARK_CROP", false),
    longWatermarkCropKeep: Math.min(0.95, Math.max(0.5, Number(str("LONG_WATERMARK_CROP_KEEP", "0.78")) || 0.78)),
    retroRemasterFootage: bool("RETRO_REMASTER_FOOTAGE", false),
    longMovingFirst: bool("LONG_MOVING_FIRST", false),
    longAccentStillSeconds: Math.min(8, Math.max(1.3, Number(str("LONG_ACCENT_STILL_SECONDS", "2.5")) || 2.5)),
    longIndexFirst: bool("LONG_INDEX_FIRST", false),
    longLineGames: bool("LONG_LINE_GAMES", false),
    longExactShots: bool("LONG_EXACT_SHOTS", false),
    shortExactShots: bool("SHORT_EXACT_SHOTS", false),
    longShowsSaidMin: Math.min(1, Math.max(0, Number(str("LONG_SHOWS_SAID_MIN", "0")) || 0)),
    longClipRemainders: bool("LONG_CLIP_REMAINDERS", false),
    longChapterFootage: bool("LONG_CHAPTER_FOOTAGE", false),
    funnelTest: bool("FUNNEL_TEST", false),
    funnelShare: Math.min(1, Math.max(0, Number(str("FUNNEL_SHARE", "0.5")) || 0)),
    funnelShorts: Math.min(3, Math.max(0, int("FUNNEL_SHORTS", 3))),
    funnelDays: Math.max(1, int("FUNNEL_DAYS", 3)),
    funnelClearDays: Math.max(0, int("FUNNEL_CLEAR_DAYS", 60)),
    longSamePictureMaxSeconds: int("LONG_SAME_PICTURE_MAX_SECONDS", 0),
    longStillMaxShows: Math.max(0, int("LONG_STILL_MAX_SHOWS", 2)),
    longMinMovingShare: Math.min(0.9, Math.max(0, Number(str("LONG_MIN_MOVING_SHARE", "0.5")) || 0)),
    longEntryClipTargets: Math.min(40, Math.max(1, int("LONG_ENTRY_CLIP_TARGETS", 24))),
    longHarvestFactor: Math.min(3, Math.max(0, Number(str("LONG_HARVEST_FACTOR", "1.3")) || 0)),
    longHarvestClipSeconds: Math.min(12, Math.max(4.8, Number(str("LONG_HARVEST_CLIP_SECONDS", "8")) || 8)),
    longMovingFill: bool("LONG_MOVING_FILL", true),
    longMovingMin: Math.min(0.95, Math.max(0, Number(str("LONG_MOVING_MIN", "0.6")) || 0)),
    longMovingRounds: Math.min(4, Math.max(0, int("LONG_MOVING_ROUNDS", 2))),
    longFootagePrecheck: precheckMode(process.env.LONG_FOOTAGE_PRECHECK) !== "off",
    longFootagePrecheckMode: precheckMode(process.env.LONG_FOOTAGE_PRECHECK),
    longFootageBareMax: Math.min(1, Math.max(0, Number(str("LONG_FOOTAGE_BARE_MAX", "0.25")) || 0)),
    longFootageSkipDays: Math.min(90, Math.max(0, int("LONG_FOOTAGE_SKIP_DAYS", 14))),
    archiveLongplays: bool("ARCHIVE_LONGPLAYS", true),
    archiveLongplayDir: str("ARCHIVE_LONGPLAY_DIR", ""),
    archiveLongplayMaxGb: Math.max(1, int("ARCHIVE_LONGPLAY_MAX_GB", 20)),
    archiveLongplayWindows: Math.min(12, Math.max(1, int("ARCHIVE_LONGPLAY_WINDOWS", 4))),
    archiveLongplayWindowSeconds: Math.min(600, Math.max(30, int("ARCHIVE_LONGPLAY_WINDOW_SECONDS", 150))),
    archiveLongplayLicensedOnly: bool("ARCHIVE_LONGPLAY_LICENSED_ONLY", false),
    longFootagePrecheckMin: (() => {
      const v = Number(str("LONG_FOOTAGE_PRECHECK_MIN", "0.5"));
      return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0.5;
    })(),
    steamEditions: bool("STEAM_EDITIONS", true),
    longTopupSteam: bool("LONG_TOPUP_STEAM", false),
    steamLookupRetry: str("STEAM_LOOKUP_RETRY", "")
      .split(",")
      .map(Number)
      .filter((n) => n > 0 && n <= 120)
      .slice(0, 3),
    storeTrailers: bool("STORE_TRAILERS", false),
    storeTrailersStores: str("STORE_TRAILERS_STORES", "playstation,xbox,epic,nintendo")
      .split(",")
      .map((x) => x.trim().toLowerCase())
      .filter((x) => ["playstation", "xbox", "epic", "nintendo"].includes(x)),
    storeTrailersMinFreeGb: Math.max(0, int("STORE_TRAILERS_MIN_FREE_GB", 20)),
    longNamedArt: bool("LONG_NAMED_ART", true),
    longNamedArtMax: Math.min(20, Math.max(0, int("LONG_NAMED_ART_MAX", 8))),
    longThinCardShare: Math.min(1, Math.max(0, Number(str("LONG_THIN_CARD_SHARE", "0.6")) || 0)),
    longCardShare: Number(str("LONG_CARD_SHARE", "0")) || 0,
    longStillXfadeFrames: int("LONG_STILL_XFADE_FRAMES", 9),
    longMinWpm: int("LONG_MIN_WPM", 0),
    soundCraft: {
      jl: bool("SOUND_JL_CUTS", true),
      pockets: bool("SOUND_GAME_POCKETS", true),
      foley: bool("SOUND_FOLEY", true),
      risers: bool("SOUND_RISERS", true),
      buttons: bool("SOUND_CHAPTER_BUTTONS", true),
      phrase: bool("SOUND_PHRASE_EDITS", true),
      voicePocket: bool("SOUND_VOICE_POCKET", true),
      voiceFx: bool("SOUND_VOICE_FX", true),
    },
    dryRun: bool("DRY_RUN", false),
    maxAttempts: int("MAX_ATTEMPTS", 3),
    remotionConcurrency: int("REMOTION_CONCURRENCY", 2),
    remotionGl,
    browserExecutable: str("REMOTION_BROWSER_EXECUTABLE"),
    renderSpeed: renderSpeedFrom(process.env),
  };
  if (cfg.legacyTokenDir) adoptLegacyYouTubeTokens(cfg);
  applyMetaLogin(cfg);
  return cfg;
}

/** The Meta login saved by /connect?account=meta: a never-expiring page token and the accounts it reaches. */
export interface MetaLogin {
  pageId: string;
  pageName?: string;
  pageToken: string;
  instagramAccountId?: string;
  granted: string[];
  declined: string[];
  savedAt: string;
}

export function readMetaLogin(file: string): MetaLogin | undefined {
  try {
    const j = JSON.parse(fs.readFileSync(file, "utf8")) as MetaLogin;
    return j?.pageToken && j?.pageId ? j : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Puts the saved Meta login in place of the .env tokens, everywhere the factory reads them (crossposting,
 * the community posts, the numbers poller). A page token reaches the page's Instagram account as well.
 * Called at start-up and again by the connect page, so a new login works without a restart.
 */
export function applyMetaLogin(
  cfg: Config,
  login: MetaLogin | undefined = cfg.metaLoginPath
    ? readMetaLogin(cfg.metaLoginPath)
    : undefined,
): boolean {
  if (!login) return false;
  cfg.facebookPageId = login.pageId;
  cfg.facebookPageToken = login.pageToken;
  cfg.instagramToken = login.pageToken;
  if (login.instagramAccountId)
    cfg.instagramAccountId = login.instagramAccountId;
  cfg.metaGranted = login.granted ?? [];
  return true;
}

/**
 * Reuses the YouTube login the Codex pipeline already has on this PC
 * (tokens/youtube_credentials.json + tokens/youtube_token.json) so the
 * channel never needs re-connecting. Explicit env values win.
 */
export function adoptLegacyYouTubeTokens(cfg: Config): void {
  const read = (f: string): any => {
    try {
      return JSON.parse(
        fs.readFileSync(path.join(cfg.legacyTokenDir, f), "utf8"),
      );
    } catch {
      return undefined;
    }
  };
  const creds = read("youtube_credentials.json");
  const client = creds?.installed ?? creds?.web;
  if (client && !cfg.googleClientId) {
    cfg.googleClientId = client.client_id ?? "";
    cfg.googleClientSecret = client.client_secret ?? "";
  }
  const token = read("youtube_token.json");
  const refresh =
    token?.refresh_token ??
    token?.credentials?.refresh_token ??
    token?.tokens?.refresh_token;
  if (refresh && !cfg.youtubeRefreshToken) cfg.youtubeRefreshToken = refresh;
}

/** Safe-to-log view: booleans for secrets, values for everything else. */
export function redactedConfig(c: Config): Record<string, unknown> {
  return {
    publicUrl: c.publicUrl,
    dataDir: c.dataDir,
    database: Boolean(c.databaseUrl),
    anthropicModel: c.anthropicModel,
    anthropicKey: Boolean(process.env.ANTHROPIC_API_KEY),
    codexLlm: c.codexLlm,
    codexCalls: c.codexCalls,
    codexVision: c.codexVision,
    codexGrammarFallback: c.codexGrammarFallback,
    claudeViaMax: c.claudeViaMax,
    maxWeekCapPercent: c.maxWeekCapPercent,
    apiCycleUsd: c.apiCycleUsd,
    apiReserveUsd: c.apiReserveUsd,
    maxForCodexSites: c.maxForCodexSites,
    factRepair: c.factRepair,
    shortFactRepair: c.shortFactRepair,
    whyAnswerCheck: c.whyAnswerCheck,
    whyPassFallback: c.whyPassFallback,
    letterWatchNames: c.letterWatchNames,
    longFactDiscipline: c.longFactDiscipline,
    visionPaidFallback: c.visionPaidFallback,
    voiceProvider: c.voiceProvider,
    localTtsUrl: c.localTtsUrl,
    elevenLabsFallback: Boolean(c.elevenLabsApiKey),
    discord: Boolean(c.discordWebhookUrl),
    youtubeOAuthClient: Boolean(c.googleClientId && c.googleClientSecret),
    youtubePrivacy: c.youtubePrivacy,
    dailyTarget: c.dailyTarget,
    shortsPerDayMax: c.shortsPerDayMax || "no cap",
    growthTests: c.growthTests,
    weeklyExplainedTest: c.weeklyExplainedTest && c.recapLong && c.longformEnabled,
    newsSlots: c.newsSlots.join(","),
    breaking: c.breakingEnabled
      ? `${c.breakingPerDay}/day, score>=${c.breakingScoreMin}, <=${c.breakingMaxAgeMinutes}min old${c.breakingBigScore ? `, one more at score>=${c.breakingBigScore}` : ""}`
      : "off",
    bigStories: c.bigStoryMode === "off"
      ? "off"
      : `${c.bigStoryMode}, size>=${c.bigStorySize}, up to ${c.bigStoryPerDay}/day, ${c.bigStoryMaxAgeHours}h window`,
    whySlots: c.whyEnabled ? c.whySlots.join(",") : "off",
    streamAsks: streamAsksSummary(c.streamAsks),
    semantic: semanticSummary(c.semantic),
    searchShorts: searchShortsSummary(c.searchShorts),
    subsLearn: subsLearnSummary(c.subsLearn),
    packaging: packagingSummary(c.packaging),
    liveClips: liveClipsSummary(c.liveClips),
    learn: learnSummary(c.learn),
    hud: hudSummary(c.hud),
    levers: leverSummary(c.levers),
    whySerial: c.whySerialEnabled
      ? `numbered, ${c.whyTargetSeconds ? `${c.whyTargetSeconds.min}-${c.whyTargetSeconds.max}s` : "default length"}${c.whyLengthAb ? " (30-35s on even UTC days, WHY_LENGTH_AB)" : ""}, home shelf ${Math.round(c.whyHomeShare * 100)}% (${c.whyHomeFranchises.join(", ")})`
      : "off",
    gtaFile: gtaFileSummary(c),
    callbacks: c.callbackShorts ? `on, the ${c.callbackSlot} Why slot (${c.callbackDays.join(",")})` : "off",
    gtaDaily: gtaDailySummary(c),
    streamWeekly: streamWeeklySummary(c.streamWeekly),
    challengeSeries: c.challenge.enabled ? `on, ends after ${c.challenge.quietDays} quiet days` : "off",
    premiereDocs: c.premiereDocs ? "on: marked documentaries upload private for the Studio premiere step" : "off",
    storyRecap: c.storyRecap.enabled
      ? `on: ${c.storyRecap.minHours}h of story streamed, ${c.storyRecap.minLines} heard lines${c.storyRecap.needEnd ? ", the end credits seen" : ""}`
      : "off",
    shortLengths: shortLengthsSummary(c.shortLengths, c.instagramMaxSeconds),
    runPremake: `${c.runPremakeHours}h ahead, upload ${c.runPremakeUploadHours}h before the slot`,
    runSpareSlots: (c.runSpareSlots.length ? c.runSpareSlots : c.whySlots).join(","),
    uploadRetry: `${c.uploadRetryMinutes} min apart, ${c.uploadMoves} move(s)`,
    breakingBumpScore: c.breakingBumpScore || "off",
    visionHold: c.visionHold,
    leonidaLink: c.leonidaLink,
    demandCheck: c.demandCheck,
    approvalMode: c.approvalMode,
    approvalTimeoutMinutes: c.approvalTimeoutMinutes,
    includeRumours: c.includeRumours,
    visionQa: c.visionQa,
    dryRun: c.dryRun,
  };
}

/** The Python that has Whisper on this machine: the PC's speech runtime or the Mac's MLX one. */
/**
 * The parallax environment, else the Whisper Python: D:/pulse-tools/parallax-venv on the PC (the runtime's
 * torch plus its own OpenCV and Pillow), ~/PulseFactory/parallax on the Mac (mac/migrate.sh prepare: torch,
 * transformers, OpenCV and Pillow on Apple's GPU). The Mac's Whisper environment has no OpenCV, so without
 * its own the stills stayed flat there.
 */
function defaultParallaxPython(): string {
  const venvs = [
    "D:/pulse-tools/parallax-venv/Scripts/python.exe",
    `${os.homedir()}/PulseFactory/parallax/bin/python`,
  ];
  return venvs.find((p) => fs.existsSync(p)) ?? defaultWhisperPython();
}

/** The Real-ESRGAN weights (PC: D:/pulse-tools/models/realesrgan; Mac: ~/PulseFactory/models/realesrgan). */
function defaultUpscaleModels(): string {
  const candidates = [
    "D:/pulse-tools/models/realesrgan",
    `${process.env.HOME ?? ""}/PulseFactory/models/realesrgan`,
  ];
  return candidates.find((p) => p && fs.existsSync(p)) ?? "";
}

function defaultWhisperPython(): string {
  const candidates = [
    "D:/pulse-tools/pulse-python-runtime/Scripts/python.exe",
    `${process.env.HOME ?? ""}/PulseFactory/asr/bin/python`,
  ];
  return candidates.find((p) => p && fs.existsSync(p)) ?? "";
}

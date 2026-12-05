// CALLBACK_SHORTS (owner, 4 Dec 2026: "We need to be making shorts like this, this one went mega viral"): the callback
// chain Short. One GTA VI detail (an Easter egg, a returning joke, a brand, a character or a mechanic) traced back
// through the earlier Rockstar games it came from, one game a line: the reel the owner sent (about 90k likes in a week)
// followed "Scooter Brothers!" from a 2008 GTA IV clip, to Trevor re-enacting it in GTA V, to the GTA VI app that
// brings your car. Only the format is taken: Pulse's own voice, captions and look, never the other channel's.
//
// Built on the Why lane's machinery rather than as a lane of its own: a callback is a Why episode (lane "news", a
// `why` block, so the writer, the fact check, the spoiler door, the voice, approval and upload are the Why's) with a
// `callback` block on its story. What this file adds, all pure:
//   - the chain library (callbacks.json beside package.json): every link carries its sources and its own footage pin,
//     and only links marked "verified" are ever said; an unsure link is left out, and a chain left with fewer than two
//     links, or without its GTA VI payoff, is never made;
//   - which chain is next (never one already made, only one whose clips are ready) and whether a Why slot is its slot;
//   - the writer's brief and the shape checks a draft must pass (hook 5-10 words, one game a beat in order, the loop
//     line calls back to the hook, a closing question, figures not number words, no em dash, no serial comma);
//   - the picture plan: each line shows its own game's pinned clip, the GTA VI payoff opens the Short and the loop
//     line cuts back to that same opening shot so the end runs into the start; a creator's clip carries its handle;
//   - the captions: one or two words at a time, small and centred low;
//   - "hear" moments: the original shout plays with its own sound while the narrator pauses (the voice is split
//     there and the words after it move on); every other moment of every clip is silent, so car radio never plays.
// The impure side (fetching and cutting the clips, the render) is src/callbackstep.ts.

import { z } from "zod";
import type { Word } from "./voice/elevenlabs.ts";
import { gameAliases } from "./sceneindex/spoilers.ts";

// ---- The library ----------------------------------------------------------------------------------------------------

const SourceSchema = z.object({
  outlet: z.string().min(1),
  url: z.string().url(),
});

/** Where a link's picture comes from: the owner's own stream recording first, else a YouTube upload, else a game's scene index. */
const PinSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("vod"),
    /** The Twitch VOD id in the recording's file name ("[v2945327407]"). */
    vod: z.string().regex(/^v\d+$/),
    start: z.number().nonnegative(),
    end: z.number().positive(),
    checked: z.boolean().default(true),
    /** true: the whole frame across the width over a blurred fill (the subject is off centre), never the centre crop. */
    fit: z.boolean().optional(),
  }),
  z.object({
    kind: z.literal("youtube"),
    id: z.string().regex(/^[\w-]{11}$/),
    start: z.number().nonnegative(),
    end: z.number().positive(),
    /** The creator's handle, shown while the clip plays ("@handle" only, never the channel's look). */
    credit: z
      .string()
      .regex(/^@[\w.-]+$/)
      .optional(),
    /** false until someone has watched the cut and confirmed the range shows the moment: the chain waits for it. */
    checked: z.boolean().default(true),
    fit: z.boolean().optional(),
  }),
  z.object({
    kind: z.literal("scene"),
    /** A scene index slug (data/sceneindex/<slug>), its proxy cut at the given seconds. */
    slug: z.string().min(1),
    start: z.number().nonnegative(),
    end: z.number().positive(),
    checked: z.boolean().default(true),
    fit: z.boolean().optional(),
  }),
]);
export type CallbackPin = z.infer<typeof PinSchema>;

const LinkSchema = z.object({
  /** The game as the factory names it ("Grand Theft Auto IV"). */
  game: z.string().min(1),
  /** Extra names the narration may use for it, past the usual aliases (gameAliases). */
  aliases: z.array(z.string()).default([]),
  year: z.number().int().min(1997).max(2100),
  /** What happened in this game, as the writer may say it: the verified fact only. */
  fact: z.string().min(10),
  /** "verified": two sources agree, or one primary or reputable source; anything else is left out of the Short. */
  status: z.enum(["verified", "unsure"]),
  sources: z.array(SourceSchema).default([]),
  clip: PinSchema,
  /** More of the same game, played after the clip in one file (the payoff often needs more than one moment). */
  extra: z.array(PinSchema).default([]),
  /** A moment heard with its own sound while the narrator pauses, in the source's own seconds (inside clip.start-clip.end); its words caption it. */
  hear: z
    .object({
      from: z.number().nonnegative(),
      to: z.number().positive(),
      words: z.string().min(1),
    })
    .optional(),
});
export type CallbackLink = z.infer<typeof LinkSchema>;

const ChainSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  /** The GTA VI detail traced ("Scooter Bros"). */
  detail: z.string().min(1),
  kind: z.enum(["easter_egg", "joke", "brand", "character", "mechanic"]),
  /** A steer for the hook; the writer makes its own 5-10 word line. */
  angle: z.string().min(10),
  /** Spoiler note for the writer: what must never be said (chapter, mission, story beats). */
  never_say: z.array(z.string()).default([]),
  status: z.enum(["ready", "held"]).default("ready"),
  links: z.array(LinkSchema).min(2),
});
export type CallbackChain = z.infer<typeof ChainSchema>;

export const CallbackLibrarySchema = z.object({
  chains: z.array(ChainSchema),
});

/** The library from its JSON text; a broken file is no library (pure). */
export function parseCallbackLibrary(text: string): {
  chains: CallbackChain[];
  problems: string[];
} {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (err) {
    return {
      chains: [],
      problems: [`callbacks file is not JSON: ${(err as Error).message}`],
    };
  }
  const parsed = CallbackLibrarySchema.safeParse(raw);
  if (!parsed.success)
    return {
      chains: [],
      problems: parsed.error.issues.map(
        (i) => `${i.path.join(".")}: ${i.message}`,
      ),
    };
  return { chains: parsed.data.chains, problems: [] };
}

export const PAYOFF_GAME = "Grand Theft Auto VI";

/** The links a Short may say: verified, with at least one source, in the order of their years (pure). */
export function sayableLinks(chain: CallbackChain): CallbackLink[] {
  return chain.links
    .filter((l) => l.status === "verified" && l.sources.length > 0)
    .filter((l) => l.clip.end > l.clip.start)
    .slice()
    .sort((a, b) => a.year - b.year);
}

/** Why a chain cannot be made, or [] when it can (pure). */
export function chainProblems(chain: CallbackChain): string[] {
  const out: string[] = [];
  if (chain.status !== "ready") out.push(`${chain.id} is held`);
  const links = sayableLinks(chain);
  if (links.length < 2)
    out.push(`${chain.id} has fewer than two verified links`);
  if (links.length > 4)
    out.push(
      `${chain.id} has more than four verified links (a Short has at most four beats)`,
    );
  const last = links.at(-1);
  if (!last || last.game !== PAYOFF_GAME)
    out.push(`${chain.id} does not end on its ${PAYOFF_GAME} payoff`);
  const games = links.map((l) => l.game);
  if (new Set(games).size !== games.length)
    out.push(`${chain.id} names a game twice`);
  for (const l of links) {
    if (l.hear && !(l.hear.to > l.hear.from))
      out.push(`${chain.id}: ${l.game}'s heard moment ends before it starts`);
    if (l.hear && l.hear.to - l.hear.from > 4)
      out.push(`${chain.id}: ${l.game}'s heard moment is over 4 seconds`);
    if (l.hear && (l.hear.from < l.clip.start || l.hear.to > l.clip.end))
      out.push(`${chain.id}: ${l.game}'s heard moment is outside its clip`);
  }
  return out;
}

/** Every pin of a link, the clip first (pure). */
export function linkPins(l: Pick<CallbackLink, "clip" | "extra">): CallbackPin[] {
  return [l.clip, ...(l.extra ?? [])];
}

/** A pin's cache key: the same clip is fetched once, whichever chain asks for it (pure). */
export function pinKey(pin: CallbackPin): string {
  const range = `${pin.start.toFixed(1)}-${pin.end.toFixed(1)}${pin.fit ? "_fit" : ""}`;
  if (pin.kind === "vod") return `vod_${pin.vod}_${range}`;
  if (pin.kind === "youtube") return `yt_${pin.id}_${range}`;
  return `scene_${pin.slug}_${range}`;
}

/**
 * The next chain to make (pure): a usable one never made before, whose every link's clip is on disk. Library order is
 * the owner's order, so the strongest chain goes first.
 */
export function nextChain(
  chains: CallbackChain[],
  made: ReadonlySet<string>,
  ready: (pin: CallbackPin) => boolean,
): CallbackChain | undefined {
  return chains.find(
    (c) =>
      !made.has(c.id) &&
      chainProblems(c).length === 0 &&
      sayableLinks(c).every((l) => linkPins(l).every((p) => p.checked && ready(p))),
  );
}

/** The clips still to fetch for the chains that could be made, in library order (pure). */
export function pinsToFetch(
  chains: CallbackChain[],
  made: ReadonlySet<string>,
  ready: (pin: CallbackPin) => boolean,
): CallbackPin[] {
  const seen = new Set<string>();
  const out: CallbackPin[] = [];
  for (const c of chains) {
    if (made.has(c.id) || chainProblems(c).length) continue;
    for (const l of sayableLinks(c))
      for (const p of linkPins(l)) {
        const k = pinKey(p);
        if (seen.has(k) || ready(p)) continue;
        seen.add(k);
        out.push(p);
      }
  }
  return out;
}

/** Whether a Why slot (local "HH:MM") on a weekday ("mon") is the callback's (pure). */
export function isCallbackSlot(
  cfg: {
    callbackShorts: boolean;
    callbackSlot: string;
    callbackDays: string[];
  },
  slot: string,
  weekday: string,
): boolean {
  return (
    cfg.callbackShorts &&
    cfg.callbackSlot === slot &&
    cfg.callbackDays.includes(weekday.toLowerCase().slice(0, 3))
  );
}

// ---- The story the writer gets ----------------------------------------------------------------------------------------

/** What the episode's story carries (StoryCluster.callback). */
export interface CallbackStory {
  id: string;
  detail: string;
  kind: CallbackChain["kind"];
  angle: string;
  never_say: string[];
  links: Array<
    Pick<
      CallbackLink,
      "game" | "aliases" | "year" | "fact" | "clip" | "extra" | "hear"
    > & { outlets: string[] }
  >;
}

export function callbackStory(chain: CallbackChain): CallbackStory {
  return {
    id: chain.id,
    detail: chain.detail,
    kind: chain.kind,
    angle: chain.angle,
    never_say: chain.never_say,
    links: sayableLinks(chain).map((l) => ({
      game: l.game,
      aliases: l.aliases,
      year: l.year,
      fact: l.fact,
      clip: l.clip,
      extra: l.extra,
      ...(l.hear ? { hear: l.hear } : {}),
      outlets: [...new Set(l.sources.map((s) => s.outlet))],
    })),
  };
}

/** The question the Why lane's writer answers for a callback (pure). */
export function callbackQuestion(story: CallbackStory): string {
  const first = story.links[0]!;
  return `Where does GTA 6's ${story.detail} come from? It goes back to ${shortName(first.game)} in ${first.year}.`;
}

/** "GTA IV" for "Grand Theft Auto IV" (pure). */
export function shortName(game: string): string {
  return game.replace(/^Grand Theft Auto:?\s*/i, "GTA ").trim();
}

/**
 * What the writer is told on top of the Why brief (pure). Where the two differ, this one wins: one game a beat, in
 * order, each beat saying only that game's verified fact.
 */
export function callbackBrief(
  story: CallbackStory,
  seconds?: { min: number; max: number },
): string {
  const s = seconds ?? { min: 35, max: 50 };
  const links = story.links
    .map(
      (l, i) =>
        `  ${i + 1}. ${shortName(l.game)} (${l.year}): ${l.fact}${l.hear ? ` [Here the clip itself is heard: "${l.hear.words}". The narrator stops for it, so this beat leads into that moment and never repeats the words.]` : ""} (sources: ${l.outlets.join(", ")})`,
    )
    .join("\n");
  return `This is a callback chain Short: one GTA 6 detail, ${story.detail}, traced back through the earlier Rockstar games it came from. It runs ${s.min} to ${s.max} seconds, and where this brief and the one above differ, this one wins.
The chain, verified, in order (say only these facts; nothing about these games beyond them):
${links}
Angle to start from: ${story.angle}
- hook: 5 to 10 words, the whole chain in one line that makes you want the answer, with a number written as a figure where it fits ("Rockstar has kept one GTA joke going for 18 years."). Never open with So, Today, Hey, Welcome or In this.
- beats: exactly ${story.links.length}, one per game above and in that order. Each beat names its own game (as "GTA IV", "GTA 5", "GTA 6" or the full name) and no other game, because the picture on that line is that game's clip. The ${shortName(PAYOFF_GAME)} beat is last and is the payoff.
- pulse_take: one line in your own voice, a friend's take with a bit of humour, at most one "I".
- loop_line: calls straight back to the hook's words so the end runs into the start on a replay (the last picture is the first one again).
- comment_question: one short question that asks the viewer which other deep cut Rockstar should bring back, in your own words.
- Numbers and years as figures (2008, 18), never written out. No em dashes. No comma before "and" or "or" in a list.
- You and I, contractions, like a friend telling you this on the sofa. Never call it an Easter egg hunt or a deep dive, never "fun fact".
${story.never_say.length ? `- Never say: ${story.never_say.join("; ")}.\n` : ""}- The YouTube title names GTA 6 and the detail, under 60 characters, no question mark.`;
}

// ---- Shape checks ---------------------------------------------------------------------------------------------------

const BAD_OPENERS = /^(so|today|hey|welcome|in this)\b/i;
const NUMBER_WORDS =
  /\b(eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)\b/i;
const STOP = new Set(
  "the a an and or but of to in on at for with from by is are was were be been it its it's this that these those you your i my me we our they their them he she his her one just still even back again same there here what who how why when where gta rockstar game games".split(
    " ",
  ),
);

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Whether a line names a game, by its aliases as whole words (pure). "GTA V" never matches "GTA VI". */
export function namesGame(
  text: string,
  game: string,
  extra: string[] = [],
): boolean {
  const names = [...gameAliases(game), ...extra, shortName(game)];
  return names.some((a) =>
    new RegExp(`(?<![\\p{L}\\p{N}])${esc(a)}(?![\\p{L}\\p{N}])`, "iu").test(
      text,
    ),
  );
}

const contentWords = (t: string) =>
  t
    .toLowerCase()
    .replace(/['’]s\b/g, "")
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length >= 3 && !STOP.has(w));

export interface CallbackScriptLike {
  hook: string;
  beats: Array<{ narration: string }>;
  pulse_take: { narration: string };
  loop_line: string;
  comment_question?: string;
  youtube: { title: string };
}

/**
 * The rules a callback cannot go out without (pure): one beat per link, in order, each naming its own game and only the
 * payoff beat naming GTA 6, because each line's picture is its link's clip. A draft still failing these after its
 * rewrite is dropped (src/pipeline.ts stepScript), never rendered over the wrong game.
 */
export function callbackHardProblems(
  sc: Pick<CallbackScriptLike, "beats">,
  story: CallbackStory,
): string[] {
  const out: string[] = [];
  if (sc.beats.length !== story.links.length)
    out.push(
      `A callback has exactly ${story.links.length} beats, one per game in order (${story.links.map((l) => shortName(l.game)).join(", ")}); this draft has ${sc.beats.length}.`,
    );
  sc.beats.forEach((b, i) => {
    const link = story.links[i];
    if (!link) return;
    if (!namesGame(b.narration, link.game, link.aliases))
      out.push(
        `Beat ${i + 1} is the ${shortName(link.game)} beat and must name ${shortName(link.game)}: its picture is that game's clip.`,
      );
    for (const other of story.links)
      if (
        other !== link &&
        namesGame(b.narration, other.game, other.aliases) &&
        !namesGame(b.narration, link.game, link.aliases)
      )
        out.push(
          `Beat ${i + 1} names ${shortName(other.game)} instead of ${shortName(link.game)}.`,
        );
    // A beat before the payoff never names the payoff game: its picture is an older game's clip.
    if (i < story.links.length - 1 && namesGame(b.narration, PAYOFF_GAME))
      out.push(
        `Beat ${i + 1} (${shortName(link.game)}) also names GTA 6; keep GTA 6 for the last beat, where its clip plays.`,
      );
  });
  return out;
}

/** "No serial comma" (pure): a short list of three ending ", and x" or ", or x"; two clauses joined by ", and" pass. */
export function serialComma(text: string): boolean {
  return /(?:^|[\s(])[\w'-]+(?: [\w'-]+)?, [\w'-]+(?: [\w'-]+)?, (?:and|or) [\w'-]+(?: [\w'-]+)?(?=[.!?,;:]|$)/i.test(
    text.trim(),
  );
}

/** A number written as a word where a figure belongs (pure); "7.5 million" and "350,000" are figures already. */
export function wordedNumber(text: string): boolean {
  if (NUMBER_WORDS.test(text)) return true;
  return /(?<![\d.,]\s?)\b(hundred|thousand|million)\b/i.test(text.replace(/\d[\d.,]*\s+(hundred|thousand|million)/gi, ""));
}

/** The callback's house rules on a draft; each problem is said so the writer can fix it (pure). */
export function callbackProblems(
  sc: CallbackScriptLike,
  story: CallbackStory,
): string[] {
  const out: string[] = [...callbackHardProblems(sc, story)];
  const hookWords = sc.hook.trim().split(/\s+/).filter(Boolean).length;
  if (hookWords < 5 || hookWords > 10)
    out.push(
      `The callback hook is 5 to 10 words; "${sc.hook}" is ${hookWords}.`,
    );
  if (BAD_OPENERS.test(sc.hook.trim()))
    out.push(
      `The hook opens with a filler word ("${sc.hook.trim().split(/\s+/)[0]}"); open on the claim itself.`,
    );
  const hookSet = new Set([
    ...contentWords(sc.hook),
    ...contentWords(story.detail),
  ]);
  if (!contentWords(sc.loop_line).some((w) => hookSet.has(w)))
    out.push(
      `The loop line must call back to the hook (reuse one of its words) so the end runs into the start; "${sc.loop_line}" does not.`,
    );
  const q = sc.comment_question?.trim() ?? "";
  if (!q || !q.endsWith("?"))
    out.push(
      "A callback ends on a comment question: ask which other deep cut Rockstar should bring back.",
    );
  const all = [
    sc.hook,
    ...sc.beats.map((b) => b.narration),
    sc.pulse_take.narration,
    sc.loop_line,
    sc.youtube.title,
    q,
  ];
  const text = all.join(" \n ");
  if (/[—–]/.test(text))
    out.push("No em or en dashes anywhere; use a full stop or a comma.");
  const serial = all.find(serialComma);
  if (serial)
    out.push(
      `No serial comma: drop the comma before "and" or "or" in "${serial.trim()}".`,
    );
  const worded = all.find(wordedNumber);
  if (worded)
    out.push(
      `Numbers go as figures (18, 2008), not words: "${worded.trim()}".`,
    );
  if (!namesGame(sc.youtube.title, PAYOFF_GAME))
    out.push("The title names GTA 6.");
  if (/\?\s*$/.test(sc.youtube.title.trim()))
    out.push("The callback's title is a statement, not a question.");
  return out;
}

// ---- Captions (src/render/callbackcaptions.ts, so the render bundle needs nothing else) -------------------------

export { callbackCaptions, type CaptionChunk } from "./render/callbackcaptions.ts";

// ---- Heard moments --------------------------------------------------------------------------------------------------

export interface HearPlan {
  /** Where the voice is split (seconds in the voice file) and how much silence goes in there. */
  splits: Array<{ at: number; seconds: number }>;
  /** The words after each split, moved on by the silence before them. */
  words: Word[];
  /** Each heard moment in the final timeline, with the words captioned during it. */
  heard: Array<{ start: number; end: number; words: string; link: number }>;
  /** The voice's length after the splits. */
  durationSeconds: number;
}

/**
 * The heard moments placed after the beats that lead into them (pure): the voice is split at the end of beat i's last
 * word and the clip's own sound plays in the gap, so the narrator never talks over the shout.
 */
export function planHears(
  words: Word[],
  beatEnds: Array<number | undefined>,
  hears: Array<{ seconds: number; words: string } | undefined>,
  voiceSeconds: number,
  breath = 0.25,
): HearPlan {
  const splits: HearPlan["splits"] = [];
  const heard: HearPlan["heard"] = [];
  hears.forEach((h, i) => {
    const at = beatEnds[i];
    if (!h || at === undefined || !(h.seconds > 0)) return;
    splits.push({ at, seconds: h.seconds + 2 * breath });
  });
  splits.sort((a, b) => a.at - b.at);
  const shift = (t: number) =>
    t +
    splits.filter((s) => s.at <= t + 1e-6).reduce((n, s) => n + s.seconds, 0);
  let before = 0;
  for (const s of splits) {
    const link = hears.findIndex((h, i) => h && beatEnds[i] === s.at);
    heard.push({
      start: s.at + before + breath,
      end: s.at + before + s.seconds - breath,
      words: hears[link]!.words,
      link,
    });
    before += s.seconds;
  }
  return {
    splits,
    words: words.map((w) =>
      w.start >= (splits[0]?.at ?? Infinity) - 1e-6
        ? { ...w, start: shift(w.start), end: shift(w.end) }
        : w,
    ),
    heard,
    durationSeconds: voiceSeconds + splits.reduce((n, s) => n + s.seconds, 0),
  };
}

// ---- The picture plan -----------------------------------------------------------------------------------------------

export interface Span {
  /** "desk" (a second presenter's question) never happens in a callback; it plays the payoff clip like the take. */
  kind: "hook" | "beat" | "desk" | "take" | "loop";
  start: number;
  end: number;
}

export interface Shot {
  /** Which link's clip (index into the story's links). */
  link: number;
  /** Seconds into the clip file (the cut file starts at 0). */
  from: number;
  /** Seconds in the Short. */
  at: number;
  seconds: number;
  /** The clip's own sound is heard (a heard moment); every other shot is silent. */
  audible?: boolean;
}

/**
 * Which clip plays when (pure). The GTA VI payoff clip opens on the hook; beat i shows link i's clip; a heard moment
 * shows its clip at the heard seconds with sound; the take carries on with the payoff clip. The loop line plays the
 * payoff clip's stretch that ends exactly where the hook's shot begins (the hook starts that far into the clip), so
 * on a replay the last frame runs straight into the first; a payoff clip too short for that cuts back to its start.
 * Shots tile the whole Short with no gap, on whole frames, and a clip shorter than its span is played again from its
 * start rather than freezing or cutting to black.
 */
export function planShots(
  spans: Span[],
  heard: HearPlan["heard"],
  links: Array<{ seconds: number; hearFrom?: number }>,
  totalSeconds: number,
): Shot[] {
  const payoff = links.length - 1;
  const shots: Shot[] = [];
  const cursor = new Map<number, number>();
  const take = (
    link: number,
    at: number,
    seconds: number,
    from?: number,
    audible = false,
  ) => {
    const len = Math.max(0.5, links[link]!.seconds);
    let pos = from ?? cursor.get(link) ?? 0;
    // Whole frames: the span's ends are already on frames, and each run is cut to whole frames inside the clip.
    let f = Math.round(at * FPS);
    let left = Math.round(seconds * FPS);
    while (left > 0) {
      let room = Math.floor((len - pos) * FPS + 1e-6);
      if (room < 2) {
        pos = 0;
        room = Math.floor(len * FPS + 1e-6);
      }
      const run = Math.min(left, room);
      shots.push({
        link,
        from: round(pos),
        at: round(f / FPS),
        seconds: round(run / FPS),
        ...(audible ? { audible: true } : {}),
      });
      pos += run / FPS;
      f += run;
      left -= run;
    }
    cursor.set(link, pos);
  };
  // The timeline's pieces in order: spans, with heard moments cut in where they fall.
  type Piece = {
    start: number;
    end: number;
    link: number;
    from?: number;
    audible?: boolean;
  };
  const pieces: Piece[] = [];
  let beat = 0;
  const snap = (t: number) => Math.round(t * FPS) / FPS;
  const sorted = [...spans].sort((a, b) => a.start - b.start);
  // The seamless loop: the hook starts as far into the payoff clip as the loop line lasts, and the loop line plays the
  // clip from 0 up to there.
  const loop = sorted.at(-1)?.kind === "loop" ? sorted.at(-1)! : undefined;
  const loopSeconds = loop ? snap(totalSeconds) - snap(loop.start) : 0;
  const hookFrom = loop && links[payoff]!.seconds >= loopSeconds + 1 ? loopSeconds : 0;
  sorted.forEach((s, i) => {
    const link = s.kind === "beat" ? Math.min(beat++, payoff) : payoff;
    const start = i === 0 ? 0 : snap(s.start);
    const end = i === sorted.length - 1 ? snap(totalSeconds) : snap(sorted[i + 1]!.start);
    const opening = i === 0 ? { from: hookFrom } : s.kind === "loop" ? { from: 0 } : {};
    let from = start;
    for (const h of heard.filter((h) => h.start >= start && h.start < end)) {
      if (snap(h.start) > from)
        pieces.push({
          start: from,
          end: snap(h.start),
          link,
          ...(from === start ? opening : {}),
        });
      pieces.push({
        start: snap(h.start),
        end: snap(h.end),
        link: h.link,
        from: links[h.link]?.hearFrom ?? 0,
        audible: true,
      });
      from = snap(h.end);
    }
    if (end > from)
      pieces.push({
        start: from,
        end,
        link,
        ...(from === start ? opening : {}),
      });
  });
  for (const p of pieces)
    take(p.link, p.start, p.end - p.start, p.from, p.audible);
  return shots.filter((s) => s.seconds >= 0.02);
}

const round = (n: number) => Math.round(n * 1000) / 1000;
const FPS = 30;

/** Gaps or overlaps in a shot list (pure): a gap renders as black, so it must never happen. */
export function shotGaps(shots: Shot[], totalSeconds: number): string[] {
  const out: string[] = [];
  let t = 0;
  for (const s of [...shots].sort((a, b) => a.at - b.at)) {
    if (Math.abs(s.at - t) > 0.01)
      out.push(`${s.at > t ? "gap" : "overlap"} at ${t.toFixed(2)} s`);
    t = s.at + s.seconds;
  }
  if (Math.abs(t - totalSeconds) > 0.05)
    out.push(
      `shots end at ${t.toFixed(2)} s, not ${totalSeconds.toFixed(2)} s`,
    );
  return out;
}

/** Where in a link's file each creator's pin plays (pure): the pins are played one after another, cut to these lengths. */
export function creditSegments(
  pins: CallbackPin[],
  lens: number[],
): Array<{ from: number; to: number; text: string }> {
  const out: Array<{ from: number; to: number; text: string }> = [];
  let t = 0;
  pins.forEach((p, i) => {
    const len = lens[i] ?? p.end - p.start;
    if (p.kind === "youtube" && p.credit) out.push({ from: t, to: t + len, text: p.credit });
    t += len;
  });
  return out;
}

/**
 * The credit shown over each shot (pure): the handle of the creator whose pin is playing at that moment of the link's
 * file, Pulse's own footage and official footage nothing.
 */
export function shotCredits(
  shots: Shot[],
  segments: Array<Array<{ from: number; to: number; text: string }>>,
): Array<{ start: number; end: number; text: string }> {
  const out: Array<{ start: number; end: number; text: string }> = [];
  for (const s of [...shots].sort((a, b) => a.at - b.at)) {
    for (const g of segments[s.link] ?? []) {
      const a = Math.max(s.from, g.from);
      const b = Math.min(s.from + s.seconds, g.to);
      if (b - a < 0.02) continue;
      const start = round(s.at + (a - s.from));
      const end = round(s.at + (b - s.from));
      const last = out.at(-1);
      if (last && last.text === g.text && Math.abs(last.end - start) < 0.02) last.end = end;
      else out.push({ start, end, text: g.text });
    }
  }
  return out;
}

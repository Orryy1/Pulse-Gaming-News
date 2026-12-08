// The long-form lane: a weekly 16:9 "top ten" video in the gameranx and IGN
// mould, fifteen to twenty minutes, built from the same ranking machinery as the
// evergreen Short but with a paragraph per entry, an intro, an outro and
// chapters. Topics come from the evergreen candidate pool.

import { unnamedGameProblems } from "./linebrief.ts";
import {
  repeatedRoles,
  stockSegueProblems,
  voiceFor,
  voiceProblems,
  withSignOff,
  writingProblems,
} from "./voice.ts";
import { z } from "zod";
import { voiceTagsField } from "../voice/tags.ts";
import type { Llm } from "./llm.ts";
import { FootageSchema, type Script, type BeatVisual } from "./schema.ts";
import type { SteamFacts } from "../assets/steam.ts";
import { factsText } from "../assets/steam.ts";
import { placeFor } from "../render/places.ts";
import { REHOOK_RULE, rehookProblems, rehooksOf } from "./rehooks.ts";
import { reviseByEdits } from "./revise.ts";
import {
  OpenLoopSchema,
  groundOpenLoops,
  loopBrief,
  loopProblems,
  openLoopRule,
  placeOpenLoops,
  type LoopPlacement,
} from "./openloops.ts";
import {
  HookStackSchema,
  LONG_RULE_REVISIONS,
  LOOP_NAME_RULE,
  NO_LONG_RULES,
  hookStackProblems,
  hookStackRule,
  namedPayoffProblems,
  sentenceRule,
  sentenceShortfall,
  youRule,
  youShortfall,
  type LongRules,
} from "./longrules.ts";
import { DOC_BEAT_KINDS, groundBeats } from "./beats.ts";
import {
  ARGUES_PLAN_RULE,
  arguesEntryRule,
  entryWordRange,
  iShortfall,
  inviteProblems,
  thumbVerdictProblems,
  verdictLineProblems,
} from "./argues.ts";
import {
  OPENING_WORDS_MAX,
  openingLengthProblems,
  stockOpenerProblems,
} from "./longcontract.ts";
import {
  EvergreenTopicSchema,
  type EvergreenTopic,
  type EvergreenCandidate,
  FORMAT_TITLES,
} from "./evergreen.ts";

// The rankings that win a topic like ours run 13 to 67 minutes (Call of Duty campaigns ranked: 12:45 to
// 67:16, 373k to 1.55M views); our 5.5-minute version drew 2 views. Fifteen to twenty minutes now.
export const LONG_WORDS_MIN = 1800;
export const LONG_WORDS_MAX = 3200;
export const LONG_ENTRIES_MIN = 6; // some themes (mainline campaigns) honestly have six or seven
export const LONG_ENTRIES_MAX = 15;
export const LONG_ENTRY_WORDS_MIN = 130;
export const LONG_ENTRY_WORDS_MAX = 240;
export const LONG_INTRO_WORDS: [number, number] = [60, 140];
export const LONG_OUTRO_WORDS: [number, number] = [60, 150];

const HOUSE = `You write for Pulse Gaming News, a YouTube channel about video games.

${voiceFor("longform")}
Never invent release years, scores, prices or player counts: use the facts provided (Steam figures and the background notes) or long-established public knowledge. Opinions are framed as opinion.`;

export const GRAPHIC_KINDS = [
  "none",
  "stat",
  "date",
  "score",
  "list",
  "compare",
  // The documentary's explainers that need no source text beyond the narration (27 Oct 2026).
  "timeline",
  "span",
  "versus",
  "milestone",
  "reviews",
  "delay",
  // The wider suite (27 Oct 2026): places and charts the narration names.
  "map",
  "bars",
  "specs",
] as const;

/** One sentence's picture and graphic: the editor's shot list, line by line. */
export const MomentSchema = z.object({
  show: z
    .string()
    .describe(
      "What the picture should show while this sentence is spoken: the specific mission, character, place, weapon, vehicle, mechanic or moment it names, 3-12 words",
    ),
  keywords: z
    .array(z.string())
    .max(4)
    .describe("1-4 short search terms for that picture"),
  graphic: z.object({
    kind: z.enum(GRAPHIC_KINDS),
    primary: z
      .string()
      .describe(
        "stat: the figure as the narration says it, e.g. '1 billion dollars'; date: e.g. 'November 2009'; score: e.g. '94'; list, compare, timeline, versus, reviews: a 2-4 word heading; span: e.g. '13 years between games'; milestone: the record, 3-10 words; delay: what slipped, e.g. 'Release date'; map, bars, specs: a 2-5 word heading; none: empty",
      ),
    secondary: z
      .string()
      .describe(
        "stat/date/score: what it is, 2-6 words; milestone: the year; delay: the reason, 2-8 words, if the narration gives one; empty otherwise",
      ),
    items: z
      .array(z.string())
      .max(5)
      .describe(
        "list: 2-5 short items named in the narration; compare: exactly two 'label:value' rows taken from the narration; timeline: 2-5 'year: what happened' rows; span: the start and end year; versus: two game titles from this ranking's entries (listed), older first; reviews: 2-6 'Outlet: score' rows the narration says; delay: the original date then the new one; map: 1-3 real places the narration names (a city, state or country), e.g. 'Los Angeles'; bars: 2-6 'label: figure' rows the narration says; specs: 2-6 'label: value' technical rows the narration says; empty otherwise",
      ),
  }),
  emphasis: z
    .string()
    .describe(
      "0-4 words from this sentence to flash on screen as a kinetic caption (a name or phrase worth landing), or empty",
    ),
  person: z
    .string()
    .optional()
    .describe(
      "The character or real person this sentence is mainly about, by full name (e.g. 'Polina Petrova'), or empty",
    ),
  // The per-line brief (src/editorial/linebrief.ts, 5 Dec 2026): the game a line is about when it is not the entry's own,
  // so its picture shows that game, and what kind of thing the picture must show.
  other_game: z
    .string()
    .optional()
    .describe(
      "Only when this sentence talks about a different game than the entry's (a comparison, another entry, a sequel): that game's full title, so the picture shows it; empty otherwise",
    ),
  subject: z
    .enum(["moment", "mechanic", "character", "place", "comparison", "none"])
    .optional()
    .describe(
      "What the picture must show: a specific moment or scene, a mechanic being used, a character, a place, a comparison of two games, or none",
    ),
  // The sound editor's cue, as the documentary's shot list has it (src/editorial/beats.ts); since 31 Oct 2026.
  beat: z
    .enum(DOC_BEAT_KINDS)
    .optional()
    .describe(
      "The sound editor's cue, on at most 3 sentences of the entry, each carrying a figure, a quote or a superlative: reveal, key (the entry's single most important line, once), record, turn or quiet. Omit or 'none' otherwise",
    ),
});
export type Moment = z.infer<typeof MomentSchema>;
/** A documentary's shot list adds a full-screen quote, a timeline and real-world B-roll (src/editorial/documentary.ts). */
export type AnyMoment = Omit<Moment, "graphic"> & {
  /** VERSUS_LONG (src/versus.ts): which game this line's picture shows; "old" lines are gathered from the old game. */
  game?: "old" | "new";
  graphic: Omit<Moment["graphic"], "kind"> & {
    kind:
      | Moment["graphic"]["kind"]
      | "quote"
      | "timeline"
      | "headline"
      | "delay"
      | "span"
      | "reviews"
      | "versus"
      | "source"
      | "milestone"
      | "people"
      | "map"
      | "bars"
      | "share"
      | "specs"
      | "lineage"
      | "verdict";
    /** Shown as the record itself, full frame, with its credit (src/editorial/evidence.ts, DOC_EVIDENCE). */
    evidence?: import("./evidence.ts").Evidence;
  };
  broll?: string;
  /** The sound editor's cue for the sentence (src/editorial/documentary.ts DOC_BEAT_KINDS). */
  beat?: "none" | "reveal" | "key" | "record" | "turn" | "quiet";
  /** A documentary sentence's filler visual (src/assets/fillers.ts), chosen after the sentence top-up. */
  filler?: import("../render/fillerplan.ts").MomentFiller;
};

/** Sentences as the narration is split for moments and on-screen timing. */
export function sentencesOf(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+(?=[A-Z0-9"“'‘])/)
    .map((x) => x.trim())
    .filter(Boolean);
}

export const LongformEntrySchema = z.object({
  rank: z
    .number()
    .int()
    .min(1)
    .describe("1 is the best; ranks are spoken from the bottom up"),
  game_title: z.string().describe("Exact official title"),
  steam_search_term: z
    .string()
    .describe("Steam store search term, or empty if the game is not on Steam"),
  year: z.number().describe("Original release year"),
  platforms: z.string().describe("Short platform list, e.g. 'PC, PS5, Xbox'"),
  narration: z
    .string()
    .describe(
      `${LONG_ENTRY_WORDS_MIN}-${LONG_ENTRY_WORDS_MAX} spoken words: what the game is and when it landed, one specific detail a fan would nod at, why it sits at this rank by the criterion`,
    ),
  verdict_chip: z.string().describe("1-4 words of punch, shown on the card"),
  footage: FootageSchema,
  moments: z
    .array(MomentSchema)
    .describe(
      "Exactly one per sentence of narration, in order: what the picture shows while that sentence is spoken",
    ),
});

export const LongformScriptSchema = z.object({
  theme: z.string(),
  title: z.string().describe("On-screen title, 3-8 words"),
  criterion: z
    .string()
    .describe("The one criterion the ranking uses, as a short on-screen line"),
  intro: z.object({
    narration: z
      .string()
      .describe(
        "60-140 spoken words: a cold-open fact, the premise and the criterion, and one promised surprise in the order",
      ),
    on_screen: z.string().describe("3-8 word kicker under the title"),
    hook_stack: HookStackSchema.optional().describe(
      "Only when the brief asks for a stacked hook: its parts as the intro says them; a chapter is an entry, numbered in the order it's spoken",
    ),
  }),
  open_loops: z
    .array(OpenLoopSchema)
    .max(8)
    .optional()
    .describe(
      "Only when the brief asks for them: questions the intro or an entry raises and a later entry answers; chapter numbers count entries in the order they're spoken",
    ),
  entries: z
    .array(LongformEntrySchema)
    .min(LONG_ENTRIES_MIN)
    .max(LONG_ENTRIES_MAX)
    .describe("Spoken from the lowest rank to number one"),
  outro: z.object({
    narration: z
      .string()
      .describe(
        "60-150 spoken words: why number one wins by the criterion, the top three in a line, and one honest line about the ranking's hardest call",
      ),
    on_screen: z.string().describe("3-8 word summary of the pick"),
  }),
  youtube: z.object({
    title: z
      .string()
      .describe(
        "Under 60 characters, front-loads the franchise, e.g. 'Every Resident Evil Game Ranked Worst to Best'",
      ),
    description: z
      .string()
      .describe(
        "3-5 sentences. No hashtags, no timestamps (chapters are added automatically)",
      ),
    tags: z.array(z.string()),
    thumb_text: z
      .string()
      .describe(
        "2-5 words in capitals for the thumbnail that open a question the title answers; never the title's own words again (at most one of them), and that make sense to someone who has not watched (no bare ranks like 'HALO 2 AT 5?'): 'NOT SAN ANDREAS?', 'ONE IS A MISTAKE', 'NUMBER 1 SURPRISED US'. In a study of 1,598 gaming thumbnails, short hook text beat restated titles, dates and 'Top 10' labels",
      )
      .optional(),
  }),
  claims: z.array(
    z.object({
      claim: z.string(),
      source: z
        .string()
        .describe("'steam facts', 'wikipedia' or 'public knowledge'"),
    }),
  ),
});
export type LongformScript = z.infer<typeof LongformScriptSchema> & {
  /** The open loops pinned to their sentences, for the render's callback cues (LONG_OPEN_LOOPS_MAX). */
  placed_loops?: LoopPlacement[];
};

/** How the writers are steered by the settings (src/config.ts). */
export interface LongformOptions {
  /** LONG_PUNCHY_HOOK: the intro opens on a 5-10 word line, a Short's hook length (the cold open shows it). */
  punchyHook?: boolean;
  /** DOC_SOUND_BEATS: the shot list marks the sound editor's beats, grounded as a documentary's are. */
  soundBeats?: boolean;
  /** The long-video rules this script runs under (src/editorial/longrules.ts). */
  rules?: LongRules;
  /**
   * LONG_ARGUES (src/editorial/argues.ts): "fix" gives the plan and every entry the argument's rules (the fight inside
   * 30 s, a verdict thumbnail, unequal time, an "I" verdict closing each entry) and sends a miss back once. "check" and
   * "off" write as before; the pipeline measures in "check".
   */
  argues?: "off" | "check" | "fix";
  /**
   * LONG_OPENING_CONTRACT: a ranking is a long video too, so with either setting on "fix" its intro is held to the
   * contract's 90 words (openingCapOn).
   */
  contract?: "off" | "check" | "fix";
  /** LONG_FACT_DISCIPLINE (src/editorial/longfacts.ts): no sourceless absolutes, firsts, methods, "every" titles or card figures. */
  discipline?: boolean;
}

/**
 * LONG_FACT_DISCIPLINE: the trust line names the rule, never sources or tests the facts do not hold. The old line
 * ("what was weighed: sales, reviews, how each plays now") became, on 22 Nov 2026, "All of this comes from launch
 * reviews, the sales figures the studio has reported, patch histories and how each game runs on today's hardware".
 */
const DISCIPLINE_TRUST =
  "the rule, applied the same way to every entry; never a list of sources or tests such as reviews, sales figures, patch histories or hardware, and never a claim to have played them";
const DISCIPLINE_TRUST_STACK =
  "The trust line names the rule the order is judged by, never what it is based on (no reviews, sales, patch histories or tests unless the facts given hold them), and never a claim to have played them.";
/** LONG_FACT_DISCIPLINE: the shot list's cards. */
const DISCIPLINE_CARD_RULE =
  "A graphic shows only this game: never another game's name or year on a stat, date, score or milestone, and a milestone is a record or a first only when the sentence says so from the facts. No lengths or times ('a few hours', 'one evening') on a card.";

/** The writers' rules under LONG_FACT_DISCIPLINE: the plan and each entry get them. */
export const DISCIPLINE_WRITER_RULE = `Fact discipline (a fact-check reads every line, card, title and description against the facts given):
- No absolute or superlative the facts don't state: never, always, only, every other, no other, the whole way, exactly what. Say "rarely", "one of the few", "most".
- No "first" across a series or the industry ("the first God of War not made by Santa Monica") unless the facts say it: spin-offs, handheld and mobile games count as earlier entries.
- Never say what the ranking is based on (launch reviews, sales figures, patch histories, hardware tests, how each runs on today's hardware). Give the rule the order is judged by, never a list of sources or tests.
- Title and description: no "Every" or "All" unless the facts list the whole series and every one is ranked. Say the count instead ("12 2D Mario Games, Ranked").
- A mechanic is described only as the facts or the game itself show it: never "so you could see exactly what they saw".
- A card shows only this game's own name, its own dates and figures that appear in its facts; no lengths or times ("a few hours", "one evening") unless the facts give them.`;

/** Whether a ranking's intro is held to the contract's 90-word cap while it's written (pure). */
export function openingCapOn(
  opts: Pick<LongformOptions, "argues" | "contract">,
): boolean {
  return opts.contract === "fix" || opts.argues === "fix";
}

/**
 * A ranking's rules under the 90-word opening cap (pure): the contract supersedes the stacked hook (LONG_HOOK_STACK),
 * so the hook stack is 0 there; otherwise the rules come back unchanged.
 */
export function rankingRules(
  rules: LongRules,
  opts: Pick<LongformOptions, "argues" | "contract">,
): LongRules {
  return openingCapOn(opts) && rules.hookStack
    ? { ...rules, hookStack: 0 }
    : rules;
}

/** The intro's first-line rule: a Short's 5-10 word hook (LONG_PUNCHY_HOOK) or the older "under 15 words". */
export function hookRule(punchy = false): string {
  return punchy
    ? "The first sentence is the most surprising concrete fact or image in the whole ranking, 5-10 words, as a Short's hook would say it: it is also the line the opening card shows"
    : "The first sentence is the most surprising concrete fact or image in the whole ranking, under 15 words";
}

/** The intro's word range: a stacked hook has more to say (LONG_HOOK_STACK). */
export function introWords(
  rules: LongRules = NO_LONG_RULES,
  capped = false,
): [number, number] {
  if (capped) return [40, OPENING_WORDS_MAX];
  return rules.hookStack ? [90, 200] : LONG_INTRO_WORDS;
}

/** The rule lines a ranking's writer gets, when the rules are on. */
function ruleLines(rules: LongRules): string {
  return [
    rules.youFloor ? youRule(rules.youFloor) : "",
    rules.sentenceGate ? sentenceRule(rules.sentenceGate) : "",
    rules.namePayoff ? LOOP_NAME_RULE : "",
  ]
    .filter(Boolean)
    .map((x) => `\n${x}`)
    .join("");
}

export function longformPrompt(opts: LongformOptions = {}): string {
  const rules = opts.rules ?? NO_LONG_RULES;
  const intro = rules.hookStack
    ? `1. intro.narration: 110-190 words. ${hookStackRule(rules.hookStack, "ranking")}
Its first sentence is 5-10 words, the line the opening card shows. The surprises come from the order itself: a placement people will argue with, a detail about a named entry; a chapter number here counts entries in the order they're spoken. ${opts.discipline ? DISCIPLINE_TRUST_STACK : "The trust line says what was weighed (sales, reviews, how each plays now), never a claim to have played them."} The saved promise is number one, held to the end. No greeting, no channel name, no "welcome" or "today we're ranking".`
    : `1. intro.narration: 60-120 words, so entry one starts within about forty seconds. ${hookRule(opts.punchyHook)}. Then the rule in one sentence, naming two or three things every game is judged on (how it plays now, what it changed, whether it holds up), in your own words, and why the viewer can trust the order (${opts.discipline ? DISCIPLINE_TRUST : "what was weighed: sales, reviews, how each plays now; never a claim to have played them"}). Then say plainly that number one is held to the end and that at least one placement will be argued with. No greeting, no channel name, no "welcome" or "today we're ranking": in a study of 1,573 long gaming videos, a greeting or brand line came first in 15 of the 50 weakest and 1 of the 50 strongest.`;
  const sentencesWanted = rules.sentenceGate
    ? "ten to sixteen short sentences"
    : "six to ten sentences";
  const loops = rules.loopsMax
    ? `\n${openLoopRule({ max: rules.loopsMax, coldOpen: Math.max(2, rules.hookStack), what: "ranking" })} Here a chapter number counts entries in the order they're spoken, so the lowest rank is chapter 1.`
    : "";
  return `${HOUSE}

Write a long-form ranking video of ${LONG_WORDS_MIN}-${LONG_WORDS_MAX} spoken words in total, fifteen to twenty minutes when read at a natural pace.
Structure:
${intro}
2. entries: ${LONG_ENTRIES_MIN}-${LONG_ENTRIES_MAX}, spoken from the lowest rank to number one. Each narration is ${LONG_ENTRY_WORDS_MIN}-${LONG_ENTRY_WORDS_MAX} words, ${sentencesWanted}: what the game is and when it landed, the story around it (how it was made or received, from the facts given or long-established knowledge), two specific details a fan would nod at (a mechanic, a level, a moment), the fair counterpoint, and why it sits here, argued against its neighbor ("above Vice City because...", "below San Andreas, and here's the one thing that kept it there"), never a plot synopsis followed by praise words. Commit to every call: no "arguably", "for our money" or "it's hard to say". Numbers come as a contrast (a figure and the fact that undercuts it), never a list of stats. Place one deliberate surprise somewhere in the order and defend it. The last line hands over to the next entry. Vary the sentence openings; never start two entries the same way. verdict_chip is 1-4 words. footage names the trailer moment to show, with 1-4 keywords.
${REHOOK_RULE} In a ranking that means about one per entry, often the line that hands over to the next entry ("So why does the 'bad' one land this high?"), and one near the end of the intro.
3. outro.narration: 60-150 words. Why number one wins by the rule, the top three in one line, the ranking's hardest call, honestly, the one placing you're least sure of, and a last line that returns to the image or fact the intro opened on. It asks nothing of the viewer: no sentence inviting comments.
The YouTube title names the franchise and the promise in plain words (${opts.discipline ? `"11 GTA Games Ranked, and Number One Isn't San Andreas"` : `"Every GTA Game Ranked, and Number One Isn't San Andreas"`}); leave out years and "top 10" counts unless the count is the point, and never "changed gaming forever".
Keep every number to the Steam facts provided or long-established knowledge. List every factual claim in "claims".
4. moments: for every entry, exactly one per sentence of its narration, in order. This is the picture editor's shot list. "show" names the precise thing on screen while that sentence is spoken (the mission, the character, the map, the weapon, the twist), never a generic "gameplay". About half the moments carry a graphic: a stat, date or score the sentence says, a short list of things it names, or a two-row compare. Every figure in a graphic must appear in that entry's narration. "emphasis" lands a name or phrase from the sentence on screen in about a third of the moments; leave it empty when the moment has a graphic.${ruleLines(rules)}${loops}${opts.discipline ? `\n${DISCIPLINE_WRITER_RULE}` : ""}`;
}

export function longformTopicPrompt(): string {
  return `${HOUSE}

You are planning a weekly long-form ranking video, fifteen to twenty minutes: "Every Resident Evil game ranked worst to best", "Top 10 open-world games of the 2010s". Pick the candidate that gives the strongest ten-entry ranking for cold viewers: a franchise or theme with eight to twelve well-known entries, strong feelings, recognisable box art and a clear criterion. Always choose the "ranking" format.
Avoid topics the channel covered in the last six months (listed). Return candidate_index -1 if nothing is strong enough.`;
}

export async function selectLongformTopic(
  llm: Llm,
  candidates: EvergreenCandidate[],
  covered: string[],
  /** What viewers are watching on YouTube now and what they asked us to rank. */
  demand = "",
): Promise<EvergreenTopic> {
  const topic = await llm.structured({
    site: "longform.topic",
    tier: "mid",
    system: longformTopicPrompt(),
    content: `Candidates:\n${candidates.map((c, i) => `${i}. ${c.name} (${c.source}${c.note ? `: ${c.note}` : ""})`).join("\n")}\n\nCovered in the last six months:\n${covered.map((c) => `- ${c}`).join("\n") || "- none"}${demand ? `\n\n${demand}\n\nWhen two candidates are equally strong, prefer the franchise that is trending above or that viewers asked for.` : ""}\n\nFormat: ranking ("${FORMAT_TITLES.ranking}")`,
    schema: EvergreenTopicSchema,
    effort: "low",
  });
  return { ...topic, format: "ranking" };
}

/** The ranking itself, before any entry is written: the order, the framing and the packaging. */
export const LongformPlanSchema = LongformScriptSchema.omit({
  entries: true,
  claims: true,
}).extend({
  entries: z
    .array(
      LongformEntrySchema.pick({
        rank: true,
        game_title: true,
        steam_search_term: true,
        year: true,
        platforms: true,
        verdict_chip: true,
      }).extend({
        angle: z
          .string()
          .describe(
            "The one specific detail a fan would nod at and why it sits at this rank, 1-2 sentences of notes (not narration)",
          ),
      }),
    )
    .min(LONG_ENTRIES_MIN)
    .max(LONG_ENTRIES_MAX)
    .describe("Spoken from the lowest rank to number one"),
});
export type LongformPlan = z.infer<typeof LongformPlanSchema>;

/**
 * Every line about a game says which game (5 Dec 2026): "that one" over a sentence about Terraria left its picture to
 * guess, and the indie ranking showed the entry's own footage there. Measured by src/editorial/linebrief.ts unnamedGameProblems.
 */
export const NAME_OTHER_GAMES_RULE = `Whenever a sentence talks about a game other than this entry (another entry, a sequel, a game it is compared with), name that game by its title in that same sentence. Never "that one", "this one", "the sequel", "its predecessor" or "the former" for a game: the picture editor shows the game the sentence names.`;

/** One entry's spoken paragraph with its shot list. */
export const LongformEntryBodySchema = LongformEntrySchema.pick({
  year: true,
  narration: true,
  footage: true,
}).extend({
  claims: LongformScriptSchema.shape.claims,
});

function planPrompt(opts: LongformOptions = {}): string {
  return `${longformPrompt(opts)}${opts.argues === "fix" ? `\n${ARGUES_PLAN_RULE}` : ""}${openingCapOn(opts) ? `\nThe intro is at most ${OPENING_WORDS_MAX} spoken words (this overrides the intro length above).` : ""}

This step plans the video only: the order, the intro, the outro and the packaging. For each entry give its rank, title, year, platforms, verdict_chip and an "angle": brief notes on the detail and the reason it sits there. The entry paragraphs and shot lists are written in a later step from your plan.`;
}

function entryPrompt(
  rules: LongRules = NO_LONG_RULES,
  argues?: [number, number],
  discipline = false,
): string {
  return `${HOUSE}

You are writing one entry of a long-form ranking video, from the plan you are given. The narration is ${LONG_ENTRY_WORDS_MIN}-${LONG_ENTRY_WORDS_MAX} spoken words (count them), ${rules.sentenceGate ? "ten to sixteen short sentences" : "three to five sentences"}: what the game is and when it landed, the specific detail from the plan, and why it sits at this rank by the criterion. It starts by naming the rank and the game in a fresh way: never open the way an earlier entry opened (they are listed). Say the game's full title once, then the short form people use; a person's role goes with their first mention in the video only. In the whole video "we think" comes at most twice and "in fairness" and "which, fair" once each at most. footage names an in-game moment to show, with 1-4 keywords.
${REHOOK_RULE} In one entry that means one such line, often the last one handing over to the next entry; never reuse the wording of a re-hook already in the video (they are listed).
${NAME_OTHER_GAMES_RULE}
List every factual claim in this entry in "claims".${ruleLines(rules)}${argues ? `\n${arguesEntryRule(argues)}` : ""}${discipline ? `\n${DISCIPLINE_WRITER_RULE}` : ""}`;
}

/** The shot list for one entry: as many moments as the narration has sentences, numbered to match. */
export function momentsSchema(count: number) {
  return z.object({
    moments: z
      .array(MomentSchema)
      .min(count)
      .max(count)
      .describe(`Exactly ${count}: moment 1 for sentence 1, and so on`),
  });
}

const MOMENTS_PROMPT = `You are the picture editor for a long-form gaming ranking video. You get one entry's narration as numbered sentences and return exactly one moment per sentence, in the same order.
"show" names the precise in-game thing on screen while that sentence is spoken: the mission, the character, the place, the weapon, the vehicle, the set piece, the twist. It is always a moment from the game itself, never a title card, logo, menu, store page, launcher, box art, review score screen or anything made of text, and never a generic "gameplay".
keywords: 1-4 short search terms for that moment (a mission name, a character, a place).
About half the moments carry a graphic: a stat, date or score the sentence says, a short list of things it names, or a two-row compare. Every figure in a graphic must appear in that sentence. Never make a graphic of the entry's rank or place on the list: the rank card already shows it. "emphasis" lands a complete name or phrase from the sentence on screen ("Captain Price", "No Russian") in about a third of the moments, never a fragment like "series at"; leave it empty when the moment has a graphic.
Richer graphics when a sentence calls for one: a timeline when it moves through years; a span when it measures a gap in years; a versus when it compares this game with another entry in the ranking (both titles from the list given); a milestone for a record or a first; reviews when it gives critics' scores; a delay when a date slipped. Same rule: every figure must appear in that sentence.
"other_game": when a sentence talks about a game other than this entry (a comparison, another entry in the ranking, a sequel, a game it borrowed from), that game's full title, and "show" names the exact moment of THAT game; the picture then shows that game, never this entry's footage. Leave it empty when the sentence is about this entry.
"subject": what the picture must demonstrate: "moment" (a specific scene: "the tram ride into Black Mesa at the start"), "mechanic" (the mechanic in use: "the gravity gun pulling a radiator"), "character", "place", or "comparison" (both games). A line about how a game plays shows that mechanic being played; a line about a scene shows that scene.
"person": when a sentence is mainly about one character or real person, give their full name ("Polina Petrova", "Viktor Reznov") so a portrait can remind viewers who they are, and leave the graphic as none for that moment; otherwise leave it empty.`;

/** The sound editor's line, added to the shot-list prompt when DOC_SOUND_BEATS is on (the documentary's rule). */
export const RANK_BEATS_RULE = `"beat" is the sound editor's cue, on at most 3 sentences in the entry and only where the sentence itself carries a figure, a quote or a superlative: "key" once, on the line that decides the entry's place; "reveal" on a surprise the sentence lands; "record" on a first, biggest or fastest; "turn" where the argument changes direction; "quiet" on a reflective line to let breathe. Never on sentence 1, never on two sentences in a row; leave it out everywhere else.`;

/** One moment per sentence; a list that comes back short is padded from the sentences themselves so no sentence goes without a picture. */
export async function writeMoments(
  llm: Llm,
  game: string,
  narration: string,
  /** The ranking's other entries: a "versus" names one of these. */
  others: string[] = [],
  opts: LongformOptions = {},
): Promise<Moment[]> {
  const sentences = sentencesOf(narration);
  const n = Math.max(1, sentences.length);
  let got: Moment[] = [];
  for (let attempt = 0; attempt < 2 && got.length !== n; attempt++) {
    try {
      const r = await llm.structured({
        site: "longform.shots",
        tier: "mid",
        system: `${opts.soundBeats ? `${MOMENTS_PROMPT}\n${RANK_BEATS_RULE}` : MOMENTS_PROMPT}${opts.discipline ? `\n${DISCIPLINE_CARD_RULE}` : ""}`,
        content: `Game: ${game}${others.length ? `\nOther entries in this ranking: ${others.join("; ")}` : ""}\n\n${sentences.map((x, i) => `${i + 1}. ${x}`).join("\n")}\n\nReturn exactly ${n} moments.`,
        schema: momentsSchema(n),
        effort: "low",
        maxTokens: 6000,
      });
      got = r.moments;
    } catch {
      // A list of the wrong length fails the schema; the second try or the padding covers it.
    }
  }
  const pad = (i: number): Moment => ({
    show: `${game}: ${sentences[i] ?? game}`.slice(0, 120),
    keywords: [game],
    graphic: { kind: "none", primary: "", secondary: "", items: [] },
    emphasis: "",
    person: "",
  });
  const all = Array.from({ length: n }, (_, i) => got[i] ?? pad(i));
  // The beats are kept only where the sentence earns one (src/editorial/beats.ts groundBeats); off, none at all.
  if (!opts.soundBeats)
    return all.map((m) => {
      if (m.beat === undefined) return m;
      const { beat: _b, ...rest } = m;
      return rest;
    });
  return groundBeats(all, sentences).moments;
}

/**
 * Writes the ranking in steps: the plan, then each entry in turn (each sees the
 * ones before it, so openings never repeat). One long answer holding every
 * entry and its shot list sometimes stopped after the first entry; small
 * answers cannot run out halfway.
 */
export async function writeLongform(
  llm: Llm,
  topic: EvergreenTopic,
  factsFor:
    | Array<{ title: string; facts: SteamFacts }>
    | ((
        entries: LongformPlan["entries"],
      ) => Promise<Array<{ title: string; facts: SteamFacts }>>),
  feedback: string[] = [],
  /** How our earlier long videos held viewers, entry by entry (analytics.ts longLessons). */
  lessons = "",
  opts: LongformOptions = {},
): Promise<LongformScript> {
  // Under the 90-word cap a stacked hook can't fit: the contract's opening replaces it (rankingRules).
  if (opts.rules && openingCapOn(opts))
    opts = { ...opts, rules: rankingRules(opts.rules, opts) };
  // Steam facts given up front, or looked up once the plan names the games.
  let facts = Array.isArray(factsFor) ? factsFor : [];
  const factBlock = facts.length
    ? `\n\nFacts for entries: Steam figures and background notes (use these numbers, never others):\n${facts.map((f) => `- ${f.title}: ${factsText(f.facts)}`).join("\n")}`
    : "";
  const fb = feedback.length
    ? `\n\nA previous draft was rejected. Fix every one of these problems:\n${feedback.map((f) => `- ${f}`).join("\n")}`
    : "";
  const rules = opts.rules ?? NO_LONG_RULES;
  const brief = `Theme: ${topic.theme}\nWorking title: ${topic.title_idea}\nCriterion: ${topic.criterion}${lessons ? `\n\n${lessons}` : ""}`;
  let plan = await llm.structured({
    site: "longform.plan",
    system: planPrompt(opts),
    content: `${brief}${factBlock}${fb}`,
    schema: LongformPlanSchema,
    effort: "medium",
    maxTokens: 12000,
  });
  // A rule-led revision costs one call, and a video gets a few at most, so a writer that can't reach a floor can't
  // run up a bill; what still misses is a style warning (pipeline.ts).
  let revisions = LONG_RULE_REVISIONS;
  const loops = rules.loopsMax
    ? groundOpenLoops(plan.open_loops, plan.entries.length, {
        max: rules.loopsMax,
        coldOpen: Math.max(2, rules.hookStack),
      }).loops
    : [];
  const hookMisses = [
    ...hookStackProblems(
      plan.intro.narration,
      plan.intro.hook_stack,
      rules.hookStack,
      [],
    ),
    ...loopProblems(sentencesOf(plan.intro.narration), loops, 0),
    // LONG_ARGUES=fix: the fight named inside 30 s and the verdict on the thumbnail.
    ...(opts.argues === "fix"
      ? [
          ...inviteProblems(
            plan.intro.narration,
            plan.entries.map((x) => x.game_title),
          ),
          ...thumbVerdictProblems(
            plan.youtube?.thumb_text,
            plan.youtube?.title ?? plan.title,
            plan.entries.map((x) => x.game_title),
          ),
        ]
      : []),
    // A ranking is a long video: the contract's 90-word opening (LONG_OPENING_CONTRACT or LONG_ARGUES on fix).
    ...(openingCapOn(opts) ? openingLengthProblems(plan.intro.narration) : []),
  ];
  if (hookMisses.length) {
    revisions--;
    plan =
      (await reviseByEdits(llm, {
        site: "longform.plan",
        system: planPrompt(opts),
        content: `${brief}${factBlock}`,
        schema: LongformPlanSchema,
        draft: plan,
        problems: hookMisses,
        job: "ranking hook",
      })) ?? plan;
  }
  if (!Array.isArray(factsFor)) facts = await factsFor(plan.entries);
  const order = [...plan.entries].sort((a, b) => b.rank - a.rank);
  const outline = order
    .map((e) => `#${e.rank} ${e.game_title} (${e.year}): ${e.angle}`)
    .join("\n");
  const written: LongformScript["entries"] = [];
  const claims: LongformScript["claims"] = [];
  for (const e of order) {
    const own = facts
      .filter((f) => f.title === e.game_title)
      .map(
        (f) =>
          `Facts for this game: Steam figures and background notes (use these numbers, never others):\n${factsText(f.facts)}`,
      );
    const before = written
      .map((w) => `#${w.rank}: "${w.narration.split(/(?<=[.!?])\s/)[0]}"`)
      .join("\n");
    // The re-hooks already spoken, so no line comes round twice.
    const hooks = rehooksOf([
      plan.intro.narration,
      ...written.map((w) => w.narration),
    ]);
    const spokenAt = written.length + 1;
    // What this entry raises or answers, and any surprise the hook said it delivers.
    const owed = [
      loopBrief(loops, spokenAt),
      ...(plan.intro.hook_stack?.surprises ?? [])
        .filter((x) => x.chapter === spokenAt)
        .map(
          (x) =>
            `The intro promised this surprise and this entry pays it: "${x.tease}"`,
        ),
    ].filter(Boolean);
    const content = `${brief}\nTitle: ${plan.title}\n\nThe full ranking, spoken from the bottom up:\n${outline}\n\nWrite entry #${e.rank} of ${order.length}: ${e.game_title} (${e.year}, ${e.platforms}). Verdict chip: ${e.verdict_chip}. Notes: ${e.angle}${
      owed.length ? `\n\n${owed.join("\n")}` : ""
    }${
      own.length
        ? `

${own.join("\n")}`
        : ""
    }${
      before
        ? `

How the earlier entries opened (do not repeat these openings):
${before}`
        : ""
    }${
      hooks.length
        ? `

Re-hooks already in the video (never reuse their wording):
${hooks.map((h) => `- ${h}`).join("\n")}`
        : ""
    }${fb}`;
    // LONG_ARGUES=fix: time follows interest, so this entry's length depends on where it sits.
    const range =
      opts.argues === "fix"
        ? entryWordRange(written.length, order.length)
        : undefined;
    let body = await llm.structured({
      site: "longform.write",
      system: entryPrompt(rules, range, opts.discipline),
      content,
      schema: LongformEntryBodySchema,
      effort: "medium",
      maxTokens: 8000,
    });
    // The rules on this first draft, measured on the script so far, before its shot list is paid for.
    const before_ = [plan.intro.narration, ...written.map((w) => w.narration)];
    const misses = [
      youShortfall(before_, body.narration, rules.youFloor),
      sentenceShortfall(before_, body.narration, rules.sentenceGate),
      ...loopProblems(sentencesOf(body.narration), loops, spokenAt),
      ...unnamedGameProblems(body.narration, order.map((x) => x.game_title)),
      ...(rules.namePayoff
        ? namedPayoffProblems(sentencesOf(body.narration), loops, spokenAt)
        : []),
    ].filter((x): x is string => Boolean(x));
    // LONG_ARGUES=fix: a verdict to close on, the entry's own length and the narrator's "I"; each entry goes back once
    // for these, outside the shared rule budget.
    const argued = range
      ? arguesEntryProblems(body.narration, e.game_title, range, before_)
      : [];
    if ((misses.length && revisions > 0) || argued.length) {
      if (misses.length && revisions > 0) revisions--;
      misses.push(...argued);
      body =
        (await reviseByEdits(llm, {
          site: "longform.write",
          system: entryPrompt(rules, range, opts.discipline),
          content,
          schema: LongformEntryBodySchema,
          draft: body,
          problems: misses,
          job: "ranking entry",
        })) ?? body;
    }
    const { angle: _notes, ...head } = e;
    const moments = await writeMoments(
      llm,
      e.game_title,
      body.narration,
      plan.entries.map((x) => x.game_title).filter((t) => t !== e.game_title),
      opts,
    );
    written.push({
      ...head,
      year: body.year || head.year,
      narration: body.narration,
      footage: body.footage,
      moments,
    });
    claims.push(...body.claims);
  }
  const placed = loops.length
    ? placeOpenLoops(
        loops,
        sentencesOf(plan.intro.narration),
        written.map((w) => sentencesOf(w.narration)),
      ).placed
    : [];
  return {
    ...plan,
    entries: written,
    claims,
    ...(placed.length ? { placed_loops: placed } : {}),
  };
}

const wordCount = (t: string) => t.trim().split(/\s+/).filter(Boolean).length;

/** LONG_ARGUES=fix: what one entry misses (pure): its closing verdict, its own length, and enough "I". */
export function arguesEntryProblems(
  narration: string,
  title: string,
  range: [number, number],
  /** The narration already written (intro and earlier entries): "I" is measured across the video, not per entry. */
  before: readonly string[] = [],
): string[] {
  const p = verdictLineProblems(narration, title);
  const n = wordCount(narration);
  if (n < range[0] || n > range[1])
    p.push(
      `"${title}" is ${n} words; at its place in the ranking it runs ${range[0]}-${range[1]}.`,
    );
  const i = iShortfall(before, narration);
  if (i) p.push(i);
  p.push(...stockOpenerProblems(before.join(" "), narration));
  return p;
}

/** The longest a ranking may run, in words: unequal time gives the top three more (LONG_ARGUES=fix). */
export function longWordsMax(argues = false): number {
  return argues ? 3600 : LONG_WORDS_MAX;
}

export function narrationOfLongform(e: LongformScript): string {
  const entries = [...e.entries].sort((a, b) => b.rank - a.rank);
  return [
    e.intro.narration,
    ...entries.map((x) => x.narration),
    e.outro.narration,
  ].join(" ");
}

export function validateLongform(
  e: LongformScript,
  rules: LongRules = NO_LONG_RULES,
  /** LONG_ARGUES=fix: entries are held to their place's own length (entryWordRange), and the total may run longer. */
  opts: { argues?: boolean; openingCap?: boolean } = {},
): string[] {
  const [introMin, introMax] = introWords(rules, opts.openingCap);
  const p: string[] = [];
  const spokenText = narrationOfLongform(e);
  const words = wordCount(spokenText);
  p.push(...voiceProblems(spokenText));
  // How it sounds aloud, with a long video's allowance; stock lines and job titles across the whole video.
  p.push(...writingProblems(spokenText, { long: true }));
  p.push(...stockSegueProblems(spokenText));
  const roles = repeatedRoles(spokenText);
  if (roles.length)
    p.push(
      `${roles[0]}'s role is spelled out more than once; give it on first mention only, then the surname.`,
    );
  if (words < LONG_WORDS_MIN || words > longWordsMax(opts.argues))
    p.push(
      `Spoken word count is ${words}; it must be ${LONG_WORDS_MIN}-${longWordsMax(opts.argues)}.`,
    );
  const spokenOrder = [...e.entries].sort((a, b) => b.rank - a.rank);
  if (
    e.entries.length < LONG_ENTRIES_MIN ||
    e.entries.length > LONG_ENTRIES_MAX
  )
    p.push(`There must be ${LONG_ENTRIES_MIN}-${LONG_ENTRIES_MAX} entries.`);
  const ranks = e.entries.map((x) => x.rank).sort((a, b) => a - b);
  if (ranks.some((r, i) => r !== i + 1))
    p.push("Ranks must be 1..N with no gaps or repeats.");
  for (const x of e.entries) {
    const sentences = sentencesOf(x.narration);
    if (x.moments.length !== sentences.length)
      p.push(
        `Entry "${x.game_title}" has ${sentences.length} sentences but ${x.moments.length} moments; give exactly one moment per sentence.`,
      );
    for (const m of x.moments) {
      const figures =
        `${m.graphic.primary} ${m.graphic.items.join(" ")}`.match(
          /\d[\d,.]*/g,
        ) ?? [];
      const said = x.narration.replace(/,/g, "");
      if (
        m.graphic.kind !== "none" &&
        figures.some((f) => !said.includes(f.replace(/,/g, "")))
      )
        p.push(
          `Entry "${x.game_title}": the graphic "${m.graphic.primary}" shows a figure the narration does not say.`,
        );
      // A map pins only places the narration names and the place list knows.
      if (
        m.graphic.kind === "map" &&
        (!m.graphic.items.length ||
          m.graphic.items.some(
            (t) =>
              !placeFor(t) ||
              !x.narration.toLowerCase().includes(t.toLowerCase().trim()),
          ))
      )
        p.push(
          `Entry "${x.game_title}": a map must name 1-3 real places exactly as the narration says them.`,
        );
      // A versus shows two entries' own pictures: both must be in this ranking.
      const titles = e.entries.map((y) => y.game_title.toLowerCase());
      if (
        m.graphic.kind === "versus" &&
        (m.graphic.items.length !== 2 ||
          m.graphic.items.some((t) => !titles.includes(t.toLowerCase().trim())))
      )
        p.push(
          `Entry "${x.game_title}": a versus must name two entries of this ranking exactly as listed.`,
        );
    }
    const n = wordCount(x.narration);
    const [lo, hi] = opts.argues
      ? entryWordRange(spokenOrder.indexOf(x), spokenOrder.length)
      : [LONG_ENTRY_WORDS_MIN, LONG_ENTRY_WORDS_MAX];
    // Under the argument's ranges a writer's near miss is the send-back's job; only a wild one is a fault here.
    const slack = opts.argues ? 30 : 0;
    if (n < lo - slack || n > hi + slack)
      p.push(`Entry "${x.game_title}" has ${n} words; it must be ${lo}-${hi}.`);
    if (wordCount(x.verdict_chip) > 4 || !x.verdict_chip.trim())
      p.push(`Entry "${x.game_title}" verdict chip must be 1-4 words.`);
    if (x.year < 1970 || x.year > 2030)
      p.push(`Entry "${x.game_title}" has an implausible year.`);
  }
  const intro = wordCount(e.intro.narration);
  if (intro < introMin || intro > introMax)
    p.push(`The intro is ${intro} words; it must be ${introMin}-${introMax}.`);
  const outro = wordCount(e.outro.narration);
  if (outro < LONG_OUTRO_WORDS[0] || outro > LONG_OUTRO_WORDS[1])
    p.push(
      `The outro is ${outro} words; it must be ${LONG_OUTRO_WORDS[0]}-${LONG_OUTRO_WORDS[1]}.`,
    );
  // Two entries opening with the same three words read as a template.
  const openings = e.entries.map((x) =>
    x.narration.toLowerCase().split(/\s+/).slice(0, 3).join(" "),
  );
  if (new Set(openings).size < openings.length)
    p.push("Two entries open with the same words; vary the openings.");
  // A fresh question or tease every 150-300 words, measured across the whole video as it is spoken.
  const spoken = [...e.entries].sort((a, b) => b.rank - a.rank);
  p.push(
    ...rehookProblems([
      e.intro.narration,
      ...spoken.map((x) => x.narration),
      e.outro.narration,
    ]),
  );
  if (
    /let me know in the comments|like and subscribe|without further ado/i.test(
      narrationOfLongform(e),
    )
  )
    p.push("Banned phrase.");
  return p;
}

/** The common Script shape: intro as the hook, one rank beat per entry (lowest first), the outro as the take, no loop line. */
export function longformToScript(e: LongformScript): Script {
  const entries = [...e.entries].sort((a, b) => b.rank - a.rank);
  const beats = entries.map((x) => ({
    narration: x.narration,
    footage: x.footage,
    visual: {
      kind: "rank",
      primary: x.game_title,
      secondary: x.verdict_chip,
      value_a: x.rank,
      items: [String(x.year), x.platforms],
    } satisfies BeatVisual,
  }));
  return {
    story_type: "other",
    game_title: e.theme,
    steam_search_term: "",
    headline: e.title,
    hook: e.intro.narration,
    hook_footage: { want: "gameplay", keywords: [e.theme] },
    beats,
    pulse_take: {
      label: "OUR PICK",
      narration: withSignOff(e.outro.narration),
      on_screen: e.outro.on_screen,
    },
    loop_line: "",
    is_rumour: false,
    attribution: "Source: Steam / Pulse",
    youtube: e.youtube,
    claims: e.claims.map((c) => ({ claim: c.claim, source_url: c.source })),
    entries: entries.map((x) => ({
      moments: x.moments,
      rank: x.rank,
      game_title: x.game_title,
      steam_search_term: x.steam_search_term,
      year: x.year,
      platforms: x.platforms,
    })),
    evergreen_format: "ranking",
    runtime: "long",
    criterion: e.criterion,
    kicker: e.intro.on_screen,
    ...(e.placed_loops?.length ? { open_loops: e.placed_loops } : {}),
    ...voiceTagsField(e),
  };
}

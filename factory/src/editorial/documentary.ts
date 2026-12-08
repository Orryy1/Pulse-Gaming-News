// The documentary lane: a 16:9 documentary, 20 to 40 minutes, in one of two shapes. A franchise
// history, one chapter per game in release order ("The Complete History of Grand Theft Auto"); or a
// single story, one event, decision, flop or downfall told in turning points ("How Xbox Spent $69 Billion
// and Ended Up on PlayStation"): the shape that broke out for small channels in a study of 18 gaming
// documentaries (25 Oct 2026; TheCollapseCo's 24-minute Xbox One story drew 100 times its subscriber
// count in views). Every fact comes from the game's Wikipedia article, fetched
// at write time: each chapter is written against its own sources, checked
// against them by a second pass and rewritten when a claim is not supported.
// On-screen quotes and numbers must appear in the source text verbatim.

import { CHAPTER_MARK_RULE, plainChapterLabel } from "../strandframe.ts";
import { WHY_DIED_OUTLINE_RULE } from "../whydied.ts";
import {
  advertiserProblems,
  phraseProblems,
  roleMentions,
  sentencesIn,
  sharedRuns,
  stockSegueProblems,
  voiceFor,
  withSignOff,
  writingProblems,
} from "./voice.ts";
import { z } from "zod";
import { voiceTagsField } from "../voice/tags.ts";
import { quoteBrief, quoteProblems, type CutsceneQuote } from "./quotes.ts";
import type { Llm } from "./llm.ts";
import { reviseByEdits } from "./revise.ts";
import { FootageSchema, type Script, type BeatVisual } from "./schema.ts";
import type { WikiArticle } from "../discovery/wikipedia.ts";
import {
  briefText,
  marksIn,
  primaryCredits,
  sourceHeading,
  stripRefMarks,
  type WikiRef,
} from "../discovery/wikirefs.ts";
import { scrubWikipedia } from "./attribution.ts";
import { placeFor } from "../render/places.ts";
import { REHOOK_RULE, rehookProblems } from "./rehooks.ts";
import {
  OPEN_LOOP_RULE,
  openLoopRule,
  OpenLoopSchema,
  FinishLoopSchema,
  bookendEchoProblems,
  deriveOpenLoops,
  loopBrief,
  loopProblems,
  placeOpenLoops,
  type LoopPlacement,
  type OpenLoop,
} from "./openloops.ts";
import { sentencesOf } from "./longform.ts";
import {
  FINISH_LINE_RULE,
  buyerFramingProblems,
  contractChapterRule,
  contractOpeningRule,
  isBuyerGuide,
  takesVoiceLine,
  openingLengthProblems,
  questionProblems,
  quoteOpeningProblems,
  type DatedQuote,
} from "./longcontract.ts";
import { CLAIMS_CHAPTER_SHAPE, CLAIMS_OPENING_RULE, CLAIMS_OUTLINE_RULE } from "./argues.ts";
import { writerNoteProblems } from "./writernotes.ts";
import { EVIDENCE_RULE } from "./evidence.ts";
import { plannedOutlineBrief } from "../plannedoc.ts";
import {
  GUIDE_OUTLINE_RULE,
  HookStackSchema,
  LOOP_NAME_RULE,
  NO_LONG_RULES,
  RETRO_CHAPTER_SHAPE,
  VERDICT_RULE,
  VERDICT_STAMP_RULE,
  guideActionProblems,
  guideChapterShape,
  hookStackProblems,
  hookYouProblems,
  hookStackRule,
  longRulesOn,
  namedPayoffProblems,
  sentenceRule,
  sentenceShortfall,
  verdictHookProblems,
  verdictProblem,
  youRule,
  youShortfall,
  type LongRules,
} from "./longrules.ts";
import {
  DOC_BEAT_KINDS,
  groundBeats,
  type DocBeat,
} from "./beats.ts";

export const DOC_CHAPTERS_MIN = 5;
export const DOC_CHAPTERS_MAX = 10;
export const DOC_PARAGRAPHS_MIN = 4;
export const DOC_PARAGRAPHS_MAX = 8;
export const DOC_PARAGRAPH_WORDS_MIN = 45;
export const DOC_PARAGRAPH_WORDS_MAX = 140;
export const DOC_CHAPTER_WORDS_MIN = 380;
export const DOC_CHAPTER_WORDS_MAX = 780;
export const DOC_WORDS_MIN = 3200;
export const DOC_WORDS_MAX = 6400;
/** Characters of a chapter's article the writer sees, the sections about its focus first. */
export const DOC_CHAPTER_SOURCE_CHARS = 16000;
/** A chapter that was short of evidence gets this much of each article, and of the documentary's other articles. */
export const DOC_WIDE_SOURCE_CHARS = 24000;
/** The overview the outline is planned from: every chapter it plans has to be documented in here. */
export const DOC_OUTLINE_SOURCE_CHARS = 12000;

/** Franchises with a long, well-documented history and official footage on Steam or the publisher's channel. */
export const DOC_FRANCHISES = [
  "Grand Theft Auto",
  "Resident Evil",
  "Call of Duty",
  "Fallout",
  "The Elder Scrolls",
  "Halo",
  "Assassin's Creed",
  "Doom",
  "Half-Life",
  "Battlefield",
  "Far Cry",
  "Tomb Raider",
  "Mass Effect",
  "Red Dead",
  "Metal Gear",
  "Silent Hill",
  "Final Fantasy",
  "Street Fighter",
  "Mortal Kombat",
  "Diablo",
  "BioShock",
  "Hitman",
  "Dark Souls and the Soulsborne games",
  "The Witcher",
  "Need for Speed",
  "Tony Hawk's Pro Skater",
  "Sonic the Hedgehog",
  "Crash Bandicoot",
  "God of War",
  "Uncharted",
  "Gears of War",
  "Borderlands",
  "Civilization",
  "The Sims",
  "Monster Hunter",
  "Devil May Cry",
  "Saints Row",
  "Max Payne",
  "Dead Space",
  "Command & Conquer",
] as const;

/**
 * Single stories: one event, decision, flop or downfall, each well documented on Wikipedia (the overview
 * article named here; the outline finds one article per chapter). Chosen from the 25 Oct 2026 study for
 * topics that broke out for small channels and are not already the subject of a big documentary.
 */
export const DOC_STORIES = [
  {
    subject: "Grand Theft Auto VI",
    wiki: "Grand Theft Auto VI",
    angle:
      "Why GTA 6 took thirteen years: GTA Online's money, Red Dead 2, Dan Houser leaving, the 2022 leak and the delays",
  },
  {
    subject: "Xbox under Phil Spencer",
    wiki: "Acquisition of Activision Blizzard by Microsoft",
    angle:
      "How Xbox spent $69 billion on Activision and ended up putting its games on PlayStation",
  },
  {
    subject: "Halo after Bungie",
    wiki: "343 Industries",
    angle:
      "Halo's lost decade: 343 Industries, Halo Infinite, Halo Studios and Halo on PS5",
  },
  {
    subject: "Tango Gameworks",
    wiki: "Tango Gameworks",
    angle: "Hi-Fi Rush won awards, then its studio was closed, then rescued",
  },
  {
    subject: "Embracer Group",
    wiki: "Embracer Group",
    angle:
      "The company that bought everything: a buying spree, a collapsed deal, then the closures",
  },
  {
    subject: "Skull and Bones",
    wiki: "Skull and Bones (video game)",
    angle: "Ubisoft's eleven-year voyage to a 'AAAA' pirate game",
  },
  {
    subject: "Google Stadia",
    wiki: "Google Stadia",
    angle:
      "The console Google could not keep: the promises, the shutdown, the refunds",
  },
  {
    subject: "Duke Nukem Forever",
    wiki: "Duke Nukem Forever",
    angle: "Fifteen years of development hell and what finally shipped",
  },
  {
    subject: "Anthem",
    wiki: "Anthem (video game)",
    angle:
      "BioWare's bet on a live-service shooter and why Anthem Next never came",
  },
  {
    subject: "Cyberpunk 2077",
    wiki: "Cyberpunk 2077",
    angle:
      "The launch that was pulled from the PlayStation Store, and the long road back",
  },
  {
    subject: "No Man's Sky",
    wiki: "No Man's Sky",
    angle: "From the most hated launch to one of gaming's great redemptions",
  },
  {
    subject: "The Wii U",
    wiki: "Wii U",
    angle: "Nintendo's console nobody understood, and how it set up the Switch",
  },
  {
    subject: "Kinect",
    wiki: "Kinect",
    angle: "Microsoft's record-breaking gadget that ended in the bin",
  },
  {
    subject: "The Sega Dreamcast",
    wiki: "Dreamcast",
    angle: "Sega's last console: ahead of its time and out of money",
  },
  {
    subject: "E.T. the Extra-Terrestrial",
    wiki: "E.T. the Extra-Terrestrial (video game)",
    angle:
      "The game made in five weeks, the landfill legend and what was really buried",
  },
  {
    subject: "Daikatana",
    wiki: "Daikatana",
    angle:
      "'John Romero's about to make you his bitch': the ad, the delays and the fall of Ion Storm",
  },
  {
    subject: "Rockstar's Agent",
    wiki: "Agent (video game)",
    angle: "Rockstar's spy game, announced on stage in 2009 and never released",
  },
  {
    subject: "The PlayStation 3 launch",
    wiki: "PlayStation 3",
    angle: "$599, the Cell processor and how Sony nearly lost a generation",
  },
  // Collapse-and-comeback stories (growth plan move 3, 1 Nov 2026): the shape of "How Cyberpunk 2077 Saved
  // Itself From Dying", 2.55M views for a six-video faceless channel, published right after the comeback news.
  {
    subject: "Final Fantasy XIV",
    wiki: "Final Fantasy XIV (2010 video game)",
    angle:
      "The MMO so broken Square Enix shut it down, apologized and rebuilt it as A Realm Reborn",
  },
  {
    subject: "Fallout 76",
    wiki: "Fallout 76",
    angle:
      "Bethesda's worst launch, the canvas bag and the slow climb back with Wastelanders",
  },
  {
    subject: "Battlefield 2042",
    wiki: "Battlefield 2042",
    angle:
      "The launch that emptied servers, the missing scoreboard and the long road back",
  },
  {
    subject: "Star Wars Battlefront II",
    wiki: "Star Wars Battlefront II (2017 video game)",
    angle:
      "The loot boxes that became the most downvoted comment on Reddit, and the game that came back",
  },
  {
    subject: "Concord",
    wiki: "Concord (video game)",
    angle:
      "Sony's eight-year hero shooter, switched off two weeks after launch",
  },
  {
    subject: "Hytale",
    wiki: "Hytale",
    angle:
      "Cancelled by Riot after years of hype, then bought back by its founder and revived",
  },
  {
    subject: "Diablo III",
    wiki: "Diablo III",
    angle:
      "Error 37, the real-money auction house and how Reaper of Souls won the players back",
  },
  {
    subject: "Mass Effect: Andromeda",
    wiki: "Mass Effect: Andromeda",
    angle:
      "The faces, the five-year development and why the series went quiet for a decade",
  },
] as const;

/** The voice's and the chapter prompt's single "I": under the contract's takes (takesVoiceLine) they give way. */
export const VOICE_I_RARE = `The narrator steps forward as "I" rarely, about once a chapter and at most once per hundred words, for the one take the chapter turns on`;
const CHAPTER_I_ONCE = `The narrator steps forward as "I" once in the chapter, for the one take the chapter turns on, and no more than once per hundred words`;

const HOUSE = `You write documentaries for Pulse Gaming News, a YouTube channel about video games.

${voiceFor("documentary")}
Describe violence, lawsuits and controversies factually and calmly, with no graphic detail.`;

// ---------------------------------------------------------------- topic

export const DocTopicSchema = z.object({
  kind: z
    .enum(["franchise", "story"])
    .describe("A franchise history, or a single story from the story list"),
  franchise_index: z
    .number()
    .int()
    .describe("Index into the franchise list when kind is franchise, else -1"),
  story_index: z
    .number()
    .int()
    .describe("Index into the story list when kind is story, else -1"),
  title_idea: z
    .string()
    .describe("Working title, e.g. 'The Complete History of Grand Theft Auto'"),
  angle: z
    .string()
    .describe(
      "The through-line that makes this history worth watching, one sentence",
    ),
  reason: z
    .string()
    .describe("Why this franchise now: timing, interest, depth of story"),
});
/** franchise: the franchise, or the story's subject; wiki: the story's overview article. */
export type DocTopic = z.infer<typeof DocTopicSchema> & {
  franchise: string;
  wiki?: string;
  /** Approved gameplay tests that count as a source for this documentary alone (src/editorial/testevidence.ts). */
  test_records?: import("./testevidence.ts").TestRecord[];
  /** A planned entry's own format (src/shortrun.ts): a guide follows the player's journey when LONG_GUIDE_FORMAT is on. */
  format?: "guide" | "everygame" | "retro" | "claims";
  /**
   * LONG_ARGUES (src/editorial/argues.ts franchiseGuardProblems): what makes a franchise history worth making. A planned
   * entry may carry it; the picker never does.
   */
  brief?: import("./argues.ts").FranchiseBrief;
  /** "everygame" (src/editorial/everygame.ts): the series' roster, one chapter per game in release order. */
  roster?: import("./everygame.ts").SeriesRoster;
  /** A "why it died" film (src/whydied.ts, WHY_DIED_ENABLED): the game, the loss its title carries, its length. */
  why_died?: import("../whydied.ts").WhyDiedMeta;
  /** A planned entry's own sources, read and added to every chapter's source, beside its Wikipedia article. */
  sources?: Array<{ url: string; source: string; official?: boolean }>;
  /** A search-led planned entry (src/plannedoc.ts): its search, thumbnail words, chapters and facts file. */
  planned?: import("../plannedoc.ts").PlannedDoc;
  /** PREMIERE_DOCS: released as a YouTube Premiere (src/premiere.ts). */
  premiere?: boolean;
  /** STORY_RECAP: a full-spoiler recap from the owner's own play (src/storyrecap.ts): the recordings it is told from. */
  recap?: { game: string; vods: string[] };
  /** A weekly guide (src/longguide.ts): its key, fixed title and thumbnail words, facts file and the owner's play notes. */
  guide?: {
    key: string;
    title: string;
    thumb: string;
    week: number;
    facts_file?: string;
    play_notes?: string[];
  };
  /**
   * A full game retrospective (src/retrospective.ts, src/editorial/retrospective.ts): its key, fixed title and
   * thumbnail words, the game's facts, the target length and which sources belong to which section. `chapters` is
   * filled in when the outline is written: each chapter's section and, for the story, its act of the scene index.
   */
  retro?: {
    key: string;
    title: string;
    thumb: string;
    short: string;
    year: number;
    platforms: string;
    steam: string;
    minutes: number;
    also_wiki: string[];
    source_sections?: Record<string, import("./retrospective.ts").RetroSection[]>;
    chapters?: import("./retrospective.ts").RetroChapterInfo[];
    /** The outline indexes of the chapters as written, in on-screen order (a chapter can be dropped). */
    written?: number[];
    acts?: import("./retrospective.ts").StoryAct[];
    /** STORY_RECAP (src/storyrecap.ts): only story chapters, one per act, in story order. */
    storyOnly?: boolean;
  };
};

export async function selectDocTopic(
  llm: Llm,
  covered: string[],
  inTheNews: string[],
  franchises: readonly string[] = DOC_FRANCHISES,
  stories: ReadonlyArray<{
    subject: string;
    wiki: string;
    angle: string;
  }> = DOC_STORIES,
  demand = "",
): Promise<DocTopic | undefined> {
  const t = await llm.structured({
    site: "doc.topic",
    tier: "mid",
    system: `${HOUSE}

You are choosing the next long documentary. Two shapes: a franchise history told game by game (25-40 minutes, needs at least five major games), or a single story told in turning points (20-30 minutes: one event, decision, flop or downfall). Single stories broke out for small channels far more often than franchise histories (a 24-minute story of one Xbox reveal drew 100 times its channel's subscribers), so prefer a single story unless a franchise is in the news right now (a new release, trailer or anniversary) and has a dramatic history. Every pick needs one engine: a person, a hunt or mystery (something unreleased, hidden or lost), one failure moment, a rivalry, or an underdog; in a study of 1,573 long gaming videos those angles carried the strongest, while even-paced surveys of well-covered subjects (a fourth "history of PlayStation") sat with the weakest however well they were made. Pick what will pull the most viewers now. Never repeat anything already covered (listed).`,
    content: `Franchises:\n${franchises.map((f, i) => `${i}. ${f}`).join("\n")}\n\nSingle stories:\n${stories.map((s, i) => `${i}. ${s.subject}: ${s.angle}`).join("\n")}\n\nAlready covered:\n${covered.map((c) => `- ${c}`).join("\n") || "- none"}\n\nIn the news over the last two weeks:\n${
      inTheNews
        .slice(0, 40)
        .map((h) => `- ${h}`)
        .join("\n") || "- nothing notable"
    }${demand ? `\n\n${demand}` : ""}`,
    schema: DocTopicSchema,
    effort: "low",
  });
  if (t.kind === "story") {
    const story = stories[t.story_index];
    if (!story) return undefined;
    return { ...t, franchise: story.subject, wiki: story.wiki };
  }
  const franchise = franchises[t.franchise_index];
  if (!franchise) return undefined;
  return { ...t, franchise };
}

// ---------------------------------------------------------------- outline

export const DocChapterPlanSchema = z.object({
  chapter_title: z
    .string()
    .describe(
      "2-7 words a viewer would search for, e.g. 'GTA III and the Leap to 3D'. Never 'Part 3'",
    ),
  game_title: z
    .string()
    .describe("Exact official title of the game this chapter is about"),
  wiki_title: z
    .string()
    .describe(
      "The English Wikipedia article title for that game, e.g. 'Grand Theft Auto: Vice City'",
    ),
  steam_search_term: z
    .string()
    .describe(
      "Steam store search term for this game or its current re-release; empty if it has never been on Steam",
    ),
  year: z.number().int().describe("Original release year"),
  platforms: z
    .string()
    .describe("Original platforms, short, e.g. 'PS2, PC, Xbox'"),
  focus: z
    .string()
    .describe("What this chapter covers and its turning point, 1-2 sentences"),
  photo_searches: z
    .array(z.string())
    .max(4)
    .describe(
      "1-4 searches for real photos a free archive like Wikimedia Commons would hold for this chapter: the studio building, the city, the people, the launch, the real place a game was based on, e.g. 'Rockstar North Edinburgh', 'Ocean Drive Miami Beach'. Never a search for game screenshots or box art",
    ),
});

export const DocOutlineSchema = z.object({
  question: z
    .string()
    .describe(
      "The one question the documentary answers, as a viewer would ask it, e.g. 'How did Xbox lose a generation in one hour?' The outro answers it as a verdict",
    ),
  title: z
    .string()
    .describe(
      "On-screen title, 3-8 words, e.g. 'The Complete History of Grand Theft Auto'",
    ),
  kicker: z
    .string()
    .describe("3-8 word line under the title, e.g. 'From Dundee to Leonida'"),
  franchise_wiki_title: z
    .string()
    .describe(
      "The franchise's English Wikipedia article title, e.g. 'Grand Theft Auto'",
    ),
  chapters: z
    .array(DocChapterPlanSchema)
    .min(DOC_CHAPTERS_MIN)
    .max(DOC_CHAPTERS_MAX)
    .describe(
      "The mainline games in release order, one chapter each; fold minor spin-offs into the nearest chapter's story",
    ),
  // Optional, so outlines made before 31 Oct 2026 still read; groundOpenLoops (src/editorial/openloops.ts)
  // keeps only the loops that can work.
  open_loops: z
    .array(OpenLoopSchema)
    .max(14)
    .optional()
    .describe(
      "Questions the video raises early and answers in a later chapter, as many as the brief says",
    ),
  youtube: z.object({
    title: z
      .string()
      .describe(
        "Under 70 characters: one named subject and its downfall, fight or hidden side, e.g. 'How Xbox Ended Up on PlayStation' or 'When Did Call of Duty Stop Being Call of Duty?'; never 'The Complete History of', years or counts",
      ),
    thumb_text: z
      .string()
      .describe(
        "2-5 words in capitals for the thumbnail that open a question the title answers, adding the hook or the emotion; never the title's own words again (at most one of them), and that make sense to someone who has not watched (no bare ranks like 'HALO 2 AT 5?'): 'THE $69B MISTAKE', 'NEVER RELEASED', 'IT WAS A TRAP'. In a study of 1,598 gaming thumbnails, short hook text beat restated titles, dates and 'Top 10' labels",
      )
      .optional(),
    description: z
      .string()
      .describe(
        "3-5 sentences: what the documentary covers and its angle. No hashtags, no timestamps",
      ),
    tags: z.array(z.string()).max(15),
  }),
});
export type DocOutline = z.infer<typeof DocOutlineSchema>;

/** The outline under the opening contract (LONG_OPENING_CONTRACT=fix): its loops may carry the finish-line mark. */
export const DocOutlineFinishSchema = DocOutlineSchema.extend({
  open_loops: z
    .array(FinishLoopSchema)
    .max(14)
    .optional()
    .describe(
      "Questions the video raises early and answers in a later chapter, as many as the brief says; exactly one is the finish line",
    ),
});

export async function outlineDoc(
  llm: Llm,
  topic: DocTopic,
  franchiseNotes: string,
  /** openLoops (DOC_OPEN_LOOPS): the outline also lists the questions to raise and answer (OPEN_LOOP_RULE). */
  opts: { openLoops?: boolean; rules?: LongRules } = {},
): Promise<DocOutline> {
  const r = opts.rules ?? NO_LONG_RULES;
  const rule = r.loopsMax
    ? openLoopRule({
        max: r.loopsMax,
        coldOpen: Math.max(2, r.hookStack),
        what: r.guide ? "guide" : "documentary",
      })
    : OPEN_LOOP_RULE;
  const loops = opts.openLoops
    ? `\n\n${rule}${r.contract ? `\n${FINISH_LINE_RULE}` : ""}`
    : "";
  return llm.structured({
    site: "doc.outline",
    system:
      (r.claims
        ? `${HOUSE}

${CLAIMS_OUTLINE_RULE}`
        : r.guide
        ? `${HOUSE}

${GUIDE_OUTLINE_RULE}`
        : topic.kind === "story"
        ? `${HOUSE}
${topic.why_died ? `\n${WHY_DIED_OUTLINE_RULE}\n` : ""}
Plan a single-story documentary told in turning points, in time order, ${DOC_CHAPTERS_MIN + 2}-${DOC_CHAPTERS_MAX} chapters. Each chapter is one beat of the story (a decision, a reveal, a launch, a reversal) and names, in "wiki_title", the English Wikipedia article that best documents it (a game, a console, a company or a person); "game_title" is that chapter's subject. Chapter titles name the turning point in 2-5 words as a mini-headline with a verb or a conflict ("The Reveal That Backfired", "Sony Answers", "The Reversal"), never a topic label ("Market impact", "Early years"); the last may be a question. The title names one subject and its downfall, fight or hidden side: "How X Ruined Y", "The X That Never Was", "What Really Happened to X", "How Xbox Ended Up on PlayStation". In a study of 1,573 long gaming videos the strongest titles did exactly that, while "The History of", "Evolution", "changed gaming forever", years and "top 10" counts belonged to the weakest; keep numbers out of the title unless the number is the story. Never "Part 1". Plan only events the overview documents: a chapter built on something it doesn't mention can't be written. Write the question the documentary answers.`
        : `${HOUSE}

Plan a franchise documentary told game by game in release order, ${DOC_CHAPTERS_MIN}-${DOC_CHAPTERS_MAX} chapters, one per major game. Choose the games whose development stories matter most; fold spin-offs into a neighboring chapter's story. Chapter titles must be searchable on their own and name the game's turning point as a mini-headline ("GTA III and the Leap to 3D", "The Hot Coffee Mess"), never a topic label. The title is one thesis question or claim about the franchise ("When Did Call of Duty Stop Being Call of Duty?"), never "The Complete History of" or "Evolution of". Write the question the documentary answers.`) +
      loops,
    content: `${topic.kind === "story" ? "Story" : "Franchise"}: ${topic.franchise}\nWorking title: ${topic.title_idea}\nAngle: ${topic.angle}${plannedOutlineBrief(topic.planned)}\n\n${topic.kind === "story" ? "Overview" : "Franchise overview"} (research notes):\n${franchiseNotes || "(not available)"}`,
    schema: r.contract && opts.openLoops ? DocOutlineFinishSchema : DocOutlineSchema,
    effort: "medium",
  });
}

// ---------------------------------------------------------------- chapters

export const CALLOUT_KINDS = ["none", "quote", "stat", "date"] as const;

export const DocParagraphSchema = z.object({
  quote: z.string().optional().describe("ID of an available character quote, with its exact words alone in narration"),
  narration: z
    .string()
    .describe(
      `${DOC_PARAGRAPH_WORDS_MIN}-${DOC_PARAGRAPH_WORDS_MAX} spoken words`,
    ),
  callout: z.object({
    kind: z.enum(CALLOUT_KINDS),
    primary: z
      .string()
      .describe(
        "quote: a short quote copied word for word from the source, under 20 words. stat: the number exactly as the source writes it, e.g. '17 million'. date: the date, e.g. 'October 2002'. none: empty",
      ),
    secondary: z
      .string()
      .describe(
        "quote: who said it. stat: what the number counts, 2-6 words. date: what happened, 2-6 words. none: empty",
      ),
  }),
  footage: FootageSchema,
  mark: z
    .string()
    .optional()
    .describe("Leave this out unless the brief asks for moment marks: then a plain 2-5 word label for the story moment this paragraph starts"),
});

export const DocChapterSchema = z.object({
  // No minimum here, so a chapter that reports missing_evidence can leave this empty; validateChapter counts them.
  paragraphs: z.array(DocParagraphSchema).max(DOC_PARAGRAPHS_MAX),
  missing_evidence: z
    .string()
    .optional()
    .describe(
      "Leave this out in a normal chapter. Only when the SOURCE can't support the chapter's main events: one line naming what's missing, with paragraphs left empty. It is never spoken; the factory fetches more sources and asks again",
    ),
  claims: z.array(
    z.object({
      claim: z.string(),
      section: z.string().describe("The source section it comes from"),
    }),
  ),
});
export type DocChapter = z.infer<typeof DocChapterSchema>;
export type DocChapterPlan = z.infer<typeof DocChapterPlanSchema>;

export function chapterPrompt(rules: LongRules = NO_LONG_RULES): string {
  const extra = [
    rules.youFloor ? youRule(rules.youFloor) : "",
    rules.sentenceGate ? sentenceRule(rules.sentenceGate) : "",
    rules.namePayoff ? LOOP_NAME_RULE : "",
    rules.verdicts ? VERDICT_RULE : "",
    rules.chapterMarks ? CHAPTER_MARK_RULE : "",
    rules.contract || rules.takesMin ? contractChapterRule(rules.takesMin ?? 0) : "",
  ]
    .filter(Boolean)
    .map((x) => `\n${x}`)
    .join("");
  // LONG_OPENING_CONTRACT=fix asks for takes, so the voice's and the chapter's "I once" give way to them.
  const house = rules.takesMin ? HOUSE.replace(VOICE_I_RARE, takesVoiceLine(rules.takesMin)) : HOUSE;
  return `${house}

Write one chapter of a ${rules.guide ? "launch guide" : rules.retro ? "full retrospective of one game, spoilers and all" : "game-by-game franchise documentary"}, ${DOC_CHAPTER_WORDS_MIN}-${DOC_CHAPTER_WORDS_MAX} spoken words in ${DOC_PARAGRAPHS_MIN}-${DOC_PARAGRAPHS_MAX} paragraphs of ${DOC_PARAGRAPH_WORDS_MIN}-${DOC_PARAGRAPH_WORDS_MAX} words.
${rules.claims ? CLAIMS_CHAPTER_SHAPE : rules.guide ? guideChapterShape(rules.chapterAction) : rules.retro ? RETRO_CHAPTER_SHAPE : "The first paragraph opens on a scene or a moment that names the year, so the viewer knows where they are. Then the people and the decisions; then what happened and how it landed; end on what it changed."}
Hold attention the way the best documentaries do:
${rules.chapterAction ? "" : `- The last sentence of the chapter either looks forward, naming what's coming without saying how it ends (a calm that won't last, a choice that will cost someone), or, in about one chapter in three, lands on a plain consequence: what this chapter changed, said flatly. You're told which below. Word it fresh every time, and never "In the next chapter".
`}- A hard number or a two-sided contrast at least every other paragraph ($399 against $499, 58 million against 117 million), always from the source. Never more than two figures in one sentence, and a date's year only the first time that date comes up in the chapter.
- Name the people who made the decisions. A person's role goes with their first mention in the whole documentary (the earlier chapters are listed below), then the surname alone. Judge decisions, never people; criticism is attributed to whoever made it in the source.
- A game's full title once in the chapter; after that the short form people say ("Vice City", "GTA 5", "Red Dead 2").
- At most one sentence in the chapter opens "That's a" or "That's an".
- Tell it like someone who knows the story and cares about it, with the judgement in the wording: plain verdict words on the decisions ("a reckless bet", "the smartest cut they made"). ${rules.takesMin ? takesVoiceLine(rules.takesMin) : CHAPTER_I_ONCE}; never a string of "I think" and "honestly". One dry aside, two at most in a long chapter, aimed at companies or situations, never at players. Opinions are said as opinions; facts stay exact.
- ${REHOOK_RULE} In a chapter that means two or three inside it, besides the last line.
Every fact, number, date, name and quote must come from the SOURCE text provided. Its ⁽n⁾ marks and the list of who reported each line are for credits only: never copy a mark into narration or a callout, and credit a line, when it needs a credit, to the original its mark names. If the source doesn't say it, don't say it: tell the part of the story it does cover. The paragraphs are recorded and published as they stand, so they only ever tell the story. They never mention the source, the brief, a draft or these rules, never explain what can't be written and never ask for anything. If the SOURCE can't support the chapter's main events at all, leave paragraphs empty and name what's missing in missing_evidence; that line goes to the factory, which finds more sources and asks again. Don't repeat what earlier chapters covered: what they said is listed below, so refer back to it in a few words at most and never reuse their wording.
Callouts put a real fact on screen: at most half the paragraphs carry one, and a quote must be copied word for word from the source. Most paragraphs use "none".
footage names what the picture should show for that paragraph, with 1-4 keywords.
List every factual claim in "claims" with the source section it came from.${extra}`;
}

/** Earlier chapters as the pipeline holds them: plain chapters, or { plan, chapter, ... } entries. */
export type EarlierChapters = ReadonlyArray<
  DocChapter | { chapter: DocChapter }
>;

function earlierOf(earlier?: EarlierChapters): DocChapter[] {
  return (earlier ?? []).map((c) => ("chapter" in c ? c.chapter : c));
}

const chapterText = (c: DocChapter) =>
  c.paragraphs.map((x) => x.narration).join(" ");

/**
 * Why a written chapter can't be spoken, whatever else passed: the writer said it lacks the evidence, or wrote
 * notes about the task. A chapter with one of these is never kept; the caller widens the sources or stops.
 */
export function chapterRefusal(c: DocChapter): string[] {
  return [
    ...(c.missing_evidence?.trim()
      ? [`The writer reported missing evidence: ${c.missing_evidence.trim()}`]
      : []),
    ...(!c.paragraphs.length ? ["The chapter has no narration."] : []),
    ...writerNoteProblems(chapterText(c)),
  ];
}

/** About one chapter in three ends on a plain consequence rather than a forward tease (the third, sixth...). */
export function endsOnConsequence(index: number): boolean {
  return index % 3 === 2;
}

/**
 * The sentences of an earlier documentary on the same subject that touch this chapter (its game or its
 * year), for the writer to avoid echoing. The validator checks the whole earlier text.
 */
export function priorSentencesFor(
  prior: string,
  plan: Pick<DocChapterPlan, "game_title" | "year">,
  max = 40,
): string[] {
  const game = plan.game_title.toLowerCase();
  const year = String(plan.year);
  return sentencesIn(prior)
    .filter((x) => x.toLowerCase().includes(game) || x.includes(year))
    .slice(0, max);
}

export async function writeChapter(
  llm: Llm,
  ctx: {
    franchise: string;
    plan: DocChapterPlan;
    index: number;
    outline: DocOutline;
    source: WikiArticle;
    previousEnding?: string;
    feedback?: string[];
    /** The chapters written so far, so nothing they said is said again. */
    earlier?: EarlierChapters;
    /** The narration of an earlier Pulse documentary on the same subject, whose wording is not reused. */
    priorDoc?: string;
    /** The rejected draft: fixed by edits where the feedback points, written again only if that fails. */
    draft?: DocChapter;
    /** The outline's grounded open loops (src/editorial/openloops.ts): what this chapter raises or answers. */
    loops?: readonly OpenLoop[];
    /** The long-video rules this script runs under (src/editorial/longrules.ts). */
    rules?: LongRules;
    /** The only problems are the rules': edits that won't apply leave the draft as it is, never a whole new one. */
    keepDraft?: boolean;
    availableQuotes?: readonly CutsceneQuote[];
  },
): Promise<DocChapter> {
  const rules = ctx.rules ?? NO_LONG_RULES;
  const others = ctx.outline.chapters
    .map(
      (c, i) =>
        `${i + 1}. ${c.chapter_title} (${c.game_title}, ${c.year})${i === ctx.index ? "  <- this chapter" : ""}`,
    )
    .join("\n");
  const fb = ctx.feedback?.length
    ? `\n\nA previous draft was rejected. Fix every one of these problems:\n${ctx.feedback.map((f) => `- ${f}`).join("\n")}`
    : "";
  const said = earlierOf(ctx.earlier)
    .flatMap((c) => c.claims.map((x) => x.claim))
    .slice(-80);
  const saidBlock = said.length
    ? `\n\nAlready said in earlier chapters (don't say these again; refer back in a few words at most):\n${said.map((x) => `- ${x}`).join("\n")}`
    : "";
  const prior = ctx.priorDoc ? priorSentencesFor(ctx.priorDoc, ctx.plan) : [];
  const priorBlock = prior.length
    ? `\n\nAn earlier Pulse documentary on this subject said the lines below. Don't reuse their wording; a fact may come up again only in new words:\n${prior.map((x) => `- ${x}`).join("\n")}`
    : "";
  const ending = rules.chapterAction
    ? "This chapter ends on its one job for day one, then asks for the next chapter."
    : endsOnConsequence(ctx.index)
    ? "This chapter ends on a plain consequence: what it changed, said flatly, with no tease."
    : "This chapter ends looking forward: name what's coming without saying how it ends.";
  const loops = loopBrief(ctx.loops ?? [], ctx.index + 1);
  const brief = `Documentary: ${ctx.outline.title}\nChapters:\n${others}\n\n${rules.claims ? `This is claim number ${ctx.index + 1} of ${ctx.outline.chapters.length}.\n` : ""}This chapter: ${ctx.plan.chapter_title}\nGame: ${ctx.plan.game_title} (${ctx.plan.year}, ${ctx.plan.platforms})\nFocus: ${ctx.plan.focus}\n${ending}${loops ? `\n${loops}` : ""}${ctx.previousEnding ? `\n\nThe previous chapter ended: "${ctx.previousEnding}"` : ""}${saidBlock}${priorBlock}\n\n${sourceHeading(ctx.source)}:\n${briefText(ctx.source)}${quoteBrief(ctx.availableQuotes)}${ctx.availableQuotes?.length ? " A quote paragraph may be shorter than the paragraph word limit." : ""}`;
  const edited =
    ctx.draft && ctx.feedback?.length
      ? await reviseByEdits(llm, {
          system: chapterPrompt(rules),
          content: brief,
          schema: DocChapterSchema,
          draft: ctx.draft,
          problems: ctx.feedback,
          job: "documentary chapter",
          // Under the rules a revision goes where the draft went: Codex's allowance when the step is listed there.
          ...(longRulesOn(rules) ? { site: "doc.chapter" } : {}),
        })
      : undefined;
  const chapter = !edited && ctx.keepDraft && ctx.draft ? ctx.draft : await (
    edited ??
    llm.structured({
      site: "doc.chapter",
      system: chapterPrompt(rules),
      content: `${brief}${fb}`,
      schema: DocChapterSchema,
      effort: "medium",
      maxTokens: 12000,
    })
  );
  const problems = quoteProblems(chapter.paragraphs ?? [], ctx.availableQuotes);
  if (problems.length) throw new Error(`Invalid character quote: ${problems.join(" ")}`);
  return chapter;
}

export const DocCheckSchema = z.object({
  unsupported: z.array(
    z.object({
      quote: z.string().describe("The exact narration text with the problem"),
      problem: z
        .string()
        .describe(
          "What the source says instead, or that it says nothing about this",
        ),
    }),
  ),
});

/** A second reader checks the chapter against its own source: specific facts only, not framing or opinion. */
export async function checkChapter(
  llm: Llm,
  chapter: DocChapter,
  source: WikiArticle,
): Promise<string[]> {
  return (await checkChapterItems(llm, chapter, source)).map(
    (u) => `"${u.quote}": ${u.problem}`,
  );
}

/** The same check, keeping each problem's quote apart so a strict documentary can cut what stays unsupported. */
export async function checkChapterItems(
  llm: Llm,
  chapter: DocChapter,
  source: WikiArticle,
): Promise<Array<{ quote: string; problem: string }>> {
  const r = await llm.structured({
    site: "doc.check",
    system: `You are a documentary fact-checker. Compare the narration with the SOURCE. List every specific factual statement (a date, number, name, quote, ranking, sales figure, event or cause) that the source does not support or that contradicts it. Framing, scene-setting description, transitions and clearly marked opinion are fine. Be strict about numbers and quotes. A sentence about the source itself, a brief, a draft, a chapter being written or what is missing from the material isn't narration, even when it's true: list it. The SOURCE is research notes whose ⁽n⁾ marks name the original each line came from; where an original's own words are included (a section headed "[Outlet] headline"), check the narration against those words first: if the original says something different from the notes, list the claim with what the original says. A credit to an outlet the marks don't name for that fact is a problem, and so is any line that names Wikipedia. Return an empty list when everything checks out.`,
    content: `NARRATION:\n${chapter.paragraphs.map((p) => p.narration).join("\n\n")}\n\n${sourceHeading(source)}:\n${briefText(source)}`,
    schema: DocCheckSchema,
    effort: "medium",
  });
  return r.unsupported;
}

/** A quote's credit without any medium ("on Twitter", "in an email") the source text does not mention. */
export function groundedCredit(credit: string, hay: string): string {
  return credit
    .split(",")
    .filter((part) => {
      const m = part.toLowerCase().match(MEDIUM);
      if (!m) return true;
      // hay is normalised text: "e-mail" reads "e mail" there, so either spelling counts.
      const w = norm(m[0]);
      return hay.includes(w) || (/^e ?mail$/.test(w) && /\be ?mail/.test(hay));
    })
    .join(",")
    .trim();
}

const MEDIUM =
  /\b(twitter|tweet(ed)?|reddit|resetera|neogaf|forums?|message board|blog|instagram|bluesky|threads|facebook|usenet|newsgroup|e-?mail|memo|letter|slack|discord|text message|sms|chat|irc|dm)\b/;

const norm = (t: string) =>
  t
    .toLowerCase()
    .replace(/[‘’“”"']/g, "")
    .replace(/[^a-z0-9%$£€.]+/g, " ")
    .trim();

/**
 * On-screen facts must be in the source as written: a quote word for word, a
 * number's digits as the source writes them. Anything else is taken off the
 * screen (the narration keeps its wording; the checker has already read it).
 */
export function groundCallouts(
  chapter: DocChapter,
  source: WikiArticle,
): { chapter: DocChapter; removed: string[] } {
  const hay = norm(groundingText(source));
  const removed: string[] = [];
  const paragraphs = chapter.paragraphs.map((p0) => {
    // A mark copied from the notes never reaches the screen.
    const p = {
      ...p0,
      callout: {
        ...p0.callout,
        primary: stripRefMarks(p0.callout.primary),
        secondary: stripRefMarks(p0.callout.secondary),
      },
    };
    const c = p.callout;
    if (c.kind === "none")
      return {
        ...p,
        callout: { kind: "none" as const, primary: "", secondary: "" },
      };
    let ok = Boolean(c.primary.trim());
    if (ok && c.kind === "quote") ok = hay.includes(norm(c.primary));
    if (ok && c.kind === "stat") {
      const digits = c.primary.match(/\d[\d,.]*/g) ?? [];
      ok = digits.length > 0 && digits.every((d) => hay.includes(norm(d)));
    }
    if (ok && c.kind === "date") {
      const year = c.primary.match(/\b(19|20)\d\d\b/)?.[0];
      ok = !year || hay.includes(year);
    }
    if (ok && c.primary.length > 140) ok = false;
    if (ok) return p;
    removed.push(`${c.kind}: ${c.primary}`);
    return {
      ...p,
      callout: { kind: "none" as const, primary: "", secondary: "" },
    };
  });
  return { chapter: { ...chapter, paragraphs }, removed };
}

const wordCount = (t: string) => t.trim().split(/\s+/).filter(Boolean).length;

// ---------------------------------------------------------------- shot list

/**
 * A documentary's shot list, one moment per sentence (the long-form rankings' picture editor, widened):
 * the documentaries ran on a still with a small corner card every two minutes and repeated the same
 * three photos for whole chapters (GTA VI documentary, 27 Oct 2026). Each sentence now names what is on
 * screen and may carry a graphic (including a full-screen quote and a timeline), a kinetic caption, the
 * person it is about, or real-world B-roll from licensed stock.
 */
export const DOC_GRAPHIC_KINDS = [
  "none",
  "stat",
  "date",
  "list",
  "compare",
  "timeline",
  "quote",
  "headline",
  "delay",
  "span",
  "reviews",
  "versus",
  "source",
  "milestone",
  "people",
  // The wider suite (27 Oct 2026): a map, a bar chart, a share of a whole, technical specs, a family line.
  "map",
  "bars",
  "share",
  "specs",
  "lineage",
  // A guide's spoken verdict, stamped (LONG_VERDICT_STAMPS, src/editorial/longrules.ts); off, groundDocMoments drops it.
  "verdict",
] as const;
export {
  DOC_BEAT_KINDS,
  DOC_BEATS_MAX,
  beatGrounded,
  groundBeats,
  type DocBeat,
} from "./beats.ts";

export const DocMomentSchema = z.object({
  show: z
    .string()
    .describe(
      "What is on screen while this sentence is spoken: the game moment, place, person or real-world thing it names, 3-12 words",
    ),
  beat: z
    .enum(DOC_BEAT_KINDS)
    .optional()
    .describe(
      "The sound editor's cue for this sentence, on at most 3 sentences a chapter, each carrying a figure, a quote or a superlative: reveal (a surprise the sentence lands), key (the single most important line of the chapter, once), record (a first, biggest or fastest), turn (the story changes direction), quiet (reflective, let it breathe). Omit or 'none' otherwise",
    ),
  keywords: z
    .array(z.string())
    .max(4)
    .describe("1-4 short search terms for that picture"),
  broll: z
    .string()
    .describe(
      "Only when the sentence is about the real world rather than a game (a studio, money, a court case, crunch, a leak, a launch event, hardware): 2-4 plain words to search licensed stock footage, e.g. 'office at night', 'counting cash', 'server room', 'people queueing at a shop'. Never a game, a brand, a logo or a named person. Otherwise empty",
    ),
  graphic: z.object({
    kind: z.enum(DOC_GRAPHIC_KINDS),
    primary: z
      .string()
      .describe(
        "stat: the figure as the source writes it, e.g. '17 million'; date: e.g. 'September 2013'; list, compare, timeline: a 2-4 word heading; quote: the quote copied word for word from the SOURCE, 6-30 words; headline: the press story as a newspaper headline, 4-12 words, stating only what the SOURCE says; delay: what was delayed, e.g. 'GTA VI release'; span: e.g. '13 years in the making'; reviews: a 2-5 word heading; versus: a 2-5 word heading; source: a passage copied word for word from the SOURCE, 15-60 words; milestone: the record or first, 3-10 words, e.g. 'Fastest-selling entertainment product ever'; people: a 2-4 word heading; map: a 2-6 word heading, e.g. 'Where Rockstar North works'; bars, share, specs, lineage: a 2-5 word heading; verdict: CONFIRMED, REPORTED or BUSTED; none: empty",
      ),
    secondary: z
      .string()
      .describe(
        "stat/date: what it is, 2-6 words; quote: who said it and their role, e.g. 'Dan Houser, Rockstar co-founder', and where it was said only when the SOURCE says so, e.g. 'Leslie Benzies, on Twitter' or 'Dan Houser, in an internal email'; headline: the outlet as the SOURCE names it and the year, e.g. 'The Guardian, 2005', or just the year when the source names no outlet; delay: the reason in 2-8 words if the source gives one; milestone: the year; bars: what the figures count, 2-4 words, e.g. 'copies sold'; verdict: who said it, as the sentence names them; empty otherwise",
      ),
    items: z
      .array(z.string())
      .max(6)
      .describe(
        "list: 2-5 short items; compare: exactly two or three 'label:value' rows; map: 1-3 real places the SOURCE names (cities, states or countries) in the order the story moves, e.g. 'Edinburgh', 'New York City'; bars: 2-6 'label: figure' rows from the SOURCE, e.g. 'Grand Theft Auto V: 210 million'; share: 2-5 'label: percent' rows from the SOURCE; specs: 2-6 'label: value' technical rows from the SOURCE, e.g. 'RAM: 32 MB'; lineage: 2-5 names in order, each 'Name: year' when the SOURCE gives the year, e.g. 'DMA Design: 1987'; timeline: 2-5 'year: what happened' rows in time order, 2-6 words each, e.g. '2013: GTA V launches'; delay: exactly two dates, the original then the new, e.g. 'Fall 2025', 'May 26, 2026'; span: exactly two years, start then end; reviews: 2-6 'Outlet: score' rows exactly as the SOURCE gives them, e.g. 'IGN: 10/10'; versus: exactly two game titles from this documentary's chapters (listed), older first; source: one 2-8 word phrase of the passage to highlight; people: 1-4 'Full Name: role' rows; empty otherwise",
      ),
  }),
  emphasis: z
    .string()
    .describe(
      "0-4 words from this sentence to land on screen as a kinetic caption (a name or phrase), or empty",
    ),
  person: z
    .string()
    .describe(
      "The real person or character this sentence is mainly about, by full name, or empty",
    ),
});
/** A moment as stored: the writer's fields, plus the filler visual chosen later (src/assets/fillers.ts). */
export type DocMoment = z.infer<typeof DocMomentSchema> & {
  filler?: import("../render/fillerplan.ts").MomentFiller;
  /** EXPLAINERS (src/explainerstep.ts): the sentence's animated explainer; the filler chooser gives it the shot. */
  explainer?: import("../render/components/explainers/types.ts").Explainer;
};

export function docMomentsSchema(count: number) {
  return z.object({
    moments: z
      .array(DocMomentSchema)
      .min(count)
      .max(count)
      .describe(`Exactly ${count}: moment 1 for sentence 1, and so on`),
  });
}

export const DOC_MOMENTS_PROMPT = `You are the picture editor and motion-graphics designer for a long gaming documentary in the style of the best YouTube documentary channels. You get one chapter's narration as numbered sentences and its SOURCE, and return exactly one moment per sentence, in order.
The viewer should never sit on one picture for long. Every sentence names what is on screen ("show"), with 1-4 search keywords.
Explanatory graphics carry the story. Every sentence that states a figure, a date, a quote, a comparison or a record carries one (a spoken number with nothing on screen is a missed beat); across the chapter about half the sentences carry a graphic, never two in a row:
- quote: when the SOURCE quotes someone saying something revealing, put it on screen full size. Copy it word for word from the SOURCE (6-30 words) and name the speaker and role. One or two per chapter when the source has them; never invent or reword one.
- timeline: when a sentence moves through time or the chapter spans years, 2-5 "year: what happened" rows from the source, in order.
- compare: two or three "label:value" rows for a contrast the sentence draws ($59 against $69, 11 million against 25 million).
- stat: one striking figure the sentence says, exactly as the source writes it.
- date: the moment something happened.
- list: 2-5 things the sentence names.
- delay: when a release slipped, the original date struck through and the new one, both from the SOURCE.
- span: when the story spans years ("thirteen years after GTA V"), the start and end year.
- reviews: when the SOURCE lists critics' scores, up to six of them as it gives them.
- versus: when a sentence compares this game with another game in the documentary (graphics, map size, sales), the two titles from the chapter list.
- source: once or twice a chapter, the most telling passage of the SOURCE word for word, with the key phrase to highlight; it shows the viewer the record itself.
- milestone: a record or a first ("fastest-selling entertainment product in history"), as a game-style unlock.
- people: when a sentence introduces the people behind a decision, up to four names with their roles.
- map: when the story moves to a real place (the studio's city, a game's real-world setting, a launch abroad), 1-3 places the SOURCE names, cities or countries, in the order the story travels. About once a chapter when places matter.
- bars: when the SOURCE gives figures for two to six comparable things (sales of several games, budgets, team sizes), "label: figure" rows for a bar chart.
- share: when the SOURCE gives parts of a whole (a percentage split), 2-5 "label: percent" rows.
- specs: technical facts the SOURCE gives (hardware, engine, map size, team size, file size) as 2-6 "label: value" rows.
- lineage: when the SOURCE traces a family line (a studio renamed or bought, a series and its spin-offs), 2-5 names in order with their years.
- headline: when a sentence says the press or critics reported or reacted to something (a review, a scandal, a leak, a lawsuit, a launch), restate it as a newspaper headline of 4-12 words that says only what the SOURCE says, with the outlet and year the SOURCE gives. It appears as a recreated clipping, never a real outlet's page.
Every figure, year and quote in a graphic must be in the SOURCE.
B-roll: when a sentence is about the real world (the studio, its staff, money, contracts, a court case, a leak, crunch, a launch queue, a console), give "broll" a plain stock-footage search so a real shot can play; about one sentence in four. Never for something inside a game.
"emphasis" lands a complete name or phrase in about a third of the sentences without a graphic, never a fragment. "person" names the real person or character a sentence is mainly about.
"beat" is the sound editor's cue, on at most 3 sentences in the chapter and only where the sentence itself carries a figure, a quote or a superlative: "key" once, on the single most important line; "reveal" on a surprise the sentence lands; "record" on a first, biggest or fastest; "turn" where the story changes direction; "quiet" on a reflective line to let breathe. Never on sentence 1, never on two sentences in a row; leave it out everywhere else.`;

/** One moment per sentence of a chapter; a short answer is padded so no sentence goes without one. */
export async function writeDocMoments(
  llm: Llm,
  ctx: {
    game: string;
    chapterTitle: string;
    sentences: string[];
    source: WikiArticle;
    /** Every chapter's game, for a "versus". */
    games?: string[];
    /** What the retention curves taught about graphics (src/analytics.ts visualLessons). */
    lessons?: string;
    /** DOC_EVIDENCE: key beats show the record itself (src/editorial/evidence.ts EVIDENCE_RULE). */
    evidence?: boolean;
    /** LONG_VERDICT_STAMPS: a sentence that speaks a verdict gets its stamp. */
    verdicts?: boolean;
  },
): Promise<DocMoment[]> {
  const system = [
    DOC_MOMENTS_PROMPT,
    ...(ctx.evidence ? [EVIDENCE_RULE] : []),
    ...(ctx.verdicts ? [VERDICT_STAMP_RULE] : []),
  ].join("\n");
  const n = Math.max(1, ctx.sentences.length);
  let got: DocMoment[] = [];
  for (let attempt = 0; attempt < 2 && got.length !== n; attempt++) {
    try {
      const r = await llm.structured({
        site: "doc.shots",
        tier: "mid",
        system,
        content: `Chapter: ${ctx.chapterTitle} (${ctx.game})${ctx.games?.length ? `\nGames in this documentary's chapters: ${ctx.games.join("; ")}` : ""}\n\n${ctx.sentences.map((x, i) => `${i + 1}. ${x}`).join("\n")}\n\n${sourceHeading(ctx.source)}:\n${briefText(ctx.source)}${ctx.lessons ? `\n\n${ctx.lessons}` : ""}\n\nReturn exactly ${n} moments.`,
        schema: docMomentsSchema(n),
        effort: "low",
        maxTokens: 12000,
      });
      got = r.moments;
    } catch {
      // A list of the wrong length fails the schema; the second try or the padding covers it.
    }
  }
  const pad = (i: number): DocMoment => ({
    show: `${ctx.game}: ${ctx.sentences[i] ?? ctx.game}`.slice(0, 120),
    keywords: [ctx.game],
    broll: "",
    graphic: { kind: "none", primary: "", secondary: "", items: [] },
    emphasis: "",
    person: "",
  });
  return Array.from({ length: n }, (_, i) => got[i] ?? pad(i));
}

/**
 * On-screen facts in the shot list must be in the source as written, the same rule as the callouts:
 * a quote word for word, every number and year in a graphic. A graphic that fails is taken off the
 * screen (the sentence keeps its picture); two graphics in a row lose the second. The sound beats pass
 * their own grounding (groundBeats).
 */
/**
 * Who a "source" passage is credited to on screen (pure). A documentary's SOURCE is one Wikipedia article; the
 * weekly recap's and the explainer's are several articles under "[Outlet] title" headers, and crediting their
 * passages to Wikipedia (as the card did until 1 Nov 2026) put a false source on screen. The passage is credited
 * to the section it sits in: "Eurogamer: <title>", "Wikipedia: <article>", or our own earlier report.
 */
export function sourceCredit(passage: string, source: WikiArticle): string {
  const parts = source.text.split(/(?:^|\n)\[([^\]\n]+)\][ \t]*/);
  // Cited notes (PRIMARY_SOURCES): a passage of the notes is credited to the originals its sentences cite, never
  // to Wikipedia; plain notes keep the old credit.
  const cited = () =>
    source.refs?.length
      ? citedCredit(passage, parts[0] ?? source.text, source.refs, source.title)
      : `Wikipedia: ${source.title}`;
  if (parts.length < 3) return cited();
  const want = norm(passage);
  // A planned guide's sources follow its article: what comes before the first header is the article itself.
  if (parts[0]!.trim() && norm(parts[0]!).includes(want)) return cited();
  for (let i = 1; i + 1 < parts.length; i += 2) {
    if (!norm(parts[i + 1]!).includes(want)) continue;
    const head = parts[i]!.trim();
    const wiki = head.match(/^Background: (?:Wikipedia|research notes), "?([^"]+)"?/);
    if (wiki)
      return source.refs?.length
        ? `Research notes: ${wiki[1]}`
        : `Wikipedia: ${wiki[1]}`;
    if (/^Pulse Short/i.test(head))
      return "Pulse Gaming News: our earlier report";
    if (/^Coverage summaries/i.test(head)) return "News coverage: summaries";
    const title = stripRefMarks(parts[i + 1]!.split("\n")[0]!).trim();
    return title ? `${head}: ${title}` : head;
  }
  return `Sources: ${source.title}`;
}

/**
 * The credit for a passage of cited notes (pure): the originals its sentences' marks name ("Summarised from IGN
 * and Kotaku"), or "Research notes" when the passage cites nothing. Never Wikipedia.
 */
export function citedCredit(
  passage: string,
  text: string,
  refs: readonly WikiRef[],
  title: string,
): string {
  const want = norm(stripRefMarks(passage));
  const byN = new Map(refs.map((r) => [r.n, r]));
  const outlets: string[] = [];
  if (want)
    for (const line of text.split("\n"))
      for (const sentence of line.split(/(?<=⁾)\s+/)) {
        const sn = norm(stripRefMarks(sentence));
        if (sn.length < 12 || !(want.includes(sn) || sn.includes(want)))
          continue;
        for (const n of marksIn(sentence)) {
          const o = byN.get(n)?.outlet;
          if (o && !outlets.includes(o)) outlets.push(o);
        }
      }
  return outlets.length
    ? `Summarised from ${outlets.slice(0, 2).join(" and ")}`
    : `Research notes: ${title}`;
}

/** The text the on-screen facts are grounded in: the notes and the outlets (and years) their marks name. */
export function groundingText(
  source: Pick<WikiArticle, "text" | "refs">,
): string {
  return source.refs?.length
    ? `${source.text}\n${source.refs.map((r) => `${r.outlet} ${r.date?.slice(0, 4) ?? ""}`).join("\n")}`
    : source.text;
}

/**
 * A documentary's source list (pure): the originals its briefs read and cited (PRIMARY_SOURCES), else the articles
 * as before. Wikipedia is the map; the description credits the record.
 */
export function docSources(d: Pick<DocDraft, "chapters">): string[] {
  const originals = primaryCredits(
    d.chapters.map((c) => c.source),
    15,
  ).map((c) => c.url);
  if (originals.length) return originals;
  return [
    ...new Set(
      d.chapters.flatMap((c) => [c.source.url, ...(c.source.also ?? [])]),
    ),
  ];
}

/** The on-screen source line: the originals most read, else the old line. */
export function docAttribution(d: Pick<DocDraft, "chapters">): string {
  const names = [
    ...new Set(
      primaryCredits(
        d.chapters.map((c) => c.source),
        15,
      ).map((c) => c.name),
    ),
  ].slice(0, 3);
  return names.length
    ? `Sources: ${names.join(", ")} / Pulse`
    : "Sources: Wikipedia / Pulse";
}

export function groundDocMoments(
  moments: DocMoment[],
  source: WikiArticle,
  /** The documentary's chapter games: a "versus" may only name these (their pictures are on hand). */
  games?: string[],
  /** The sentences the moments were written for: a caption must end where its clause ends. */
  sentences?: string[],
  /** LONG_VERDICT_STAMPS: off, a verdict never reaches the screen; on, only where verdictProblem finds nothing. */
  verdicts = false,
): { moments: DocMoment[]; removed: string[] } {
  const hay = norm(groundingText(source));
  // A mark copied from the notes never reaches the screen.
  moments = moments.map((m) => ({
    ...m,
    graphic: {
      ...m.graphic,
      primary: stripRefMarks(m.graphic.primary),
      secondary: stripRefMarks(m.graphic.secondary),
      items: m.graphic.items.map(stripRefMarks),
    },
  }));
  const removed: string[] = [];
  const none = { kind: "none" as const, primary: "", secondary: "", items: [] };
  const digitsOk = (t: string) =>
    (t.match(/\d[\d,.]*/g) ?? []).every((d) => hay.includes(norm(d)));
  // Stricter for the charts: a figure must stand on its own in the source ("20" is not in "2002").
  const figuresOk = (t: string) =>
    (t.match(/\d[\d,.]*/g) ?? []).every((d) => {
      const f = norm(d)
        .replace(/[.]+$/, "")
        .replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      return new RegExp(`(^|[^0-9.])${f}($|[^0-9])`).test(hay);
    });
  let prevGraphic = false;
  const out = moments.map((m, i) => {
    const g = m.graphic;
    // The chapter's first sentence plays under its title card.
    let ok = g.kind !== "none" && i > 0;
    if (ok && g.kind === "quote")
      ok =
        wordCount(g.primary) >= 4 &&
        wordCount(g.primary) <= 40 &&
        hay.includes(norm(g.primary.replace(/^["“]|["”]$/g, "")));
    // Where a quote was said (a post, an email, a chat) picks its on-screen look, so it must be in the source too.
    if (ok && g.kind === "quote")
      g.secondary = groundedCredit(g.secondary, hay);
    if (ok && g.kind === "stat")
      ok = /\d/.test(g.primary) && digitsOk(g.primary);
    if (ok && g.kind === "date") {
      const year = g.primary.match(/\b(19|20)\d\d\b/)?.[0];
      ok = !year || hay.includes(year);
    }
    if (
      ok &&
      (g.kind === "timeline" || g.kind === "compare" || g.kind === "list")
    )
      ok =
        g.items.length >= 2 &&
        g.items.every((x) => digitsOk(x)) &&
        (g.kind !== "compare" || g.items.every((x) => x.includes(":"))) &&
        (g.kind !== "timeline" ||
          g.items.every((x) => /\b(19|20)\d\d\b/.test(x)));
    if (ok && g.kind === "headline") {
      // A recreated clipping: its figures and year from the source, and an outlet only as the source names it.
      const outlet = g.secondary.split(",")[0]!.trim();
      const year = g.secondary.match(/\b(19|20)\d\d\b/)?.[0];
      ok =
        wordCount(g.primary) >= 3 &&
        wordCount(g.primary) <= 14 &&
        digitsOk(g.primary) &&
        (!year || hay.includes(year)) &&
        (!outlet || /^(19|20)\d\d$/.test(outlet) || hay.includes(norm(outlet)));
    }
    if (ok && g.kind === "delay")
      ok =
        g.items.length === 2 &&
        g.items.every(
          (x) =>
            digitsOk(x) &&
            (!x.match(/\b(19|20)\d\d\b/) ||
              hay.includes(x.match(/\b(19|20)\d\d\b/)![0])),
        );
    if (ok && g.kind === "span") {
      const ys = g.items.map((x) => x.match(/\b(19|20)\d\d\b/)?.[0]);
      ok =
        ys.length === 2 &&
        ys.every((y) => y && hay.includes(y)) &&
        Number(ys[1]) > Number(ys[0]) &&
        (g.primary.match(/\d+/g) ?? []).every(
          (d) => d === String(Number(ys[1]) - Number(ys[0])) || hay.includes(d),
        );
    }
    if (ok && g.kind === "reviews")
      ok =
        g.items.length >= 2 &&
        g.items.every((x) => {
          const i = x.indexOf(":");
          return (
            i > 0 &&
            hay.includes(norm(x.slice(0, i))) &&
            digitsOk(x.slice(i + 1))
          );
        });
    if (ok && g.kind === "versus")
      ok =
        g.items.length === 2 &&
        g.items.every((x) => (games ?? []).some((t) => norm(t) === norm(x)));
    if (ok && g.kind === "source")
      ok =
        wordCount(g.primary) >= 10 &&
        wordCount(g.primary) <= 70 &&
        hay.includes(norm(g.primary)) &&
        (!g.items[0] || norm(g.primary).includes(norm(g.items[0])));
    if (ok && g.kind === "milestone") {
      const year = g.secondary.match(/\b(19|20)\d\d\b/)?.[0];
      ok =
        wordCount(g.primary) >= 2 &&
        wordCount(g.primary) <= 12 &&
        digitsOk(g.primary) &&
        (!year || hay.includes(year));
    }
    if (ok && g.kind === "people")
      ok =
        g.items.length >= 1 &&
        g.items.every((x) => {
          const i = x.indexOf(":");
          return i > 0 && hay.includes(norm(x.slice(0, i)));
        });
    // A map pins only places the source names and the place list knows (src/render/places.ts).
    if (ok && g.kind === "map")
      ok =
        g.items.length >= 1 &&
        g.items.length <= 3 &&
        g.items.every((x) => placeFor(x) && hay.includes(norm(x))) &&
        digitsOk(g.primary);
    if (ok && (g.kind === "bars" || g.kind === "share" || g.kind === "specs")) {
      const rows = g.items.map((x) => {
        const i = x.indexOf(":");
        return i > 0
          ? { a: x.slice(0, i).trim(), b: x.slice(i + 1).trim() }
          : undefined;
      });
      ok =
        rows.length >= 2 &&
        rows.length <= (g.kind === "share" ? 5 : 6) &&
        rows.every(
          (r) =>
            r &&
            r.a &&
            r.b &&
            (g.kind === "specs" || /\d/.test(r.b)) &&
            (/\d/.test(r.b) ? figuresOk(r.b) : hay.includes(norm(r.b))),
        ) &&
        figuresOk(g.primary);
    }
    if (ok && g.kind === "lineage")
      ok =
        g.items.length >= 2 &&
        g.items.length <= 5 &&
        g.items.every((x) => {
          const name = x.split(":")[0]!.trim();
          const year = x.match(/\b(19|20)\d\d\b/)?.[0];
          return (
            name && hay.includes(norm(name)) && (!year || hay.includes(year))
          );
        });
    if (ok && g.kind === "verdict") {
      ok =
        verdicts &&
        Boolean(sentences?.[i]) &&
        !verdictProblem(g, sentences?.[i] ?? "", hay);
      if (ok) g.primary = g.primary.trim().toUpperCase();
    }
    if (ok && prevGraphic) ok = false;
    if (g.kind !== "none" && !ok)
      removed.push(`${g.kind}: ${g.primary || g.items.join(" | ")}`);
    prevGraphic = ok;
    // The record's own words are credited to their article.
    // A kinetic caption is a whole name or phrase, never a fragment ("MORE", "FRESH AND NEW" landed on
    // unrelated stills, 29 Oct 2026 review), and never beside a graphic.
    const emphasis =
      ok || !wholePhrase(m.emphasis, sentences?.[i]) ? "" : m.emphasis.trim();
    if (ok && g.kind === "source")
      return {
        ...m,
        emphasis,
        graphic: { ...g, secondary: sourceCredit(g.primary, source) },
      };
    return ok ? { ...m, emphasis } : { ...m, graphic: none, emphasis };
  });
  // The sound beats: kept only where the sentence earns one (groundBeats); listed as "beat <kind>" so the
  // warning reads apart from a dropped graphic.
  const beats = groundBeats(out, sentences);
  removed.push(...beats.removed.map((r) => `beat ${r}`));
  return { moments: beats.moments, removed };
}

const FRAGMENT_WORDS = new Set(
  "more new fresh and the a an of it that this then just also very but so for to in on at by with from was were is are be".split(
    " ",
  ),
);
const UNSAFE_ON_SCREEN =
  /\b(kill(s|ed|er|ers|ing)?|murder\w*|dead|death|die[sd]?|dying|drugs?|cocaine|heroin|criminals?|guns?|shoot(s|ing)?|shot|blood\w*|suicide|rape\w*|terror\w*|war|nazi\w*|slaughter\w*)\b/i;
/**
 * One to four words that read as a complete name or phrase, not a stray word or a sentence's tail; never a
 * word advertisers dislike printed large (30 Oct 2026: "killer", "criminals" on screen). With the sentence
 * given, the phrase must end where a clause ends, so "DOWNLOAD CODES INSTEAD OF" never lands.
 */
export function wholePhrase(text: string, sentence?: string): boolean {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (!words.length || words.length > 4) return false;
  if (UNSAFE_ON_SCREEN.test(text)) return false;
  if (sentence && words.length > 2) {
    const at = sentence.toLowerCase().indexOf(text.trim().toLowerCase());
    if (at < 0) return false;
    const after = sentence.slice(
      at + text.trim().length,
      at + text.trim().length + 2,
    );
    if (after && !/^[\s]*$|^[\s]*[.,;:!?)"”'’]/.test(after)) return false;
  }
  const low = words.map((w) => w.toLowerCase().replace(/[^a-z0-9']/g, ""));
  if (low.every((w) => FRAGMENT_WORDS.has(w))) return false;
  if (words.length === 1 && low[0]!.length < 4 && !/\d/.test(low[0]!))
    return false;
  // A phrase does not open on a joining word or trail off on one ("the Malibu Club" is fine; "and the" is not).
  const open = new Set(["and", "or", "but", "of", "to"]);
  const close = new Set(["and", "the", "a", "an", "of", "to", "or", "but"]);
  return !open.has(low[0]!) && !close.has(low[low.length - 1]!);
}

/**
 * What the long-video rules ask of a first draft (pure), kept apart from validateChapter so a miss costs one revision
 * at most: the pipeline asks for these on the first draft only, and later misses are warnings. `written` is the
 * narration of the chapters before this one, so the script is what is measured.
 */
export function chapterRuleProblems(
  c: DocChapter,
  o: {
    rules: LongRules;
    written: readonly string[];
    loops?: readonly OpenLoop[];
    /** This chapter's number (1 is the first). */
    chapter: number;
  },
): string[] {
  const text = chapterText(c);
  const p: string[] = [];
  const you = youShortfall(o.written, text, o.rules.youFloor);
  if (you) p.push(you);
  const long = sentenceShortfall(o.written, text, o.rules.sentenceGate);
  if (long) p.push(long);
  if (o.rules.chapterAction) p.push(...guideActionProblems(text));
  if (o.rules.namePayoff && o.loops?.length)
    p.push(
      ...namedPayoffProblems(
        c.paragraphs.flatMap((x) => sentencesOf(x.narration)),
        o.loops,
        o.chapter,
      ),
    );
  return p;
}

export function validateChapter(
  c: DocChapter,
  opts: {
    /** The chapters written before this one: repeated wording and roles are checked against them. */
    earlier?: EarlierChapters;
    /** An earlier Pulse documentary on the same subject, whose wording must not come back. */
    priorDoc?: string;
    /** The grounded open loops and this chapter's number (1 is the first): its plant and payoff must be there. */
    loops?: readonly OpenLoop[];
    chapter?: number;
    availableQuotes?: readonly CutsceneQuote[];
  } = {},
): string[] {
  const p: string[] = [];
  const characterQuoteProblems = quoteProblems(c.paragraphs, opts.availableQuotes);
  p.push(...characterQuoteProblems);
  const text = chapterText(c);
  if (c.missing_evidence?.trim())
    p.push(
      `You reported missing evidence (${c.missing_evidence.trim()}). Write the chapter from what the material does cover.`,
    );
  if (c.paragraphs.length < DOC_PARAGRAPHS_MIN)
    p.push(
      `The chapter has ${c.paragraphs.length} paragraphs; it needs at least ${DOC_PARAGRAPHS_MIN}.`,
    );
  if (opts.loops?.length && opts.chapter)
    p.push(
      ...loopProblems(
        c.paragraphs.flatMap((x) => sentencesOf(x.narration)),
        opts.loops,
        opts.chapter,
      ),
    );
  const before = earlierOf(opts.earlier).map(chapterText);
  // Banned phrases, a possessive on a year, copied example lines, and how it sounds aloud.
  // Credits are checked across the whole video in the pipeline (src/editorial/attribution.ts), not chapter by chapter.
  p.push(
    ...phraseProblems(text),
    ...writingProblems(text, { long: true, attributions: false }),
  );
  p.push(...stockSegueProblems([...before, text].join(" ")));
  const thats = sentencesIn(text).filter((x) => /^That['’]s an?\b/.test(x));
  if (thats.length > 1)
    p.push(
      `${thats.length} sentences open "That's a" or "That's an"; keep one at most and start the others another way.`,
    );
  // The same seven words in two chapters: the documentary is repeating itself.
  const again = sharedRuns(text, before, 7);
  if (again.length)
    p.push(
      `"${again[0]}" repeats wording from an earlier chapter; say something new or refer back in a few words.`,
    );
  if (opts.priorDoc) {
    const copied = sharedRuns(text, [opts.priorDoc], 8);
    if (copied.length >= 2)
      p.push(
        `"${copied[0]}" repeats the wording of our earlier documentary on this subject; tell it in new words.`,
      );
  }
  // A role goes with a person's first mention in the documentary only.
  const roles = new Map<string, number>();
  for (const t of before)
    for (const [name, n] of roleMentions(t))
      roles.set(name, (roles.get(name) ?? 0) + n);
  for (const [name, n] of roleMentions(text))
    if ((roles.get(name) ?? 0) + n > 1) {
      p.push(
        `${name}'s role is spelled out again; give it on first mention only, then the surname.`,
      );
      break;
    }
  const words = c.paragraphs.reduce((n, x) => n + wordCount(x.narration), 0);
  if (words < DOC_CHAPTER_WORDS_MIN || words > DOC_CHAPTER_WORDS_MAX)
    p.push(
      `The chapter is ${words} words; it must be ${DOC_CHAPTER_WORDS_MIN}-${DOC_CHAPTER_WORDS_MAX}.`,
    );
  for (const [i, x] of c.paragraphs.entries()) {
    if (x.quote && !characterQuoteProblems.length) continue;
    const n = wordCount(x.narration);
    if (n < DOC_PARAGRAPH_WORDS_MIN - 10 || n > DOC_PARAGRAPH_WORDS_MAX + 20)
      p.push(
        `Paragraph ${i + 1} is ${n} words; keep paragraphs ${DOC_PARAGRAPH_WORDS_MIN}-${DOC_PARAGRAPH_WORDS_MAX}.`,
      );
  }
  // Advertiser-friendly words in the narration and on screen ("hidden sex minigame" became "hidden adult content").
  p.push(
    ...advertiserProblems(
      c.paragraphs
        .map(
          (x) => `${x.narration} ${x.callout.primary} ${x.callout.secondary}`,
        )
        .join(" "),
    ),
  );
  const callouts = c.paragraphs.filter((x) => x.callout.kind !== "none").length;
  if (callouts > Math.ceil(c.paragraphs.length / 2))
    p.push("Too many callouts: at most half the paragraphs carry one.");
  // A fresh question or tease every 150-300 words; a chapter that goes quiet for too long is sent back.
  p.push(...rehookProblems(c.paragraphs.map((x) => x.narration)));
  if (
    /let me know in the comments|like and subscribe|without further ado|buckle up/i.test(
      c.paragraphs.map((x) => x.narration).join(" "),
    )
  )
    p.push("Banned phrase.");
  return p;
}

// ---------------------------------------------------------------- bookends

export const DocBookendsSchema = z.object({
  intro: z.object({
    narration: z
      .string()
      .describe(
        "110-200 spoken words: a cold open on one vivid moment from the story, then what this documentary covers and why it matters; when the brief asks for a stacked hook, that order instead",
      ),
    on_screen: z.string().describe("3-8 word kicker under the title"),
    hook_stack: HookStackSchema.optional().describe(
      "Only when the brief asks for a stacked hook: its parts as the intro says them",
    ),
  }),
  outro: z.object({
    label: z
      .string()
      .describe("2-4 word card label, e.g. 'WHAT COMES NEXT' or 'THE LEGACY'"),
    narration: z
      .string()
      .describe(
        "90-180 spoken words: what the whole run adds up to and where the franchise stands now",
      ),
    on_screen: z.string().describe("3-8 word summary line"),
    about_index: z
      .number()
      .int()
      .optional()
      .describe(
        "Weekly recap only: the 0-based index, in the given order, of the story the outro is mostly about, so that story's footage plays behind it",
      ),
  }),
});
export type DocBookends = z.infer<typeof DocBookendsSchema>;

export async function writeBookends(
  llm: Llm,
  outline: DocOutline,
  chapters: Array<{ plan: DocChapterPlan; chapter: DocChapter }>,
  franchiseNotes: string,
  /**
   * priorDoc: an earlier Pulse documentary on the same subject, whose opening is not reused. loops: the
   * grounded open loops, so the cold open raises its own (src/editorial/openloops.ts). echo (DOC_BOOKEND_ENDING):
   * the outro's last two sentences return to the cold open's first image (BOOKEND_RULE).
   */
  opts: {
    priorDoc?: string;
    loops?: readonly OpenLoop[];
    echo?: boolean;
    /** A rejected draft's problems (validateBookends), for the second attempt to fix. */
    feedback?: string[];
    /** The long-video rules this script runs under (src/editorial/longrules.ts). */
    rules?: LongRules;
    /** LONG_OPENING_CONTRACT=fix: the source's dated quotes, the only ones the opening may use (datedQuotesIn). */
    quotes?: readonly DatedQuote[];
    /**
     * LONG_OPENING_CONTRACT=fix: the title the opening serves as it will go out (the one validateBookends grades
     * against), and whether the outline can carry a finish line to plant.
     */
    contract?: { title?: string; finishLine?: boolean };
  } = {},
): Promise<DocBookends> {
  const rules = opts.rules ?? NO_LONG_RULES;
  const raise = loopBrief(opts.loops ?? [], 0);
  // The title the contract's opening serves: the one it is graded against, else the outline's own.
  const openingTitle = rules.contract ? opts.contract?.title || outline.youtube?.title || outline.title : "";
  const fb = opts.feedback?.length
    ? `\n\nA previous draft was rejected. Fix every one of these problems:\n${opts.feedback.map((f) => `- ${f}`).join("\n")}`
    : "";
  const prior = opts.priorDoc
    ? `\n\nOur earlier documentary on this subject opened like this; open differently and reuse none of its wording:\n${sentencesIn(
        opts.priorDoc,
      )
        .slice(0, 12)
        .join(" ")}`
    : "";
  const digest = chapters
    .map(
      ({ plan, chapter }, i) =>
        `${i + 1}. ${plan.chapter_title} (${plan.game_title}, ${plan.year}): ${chapter.claims
          .slice(0, 6)
          .map((c) => c.claim)
          .join("; ")}`,
    )
    .join("\n");
  return llm.structured({
    site: "doc.bookends",
    system: `${HOUSE}

Write the intro and outro of a finished ${rules.guide ? "launch guide" : "documentary"}.
${rules.hookStack ? `${hookStackRule(rules.hookStack, rules.guide ? "guide" : "documentary")}${rules.verdicts ? `\nRight after the surprises, one line teaches the three verdicts this video gives every claim: confirmed, reported and busted, in those words.` : ""}${rules.youFloor ? `\n${youRule(rules.youFloor)}` : ""}\nThe intro runs 120-220 spoken words.` : `The intro is a cold open, in this order: the first sentence names a date, a place and a named person or an exact figure, inside one true moment from the chapters below; by about word 60 the stakes, as a consequence that tells the viewer how it ends (who lost what, or who won a generation): give away the outcome, hold back the how, which is what the strongest long videos in our study did; somewhere in the intro one short line that leans forward, saying in your own words that the first success was only the beginning; by about word 120 one line that names what this documentary is about, in your own words rather than a stock "This is the story of"; then a turn back to where it began, again in your own words. Never "In this video", never a greeting, and never a line you'd expect in any other documentary.`}
${rules.contract ? `${contractOpeningRule({ title: openingTitle, buyer: isBuyerGuide(openingTitle, rules.guide ? "guide" : "documentary"), quotes: opts.quotes, finishLine: opts.contract?.finishLine })}\n` : ""}${rules.claims ? `${CLAIMS_OPENING_RULE}\n` : ""}The outro closes in three moves: the verdict, answering the documentary's question in its first two sentences; where things stand today, with a date; and a last line that calls back to the opening moment or date. Use only facts from the chapter notes and the overview.${opts.echo ? `\n${BOOKEND_RULE}` : ""}`,
    content: `Documentary: ${outline.title}\nThe question it answers: ${outline.question ?? outline.title}\n\nChapters and their facts:\n${digest}\n\nOverview (research notes):\n${franchiseNotes.slice(0, 5000)}${prior}${raise ? `\n\n${raise}` : ""}${fb}`,
    schema: DocBookendsSchema,
    effort: "medium",
  });
}

/** The bookend ending (creator study no. 84): the documentary ends where it began. Checked by bookendEchoProblems. */
export const BOOKEND_RULE = `End where it began: the outro's last two sentences return to the cold open's first image, naming the same place, person, object or date as the intro's first sentence, and say in a few calm words what that moment means now that the whole story is told.`;

export function validateBookends(
  b: DocBookends,
  /** loops: the cold open must raise the loops planted there; echo: the outro must return to the opening image. */
  opts: {
    loops?: readonly OpenLoop[];
    echo?: boolean;
    /** The long-video rules, with the chapters' narrations, so a stacked hook's promises are checked as paid. */
    rules?: LongRules;
    chapters?: readonly string[];
    /**
     * LONG_OPENING_CONTRACT=fix: the title the opening serves and the source's dated quotes; the contract's opening
     * checks replace the intro's usual word range (src/editorial/longcontract.ts).
     */
    contract?: { title: string; quotes?: readonly DatedQuote[]; sources?: readonly string[] };
  } = {},
): string[] {
  const p: string[] = [];
  if (opts.rules?.contract && opts.contract) {
    const kind = opts.rules.guide ? "guide" : "documentary";
    p.push(
      ...buyerFramingProblems(b.intro.narration, opts.contract.title, kind),
      ...questionProblems(b.intro.narration, opts.contract.title),
      ...openingLengthProblems(b.intro.narration, opts.contract.quotes ?? []),
      ...quoteOpeningProblems(b.intro.narration, opts.contract.quotes ?? [], opts.contract.sources ?? []),
    );
  }
  if (opts.rules?.hookStack)
    p.push(
      ...hookStackProblems(
        b.intro.narration,
        b.intro.hook_stack,
        opts.rules.hookStack,
        opts.chapters ?? [],
        b.outro.narration,
      ),
    );
  if (opts.rules?.hookYouMin)
    p.push(...hookYouProblems(b.intro.narration, opts.rules.hookYouMin));
  if (opts.rules?.verdicts) p.push(...verdictHookProblems(b.intro.narration));
  if (opts.loops?.length)
    p.push(...loopProblems(sentencesOf(b.intro.narration), opts.loops, 0));
  if (opts.echo)
    p.push(...bookendEchoProblems(b.intro.narration, b.outro.narration));
  const i = wordCount(b.intro.narration);
  // Under the opening contract its own cap holds (openingLengthProblems above); a cold open still says something.
  if (opts.rules?.contract && opts.contract) {
    if (i < 35) p.push(`The intro is ${i} words; it needs at least 40 to ask the question and plant the finish line.`);
  } else if (i < 90 || i > 230) p.push(`The intro is ${i} words; it must be 110-200.`);
  p.push(...advertiserProblems(`${b.intro.narration} ${b.outro.narration}`));
  // Stock lines and copied example lines ("And that was only the start of it" opened both GTA documentaries).
  p.push(...phraseProblems(`${b.intro.narration} ${b.outro.narration}`));
  const o = wordCount(b.outro.narration);
  if (o < 70 || o > 210) p.push(`The outro is ${o} words; it must be 90-180.`);
  return p;
}

// ---------------------------------------------------------------- assembly

export interface DocDraft {
  topic: DocTopic;
  outline: DocOutline;
  chapters: Array<{
    plan: DocChapterPlan;
    chapter: DocChapter;
    source: WikiArticle;
    /** One per sentence across the chapter's paragraphs, in order. */
    moments?: DocMoment[];
  }>;
  bookends: DocBookends;
  /** The open loops pinned to their sentences (placeDocLoops), for the render's callback cues. */
  loops?: LoopPlacement[];
}

/**
 * Pins the grounded open loops to the finished draft's sentences (pure). The outline numbers chapters as it
 * planned them; a chapter dropped for want of a source shifts the rest, so each loop is mapped onto the
 * draft's own entries, and one whose chapter was dropped is named in `removed`.
 */
export function placeDocLoops(
  d: Pick<DocDraft, "outline" | "chapters" | "bookends">,
  loops: readonly OpenLoop[],
): { placed: LoopPlacement[]; removed: string[] } {
  const entryOf = d.outline.chapters.map((p) =>
    d.chapters.findIndex((c) => c.plan === p),
  );
  const sentences = d.outline.chapters.map((_, i) => {
    const c = d.chapters[entryOf[i]!];
    return c
      ? c.chapter.paragraphs.flatMap((x) => sentencesOf(x.narration))
      : [];
  });
  const r = placeOpenLoops(
    loops,
    sentencesOf(d.bookends.intro.narration),
    sentences,
  );
  const placed = r.placed.map((l) => ({
    ...l,
    plant: {
      ...l.plant,
      entry: l.plant.entry < 0 ? -1 : entryOf[l.plant.entry]!,
    },
    payoff: { ...l.payoff, entry: entryOf[l.payoff.entry]! },
  }));
  return { placed, removed: r.removed };
}

/**
 * A documentary script's open loops (pure): the ones its outline planted, else, for a script written before
 * they existed, the ones its own questions make (deriveOpenLoops). Moments index each chapter's sentences in
 * shot-list order; entry -1 is the cold open (the hook).
 */
export function loopsOfScript(script: Script): LoopPlacement[] {
  if (script.open_loops) return script.open_loops;
  const chapters: string[][] = [];
  for (const b of script.beats) {
    if (b.visual?.kind === "chapter" || !chapters.length) chapters.push([]);
    chapters[chapters.length - 1]!.push(...sentencesOf(b.narration));
  }
  return deriveOpenLoops(sentencesOf(script.hook), chapters);
}

export function narrationOfDoc(d: DocDraft): string {
  return [
    d.bookends.intro.narration,
    ...d.chapters.flatMap((c) => c.chapter.paragraphs.map((p) => p.narration)),
    d.bookends.outro.narration,
  ].join(" ");
}

export function docWordCount(d: DocDraft): number {
  return wordCount(narrationOfDoc(d));
}

/**
 * The common Script shape. Each paragraph is a beat; a chapter's first beat
 * carries the "chapter" card (number, title, game, year). Entries are the
 * chapters, ranked so that the highest rank is the first chapter: media is
 * gathered per entry in descending rank order, so entry i is chapter i.
 */
export function docToScript(d: DocDraft): Script {
  const n = d.chapters.length;
  const beats = d.chapters.flatMap(({ plan, chapter }, ci) =>
    chapter.paragraphs.map((p, pi) => ({
      narration: scrubWikipedia(p.narration),
      ...(p.quote ? { quote: p.quote } : {}),
      footage: p.footage,
      visual: (pi === 0
        ? {
            kind: "chapter",
            primary: plan.chapter_title,
            secondary: plan.game_title,
            value_a: ci + 1,
            items: [String(plan.year), plan.platforms],
          }
        : p.callout.kind === "none"
          ? { kind: "none", primary: "", secondary: "" }
          : {
              kind: p.callout.kind,
              primary: p.callout.primary,
              secondary: p.callout.secondary,
            }) as BeatVisual,
    })),
  );
  // LONG_CHAPTER_CADENCE: the paragraphs the writer marked as new moments, by beat, in plain words (never a chapter's first).
  const marks: Array<{ beat: number; label: string }> = [];
  let at = 0;
  for (const { chapter } of d.chapters)
    for (const [pi, p] of chapter.paragraphs.entries()) {
      const label = pi > 0 && p.mark ? plainChapterLabel(p.mark) : "";
      if (label) marks.push({ beat: at, label });
      at++;
    }
  // The originals first (PRIMARY_SOURCES); Wikipedia only when a chapter had nothing else to credit.
  const sources = docSources(d);
  return {
    ...(marks.length ? { moment_marks: marks } : {}),
    story_type: "other",
    game_title: d.topic.franchise,
    steam_search_term: "",
    headline: d.outline.title,
    hook: scrubWikipedia(d.bookends.intro.narration),
    hook_footage: { want: "cinematic", keywords: [d.topic.franchise] },
    beats,
    pulse_take: {
      label: d.bookends.outro.label.toUpperCase(),
      narration: withSignOff(scrubWikipedia(d.bookends.outro.narration)),
      on_screen: d.bookends.outro.on_screen,
    },
    loop_line: "",
    is_rumour: false,
    attribution: docAttribution(d),
    youtube: d.outline.youtube,
    claims: d.chapters.flatMap((c) =>
      c.chapter.claims.map((x) => ({
        claim: x.claim,
        source_url: c.source.url,
      })),
    ),
    entries: d.chapters.map(({ plan, moments }, ci) => ({
      rank: n - ci,
      game_title: plan.game_title,
      steam_search_term: plan.steam_search_term,
      year: plan.year,
      platforms: plan.platforms,
      photos: plan.photo_searches ?? [],
      ...(moments?.length ? { moments } : {}),
    })),
    evergreen_format: "documentary",
    runtime: "long",
    criterion: "",
    kicker: d.bookends.intro.on_screen || d.outline.kicker,
    sources,
    ...(d.loops ? { open_loops: d.loops } : {}),
    // Every chapter and the bookends were their own writer's answer, each with its own delivery tags.
    ...voiceTagsField(d),
  } as Script;
}

export const PhotoPickSchema = z.object({
  keep: z
    .array(z.number().int())
    .describe(
      "Indices of the photos that clearly show something this chapter is about (its studio, people, places, launch or the real place the game recreates), best first, at most 5. Empty if none fit",
    ),
});

/** A quick editor pass over archive search results: only photos that belong in this chapter survive. */
export async function pickPhotos(
  llm: Llm,
  chapter: { franchise: string; game: string; title: string; opening: string },
  candidates: Array<{ title: string; description: string }>,
): Promise<number[]> {
  if (!candidates.length) return [];
  const r = await llm.structured({
    site: "doc.photos",
    tier: "low",
    system:
      "You pick archive photos for a video game documentary chapter. Keep a photo only when it clearly shows something the chapter is about: the studio, its people, the city or real place the game is set in or based on, a launch event, the hardware of the era. Reject anything about an unrelated person, place or thing that merely shares a word.",
    content: `Documentary: ${chapter.franchise}\nChapter: ${chapter.title} (${chapter.game})\nOpening: ${chapter.opening.slice(0, 600)}\n\nPhotos:\n${candidates.map((c, i) => `${i}. ${c.title.replace(/^File:/, "")}: ${c.description.slice(0, 160)}`).join("\n")}`,
    schema: PhotoPickSchema,
    effort: "low",
  });
  return [...new Set(r.keep)]
    .filter((i) => i >= 0 && i < candidates.length)
    .slice(0, 5);
}

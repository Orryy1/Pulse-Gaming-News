import { z } from "zod";
import { speakable, speakContext } from "../voice/speakable.ts";
import { stripVoiceTags, voiceTexts, type VoiceTagMark } from "../voice/tags.ts";

export const STORY_TYPES = [
  "explainer",
  "release_date",
  "delay",
  "price",
  "sales",
  "reveal",
  "trailer",
  "update",
  "rumour",
  "review_scores",
  "hardware",
  "industry",
  "other",
] as const;

export const VISUAL_KINDS = [
  "title",
  "stat",
  "date",
  "quote",
  "list",
  "none",
  "timeline",
  "price",
  "score",
  "countdown",
  "compare",
  "rank",
  "platforms",
  "versus",
  "specs",
  "milestones",
  "chapter",
  "report",
] as const;

export const SelectionSchema = z.object({
  candidate_index: z
    .number()
    .describe("Index of the chosen candidate, or -1 if none is good enough"),
  reason: z.string(),
  story_type: z.enum(STORY_TYPES),
  game_title: z
    .string()
    .describe(
      "Exact official game title, or empty string if the story is not about one game",
    ),
  visual_dependency: z
    .enum(["none", "game_footage", "real_world_images"])
    .describe(
      "What a viewer must SEE for the story to land. none: the fact stands on its own (a date, a price, a delay, a number). game_footage: official trailers or store art of the game cover it. real_world_images: the point is real-world photos or video, leaked images, screenshots only outlets or fans have, merchandise, stunts, cosplay, fan creations or a new trailer's own shots",
    ),
});
export type Selection = z.infer<typeof SelectionSchema>;

export const FOOTAGE_WANTS = [
  "gameplay",
  "cinematic",
  "character",
  "world",
  "vehicle",
  "ui",
  "calm",
  "none",
] as const;
export const FootageSchema = z.object({
  want: z
    .enum(FOOTAGE_WANTS)
    .describe("What the picture should show while this line is spoken"),
  keywords: z
    .array(z.string())
    .max(4)
    .describe(
      "The thing, place, character or action the line names, 1-4 short terms",
    ),
});

export const BeatSchema = z.object({
  narration: z.string().describe("One or two short spoken sentences"),
  quote: z.string().optional().describe("ID of an available character quote, with its exact words alone in narration"),
  footage: FootageSchema.optional(),
  visual: z.object({
    kind: z.enum(VISUAL_KINDS),
    primary: z
      .string()
      .describe(
        "Big on-screen text: a number, date, short quote or 2-5 word phrase. For price: the new price as written, e.g. £69.99. For score: the score as written. Empty for kind none",
      ),
    secondary: z
      .string()
      .describe("Small label under the primary text. May be empty"),
    date_from: z
      .string()
      .optional()
      .describe("timeline only: the old date as ISO YYYY-MM or YYYY-MM-DD"),
    date_to: z
      .string()
      .optional()
      .describe(
        "timeline and countdown: the new or target date as ISO YYYY-MM or YYYY-MM-DD",
      ),
    was: z
      .string()
      .optional()
      .describe(
        "price only: the previous price as written, if the story gives one",
      ),
    region: z
      .string()
      .optional()
      .describe(
        "price only: region or platform the price applies to, e.g. UK or PS5",
      ),
    value_a: z.number().optional().describe("score only: the score 0-100"),
    items: z
      .array(z.string())
      .max(6)
      .optional()
      .describe(
        "compare: 2-5 rows as label:value, the subject row marked with a leading *; score: up to 3 outlet names; price: the same price in other currencies; platforms: 1-6 platform names; versus: exactly 2 rows as label:value, the subject marked with *; specs: 2-6 rows as label:value; milestones: 3-5 rows as ISO date:label, e.g. 2023-12:Trailer 1",
      ),
  }),
});

export const ScriptSchema = z.object({
  story_type: z.enum(STORY_TYPES),
  game_title: z.string(),
  steam_search_term: z
    .string()
    .describe("Term to find the game on the Steam store, or empty string"),
  headline: z.string().describe("On-screen headline, 3-8 words, no clickbait"),
  point: z
    .string()
    .optional()
    .describe(
      "The Short's one point in one plain sentence a casual viewer could repeat to a friend: who did what, the number that carries it and what it means for them. Never spoken; the clarity check reads the script against it",
    ),
  hook: z
    .string()
    .describe("First spoken line: the news itself in 5-10 words, game named"),
  beats: z.array(BeatSchema).describe("2-4 fact beats"),
  pulse_take: z.object({
    label: z
      .string()
      .describe(
        "Short card label such as WHY IT MATTERS, THE CONTEXT or THE TAKEAWAY",
      ),
    narration: z
      .string()
      .describe(
        "The Pulse angle: context, comparison or a clearly framed verdict",
      ),
    on_screen: z.string().describe("3-8 word on-screen summary of the take"),
  }),
  hook_footage: FootageSchema.optional().describe(
    "What the opening footage should show",
  ),
  person: z
    .string()
    .optional()
    .describe(
      "The real, well-known person this story is about when one person is the story (a director, executive, actor, streamer), as commonly written, e.g. 'Hideo Kojima'; empty when the story is about a game, a company or a product",
    ),
  people: z
    .array(z.string())
    .optional()
    .describe(
      "Every real person the narration names (artists, developers, actors, executives), as commonly written and spelled exactly as in the narration, e.g. ['Lana Del Rey', 'Keith Richards']; empty when none. Never bands, companies, outlets or characters",
    ),
  tracklist: z
    .array(z.object({ artist: z.string(), title: z.string() }))
    .optional()
    .describe(
      "Only for a story about a soundtrack, album or tracklist: the songs the sources name, each with its artist and title exactly as the sources give them (title empty when the source names the artist but not the song); at most 6; omit otherwise",
    ),
  loop_line: z
    .string()
    .describe(
      "Final spoken line that ties back to the hook so a rewatch feels seamless",
    ),
  stamp: z
    .object({
      word: z
        .string()
        .describe(
          "The single spoken word it lands on, exactly as written in the narration (e.g. 'November', 'delayed', '$49.99')",
        ),
      text: z
        .string()
        .describe(
          "1-3 words in capitals, 14 characters at most, e.g. 'NOV 19', 'DELAYED', 'FREE', '$49.99'",
        ),
      sub: z
        .string()
        .describe(
          "0-2 words under it, e.g. 'CONFIRMED', 'TO 2027', 'THIS WEEK', or empty",
        ),
      tone: z
        .enum(["confirm", "alert", "price", "neutral"])
        .describe(
          "confirm: official news; alert: a delay, a cut, a rumor; price: money; neutral: anything else",
        ),
    })
    .optional()
    .describe(
      "One rubber-stamp moment on the word that carries the news; omit when nothing deserves it",
    ),
  comment_question: z
    .string()
    .optional()
    .describe(
      "The question the channel posts as its own comment under this Short, to start the comments: one two-sided question about this story's specifics that a viewer can answer with their own opinion or choice, 6-18 words, ends with '?'. Never generic ('What do you think?', 'Thoughts?'), never a link, hashtag or mention, and not the same words as the loop line",
    ),
  desk_question: z
    .string()
    .optional()
    .describe(
      "The one question a viewer would ask before the take, as a second presenter at the desk would say it to the narrator: 5-12 words, ends with '?', in this story's own specifics and fresh words",
    ),
  story_year: z
    .number()
    .optional()
    .describe(
      "Only when the Short is about one specific older release and a later remake, remaster or reboot shares its name (the 2005 Need for Speed: Most Wanted, not the 2012 one): that release's year. Otherwise omit",
    ),
  thin_reason: z
    .string()
    .optional()
    .describe(
      "Only when the sources give the viewer nothing to care about beyond a name or a date: one plain sentence saying why. Otherwise omit",
    ),
  is_rumour: z.boolean(),
  attribution: z
    .string()
    .describe("On-screen source credit, e.g. 'Source: Xbox Wire / IGN'"),
  hashtags: z
    .array(z.string())
    .optional()
    .describe(
      "3-5 hashtags fans of this story actually search, most specific first: the game's common short name (#GTA6), its series (#GTA), the company or platform (#RockstarGames). No generic tags (#gaming, #gamer, #fyp, #viral, #shorts), no spaces",
    ),
  youtube: z.object({
    title: z
      .string()
      .describe("Front-load the game name, factual, under 90 characters"),
    description: z
      .string()
      .describe("2-4 sentences plus source credits. No hashtags in the body"),
    tags: z.array(z.string()),
    thumb_text: z
      .string()
      .optional()
      // A Short needs these too: they are its search tile (src/shortthumb.ts thumbWords), and its opening caption when they fit whole. Until
      // 9 Dec 2026 this said "long videos only", so 104 of 121 Shorts in 30 days got no tile and showed a raw frame.
      .describe(
        "The 1-4 words shown huge on the thumbnail, 26 characters at most. Long videos: the thumbnail. Shorts: the YouTube search tile. The hook, never the title restated: the surprise, the question or the number that raises it (\"40% OF ALL PLAYTIME\", \"HE ASKED FIRST\"). Premise only, never the payoff",
      ),
    /** Long videos: two alternative titles for YouTube's Test & compare (src/editorial/titles.ts). */
    title_variants: z.array(z.string()).optional(),
  }),
  claims: z.array(
    z.object({
      claim: z.string(),
      source_url: z
        .string()
        .describe("URL of the provided source that supports the claim"),
    }),
  ),
});
export type Script = z.infer<typeof ScriptSchema> & {
  /** EXPLAINERS (src/explainerstep.ts): the animated explainers on its beats or take, set at render; [] means none fit. */
  explainers?: import("./explainers.ts").ShortExplainer[];
  /** The series the Short belongs to (format redesign plan, src/series.ts): "why", "gta_file", "verdict" or
   * "news_control". Set by the pipeline, never by the writer; the weekly report sums subscribers by it. */
  series?: import("../series.ts").SeriesTag;
  /** The next-part line test (SERIES_NEXT_LINE): the day's arm, whether the line was said, and the part it named. */
  next_line?: { arm: "line" | "none"; said: boolean; part?: number; day?: string };
  /** The Why length test (WHY_LENGTH_AB, src/shortlengths.ts): the day's arm and the band the writer was given. */
  length_arm?: { arm: import("../shortlengths.ts").LengthArm; band: string };
  /** The ending test (ENDING_FORMS_SHARE, src/editorial/endingforms.ts): the side, the closing form and whether a lead-in slipped through. */
  ending?: import("./endingforms.ts").EndingRecord;
  /**
   * Who wrote the script (always recorded, src/editorial/authorship.ts): Claude or Codex for the main draft's last
   * answer, the model, whether it fell back from the provider it was meant for, and WRITER_SPLIT's reason.
   */
  writer?: import("./authorship.ts").WriterRecord;
  /** The writer's delivery tags, lifted out of the fields and kept for the voice only (src/voice/tags.ts). */
  voice_tags?: VoiceTagMark[];
  /**
   * This episode's own spoken forms, token to words ("RE4": "Resident Evil 4"), learned when the voice spelled a
   * token out (src/voice/pronounce.ts). Applied wherever the narration is made speakable; captions keep the script.
   */
  say_as?: Record<string, string>;
  /** Evergreen ranking Shorts carry their entries so media can be gathered per entry. */
  entries?: Array<{
    rank: number;
    game_title: string;
    steam_search_term: string;
    year: number;
    platforms: string;
    icon?: string;
    photos?: string[];
    moments?: import("./longform.ts").AnyMoment[];
    /** A recap chapter: the Short whose checked media it reuses. */ from_episode?: string;
  }>;
  /** Which evergreen format produced the Short, for its title formula. */
  evergreen_format?:
    | "ranking"
    | "best_per_year"
    | "versus"
    | "years_later"
    | "still_good"
    | "release_radar"
    | "weekly_recap"
    | "rarest_achievements"
    | "hardest_achievements"
    | "documentary"
    | "steam_climbers"
    | "steam_deals"
    | "every_game"
    /** Buy, Wait or Skip (src/editorial/verdict.ts): one game, one price, one verdict. */
    | "buy_wait_skip";
  /** "The Story of Every [series] Game" (src/editorial/everygame.ts): each beat's game, year, hardware and year stamp. */
  every_game?: import("./everygame.ts").EveryGameMeta;
  /** A "why it died" film (src/whydied.ts, WHY_DIED_ENABLED): the game, the concrete loss its title carries, the target length. */
  why_died?: import("../whydied.ts").WhyDiedMeta;
  /** LONG_CHAPTER_CADENCE: the story's moments inside chapters, each a plain label on the beat it starts (src/strandframe.ts). */
  moment_marks?: Array<{ beat: number; label: string }>;
  /** "long" for the weekly 16:9 ranking video; absent or "short" otherwise. */
  runtime?: "short" | "long";
  /** Long-form: the one criterion the ranking uses, shown under the title. */
  criterion?: string;
  /** Long-form: the kicker line under the intro title. */
  kicker?: string;
  /** Documentary: the articles the script was written from, credited in the description. */
  sources?: string[];
  /** Documentary: the questions it raises and answers, pinned to their sentences (src/editorial/openloops.ts). */
  open_loops?: import("./openloops.ts").LoopPlacement[];
  /** The weekly news recap (a long video built on the documentary shape). */
  recap?: boolean;
  /** The week's biggest story, explained (src/editorial/explained.ts): a documentary-shaped script about one story. */
  explained?: boolean;
  /** A news Short's structure (src/editorial/skeletons.ts skeletonKey), under SHORT_SKELETONS; absent otherwise. */
  skeleton?: string;
  /** SHORT_PAYOFF_GATE's gate arm: the question the hook plants and the answer held to the end (src/editorial/payoff.ts). */
  payoff?: import("./payoff.ts").PayoffPlan;
  /** SHORT_PAYOFF_GATE: the Short's arm and how it measured against the held-answer rules; absent while the gate is off. */
  payoff_gate?: import("./payoff.ts").PayoffRecord;
  /** SCRIPT_DESK's desk arm: the writer's angle sentence, hold mode, kill and source gap (src/editorial/desk.ts). */
  desk_plan?: import("./desk.ts").DeskPlan;
  /** SCRIPT_DESK: the editor's desk's arm, each read's six scores and note, the rewrites and the version kept. */
  desk?: import("./desk.ts").DeskRecord;
  /** SCRIPT_ROOM: the writers' room's arm, its pack, angles, each critic's marks, a kill or fallback and its calls. */
  room?: import("./room.ts").RoomRecord;
  /** FIRST_SECOND_PANEL: the first second as a viewer meets it, the audience critic's stop mark and, under "on", the
   * openings marked blind and the one kept (src/panel/firstsecond.ts). */
  first_second?: import("../panel/firstsecond.ts").FirstSecondRecord;
  /** PACKAGING_PANEL (long videos): the audience critic's order of the factory's own title and thumbnail-text
   * candidates, what the factory chose and, under "on", what was used (src/panel/packagingpanel.ts). */
  packaging_panel?: import("../panel/packagingpanel.ts").PackagingPanelRecord;
  /** Long video: the entry whose media plays behind the outro, when it is not the last. */
  take_entry?: number;
  /** A Short cut from a long ranking: the full video, this entry's rank and the comment question. */
  cutdown?: {
    parent_video: string;
    rank: number;
    total: number;
    question: string;
    theme?: string;
    /** A Short cut from a weekly guide (src/funnel.ts): the guide's title, and the test arm ("none": no pointer). */
    guide?: string;
    funnel?: "link" | "none";
    /** FUNNEL_ALL_LONGS: what the parent is, for the spoken and shown link ("guide" when absent). */
    kind?: "guide" | "documentary" | "video";
  };
  /** A gameplay Short from the owner's own recordings: the test, its answer and the Leonida Intel page it belongs to. */
  gameplay?: {
    inbox_id: string;
    question: string;
    result: string;
    result_line: string;
    experiment_number: number;
    experiment_slug: string | null;
    radio: boolean;
    /** The clip really tests its question for GTA 6's players (src/gameplay.ts articleFields); older Shorts lack it. */
    real_test?: boolean;
    /** Cut from the live stream minutes after it happened (LIVE_CLIPS): one-tap card, out on approval. */
    live?: boolean;
    /** Another streamer's play, used with permission: the credit shown ("Gameplay: Spencey96 on Twitch"). */
    credit?: string;
    /** The rebuilt Short (src/gameplaydirect.ts): the cut's timing and the narrator's lines; older Shorts lack it. */
    direct?: {
      hook: string;
      setup: string;
      payoff_line: string;
      loop_line: string;
      segments: Array<{ start: number; end: number }>;
      seconds: number;
      payoff_at: number;
      focus_start: number;
      focus_payoff: number;
    };
  };
  /** A translated twin: the original's episode and video, the language, and its pinned comment in that language. */
  twin?: {
    parent: string;
    parent_video: string;
    language: string;
    pinned: string;
  };
  /** CHARACTER_QUOTES (src/editorial/charquote.ts): the game's own lines played between the narrator's lines. */
  character_quotes?: import("./charquote.ts").CharacterQuote[];
  /** GTA_GUIDES (src/gtaguide.ts): a GTA 6 guide list: its kind, count, thumbnail words and each item's label. */
  gta_guide?: import("../gtaguide.ts").GtaGuideMeta;
};
export type BeatVisual = z.infer<typeof BeatSchema>["visual"];

export const FactCheckSchema = z.object({
  verdict: z.enum(["pass", "fail"]),
  issues: z.array(
    z.object({
      quote: z.string().describe("The exact script text with the problem"),
      problem: z.string(),
      severity: z.enum(["blocker", "minor"]),
    }),
  ),
  rumour_labelling_ok: z.boolean(),
  summary: z.string(),
});
export type FactCheck = z.infer<typeof FactCheckSchema>;

export const VisionQaSchema = z.object({
  verdict: z.enum(["pass", "fail"]),
  problems: z.array(z.string()),
  notes: z.string(),
});
export type VisionQa = z.infer<typeof VisionQaSchema>;

const DANGLING =
  /[,;:\s]+(because|and|so|but|which|that|or|as|while|when|since|until|cause|cos|plus|then)\s*(\.\.\.|…)?\s*$/i;

/** A last line left hanging ("And that spark starts now, because"). */
export function loopLineUnfinished(line: string): boolean {
  const t = line.trim();
  return (
    DANGLING.test(t) ||
    /(\.\.\.|…)$/.test(t) ||
    (t.length > 0 && !/[.!?]["”')]?$/.test(t))
  );
}

/** The safety net when a rewrite still leaves it hanging: the dangling word goes and the sentence ends. */
export function tidyLoopLine(line: string): string {
  let t = line
    .trim()
    .replace(/(\.\.\.|…)$/, "")
    .trim();
  while (DANGLING.test(t)) t = t.replace(DANGLING, "").trim();
  if (t && !/[.!?]["”')]?$/.test(t)) t = `${t.replace(/[,;:]+$/, "")}.`;
  return t;
}

/**
 * What the voice says, as one text. Only the voice asks for `tags` (pipeline.ts, the narration step): the
 * writer's delivery tags go back in where their words still stand. Every other caller gets plain words.
 */
export function narrationOf(
  s: Pick<
    Script,
    "hook" | "beats" | "pulse_take" | "loop_line" | "voice_tags" | "say_as"
  >,
  opts: { tags?: boolean } = {},
): string {
  const ctx = speakContext(s.say_as); // one script: "gigabytes" in the hook, "gigs" after it
  const texts = [
    s.hook,
    ...s.beats.map((b) => b.narration),
    s.pulse_take.narration,
    tidyLoopLine(s.loop_line),
  ].map((t) => t.trim());
  return (opts.tags ? voiceTexts(texts, s.voice_tags) : texts)
    .map((t) => speakable(t, ctx))
    .filter(Boolean)
    .join(" ");
}

export function wordCount(text: string): number {
  // A delivery tag is acted, not said: it is never a word.
  return stripVoiceTags(text).split(/\s+/).filter(Boolean).length;
}

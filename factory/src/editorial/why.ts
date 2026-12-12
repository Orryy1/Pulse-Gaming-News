// The "Why" Short: one question about a well-known game, answered in the Pulse voice in 25-40
// seconds (thesis, evidence, the fair counterpoint, a verdict, and a last line that hands back to
// the question so the Short loops). The format that travels for small gaming channels: "Why Rockstar
// IGNORES GTA 4" took 177k views on a 3.3k-subscriber channel. Old games and fan grievances beat
// today's headline. The answer is grounded in the game's Wikipedia article (development, reception,
// legacy, re-releases), fetched by the factory, and fact-checked like any news Short.
//
// Story-first (owner, 1 Nov 2026): our own "Why Rockstar Never Made a San Andreas Sequel" was watched 83%
// and brought the most subscribers of any Short, against 39-46% and 0-1 for big-game news. What it had, and
// what the niche study (26 Oct, 2,918 transcripts) found in the hits: a game people love, one story engine
// (a person, a failure, a rivalry, a comeback, a road not taken) and a turning point the viewer half
// remembers. So the editor sees a list of well-loved games with arcs (WHY_SEEDS) beside the store's top
// sellers, names the arc it sees, and two freshness rules hold for WHY_FRESH_DAYS (14): no game or topic
// twice, and no hook opening the same way (src/pipeline.ts maybeSelectWhy, stepScript). The last line points
// the viewer at a reason to follow (the full documentary or ranking on the same game, else the daily series)
// without breaking the loop; since 13 Nov 2026 that pointer lives in the pinned comment only (followRule).
import { z } from "zod";
import type { Llm } from "./llm.ts";
import type { EvergreenCandidate } from "./evergreen.ts";
import { voiceFor } from "./voice.ts";
import { videoPlugProblems } from "./shortrules.ts";
import type { ArticleText } from "../discovery/article.ts";
import { stripRefMarks } from "../discovery/wikirefs.ts";

/**
 * Well-loved games whose history has a turning point a Why Short can answer from Wikipedia: a sequel that
 * never came, a studio's change of course, a comeback, a remake after a long silence. Rotated by the day.
 */
export const WHY_SEEDS: string[] = [
  "Grand Theft Auto: San Andreas",
  "Grand Theft Auto IV",
  "Red Dead Redemption",
  "Bully",
  "Max Payne 3",
  "Half-Life 2",
  "Portal 2",
  "Left 4 Dead 2",
  "Fallout: New Vegas",
  "The Elder Scrolls V: Skyrim",
  "BioShock",
  "Mass Effect 2",
  "Halo 3",
  "Call of Duty 4: Modern Warfare",
  "Star Wars: Battlefront II",
  "Titanfall 2",
  "Super Mario 64",
  "The Legend of Zelda: Ocarina of Time",
  "The Legend of Zelda: Majora's Mask",
  "F-Zero GX",
  "Metroid Prime",
  "GoldenEye 007",
  "Banjo-Kazooie",
  "Pokemon Red and Blue",
  "Final Fantasy VII",
  "Metal Gear Solid",
  "Silent Hill 2",
  "Resident Evil 4",
  "Diablo II",
  "StarCraft",
  "World of Warcraft",
  "Shenmue",
  "Crash Bandicoot",
  "Spyro the Dragon",
  "Jak and Daxter: The Precursor Legacy",
  "Sly Cooper and the Thievius Raccoonus",
  "Burnout 3: Takedown",
  "Need for Speed: Most Wanted",
  "SSX Tricky",
  "Splinter Cell: Chaos Theory",
  "Prince of Persia: The Sands of Time",
  "Cyberpunk 2077",
  "No Man's Sky",
  "Minecraft",
];

/** The Why editor's list: today's well-loved seeds first, then the evergreen candidates (top sellers, franchises). */
export function whyCandidates(
  base: EvergreenCandidate[],
  dayKey: string,
  take = 12,
): EvergreenCandidate[] {
  const rotate = Number(dayKey.replace(/-/g, "")) % WHY_SEEDS.length;
  const seeds = [...WHY_SEEDS.slice(rotate), ...WHY_SEEDS.slice(0, rotate)]
    .slice(0, take)
    .map((name) => ({
      name,
      source: "well-loved game",
      note: "a turning point fans remember",
    }));
  const have = new Set(seeds.map((s) => s.name.toLowerCase()));
  return [...seeds, ...base.filter((b) => !have.has(b.name.toLowerCase()))];
}

export const WhyTopicSchema = z.object({
  candidate_index: z
    .number()
    .describe(
      "Index of the candidate the question is about, or -1 if none gives a strong question",
    ),
  question: z
    .string()
    .describe(
      "The question the Short answers, as a viewer would ask it, e.g. 'Why has Rockstar never remastered GTA 4?'",
    ),
  title: z
    .string()
    .describe(
      "The YouTube title: the question or a claim with a named company or game and a verb, under 60 characters, e.g. 'Why Rockstar Keeps Ignoring GTA 4'",
    ),
  game: z
    .string()
    .describe("The game the question is about, its exact official title"),
  wikipedia_title: z
    .string()
    .describe(
      "The exact English Wikipedia article title for that game, e.g. 'Grand Theft Auto IV'",
    ),
  arc: z
    .string()
    .describe(
      "The story in three short beats: what fans loved, the turn, where it stands now",
    ),
  angle: z
    .string()
    .describe(
      "One sentence: the likely answer the article supports, which the writer will test against the sources",
    ),
  reason: z.string(),
});
export type WhyTopic = z.infer<typeof WhyTopicSchema>;

export function whyTopicPrompt(): string {
  return `You are the editor of Pulse Gaming News choosing today's "Why" Short.

${voiceFor("news")}

A "Why" Short answers one question about a well-known game in 25-40 seconds. The questions that travel are the ones fans already argue about, with a named company or game and a grievance, a mystery or a surprise: "Why has Rockstar never remastered GTA 4?", "Why did Nintendo stop making F-Zero?", "Why does Call of Duty 4 still feel modern?", "Why did Konami walk away from Silent Hill for a decade?". Old games and nostalgia beat today's headline: our best Short of all, watched 83% of the way, asked why Rockstar never made a San Andreas sequel.
Pick for the story, not the news:
- A game people love and remember fondly, famous enough that a cold viewer knows it. The candidates marked "well-loved game" are a starting list; a top seller only when its own history has a turn worth telling (a broken launch and a comeback, say).
- One story engine with a turning point: a sequel that never came, a studio that changed course, a person who left, a rivalry, a comeback, a remake after years of silence. Name it in "arc" as three beats (what fans loved, the turn, where it stands now). A question with no turn ("Why is Minecraft popular?") is weak.
- Its English Wikipedia article (development, reception, legacy, re-releases, sequels) can honestly answer the question. Never pick a question only rumor or speculation could answer.
- Advertiser-friendly: no tragedies, lawsuits about people, violence or politics as the subject.
- Never repeat a question already covered, and never a game listed under "Games used recently" (the channel keeps every game off limits for two weeks after its Why Short).
Return candidate_index -1 if nothing makes a strong question today.`;
}

export interface WhyRecent {
  /** Questions covered in the last 120 days. */
  covered: string[];
  /** Games of the Why Shorts in the last WHY_FRESH_DAYS. */
  games: string[];
  /** Topic slugs (story hashes without "why:") in the last WHY_FRESH_DAYS. */
  slugs: string[];
}

export async function selectWhyTopic(
  llm: Llm,
  candidates: EvergreenCandidate[],
  covered: string[],
  demand = "",
  recentGames: string[] = [],
  feedback: string[] = [],
): Promise<WhyTopic> {
  const games = recentGames.length
    ? `\n\nGames used recently (never pick these):\n${recentGames.map((g) => `- ${g}`).join("\n")}`
    : "";
  const fix = feedback.length
    ? `\n\nYour last pick was refused:\n${feedback.map((f) => `- ${f}`).join("\n")}\nPick again.`
    : "";
  return llm.structured({
    system: whyTopicPrompt(),
    content: `Candidates:\n${candidates.map((c, i) => `${i}. ${c.name} (${c.source}${c.note ? `: ${c.note}` : ""})`).join("\n")}\n\nQuestions covered recently:\n${covered.map((c) => `- ${c}`).join("\n") || "- none"}${games}${demand ? `\n\n${demand}` : ""}${fix}`,
    schema: WhyTopicSchema,
    effort: "low",
  });
}

/** The URL slug of a Why question: its story hash is "why:<slug>". */
export function whySlug(question: string): string {
  return question
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80);
}

/** A game's franchise words: lowercased, the subtitle after a colon, numbers and roman numerals dropped. */
export function franchiseWords(game: string): string {
  return game
    .toLowerCase()
    .replace(/(:| - | – |\().*$/, "")
    .replace(/[^a-z0-9' ]/g, " ")
    .split(/\s+/)
    .filter((w) => w && !/^(\d+|[ivx]+|the)$/.test(w))
    .join(" ");
}

/** The same game (not just the same franchise): exact match once punctuation and case are set aside. */
export function sameGame(a: string, b: string): boolean {
  const n = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  return !!n(a) && n(a) === n(b);
}

/** One franchise: "Grand Theft Auto: San Andreas" and "Grand Theft Auto VI" both read "grand theft auto". */
export function sameFranchise(a: string, b: string): boolean {
  const x = franchiseWords(a);
  const y = franchiseWords(b);
  if (!x || !y) return false;
  const has = (long: string, short: string) =>
    ` ${long} `.includes(` ${short} `);
  return has(x, y) || has(y, x);
}

/** Why a pick breaks the freshness rules (same game or topic within WHY_FRESH_DAYS); empty when it is fresh. */
export function whyFreshProblems(
  topic: Pick<WhyTopic, "game" | "question">,
  recent: Pick<WhyRecent, "games" | "slugs">,
  days: number,
): string[] {
  const out: string[] = [];
  if (recent.games.some((g) => sameGame(g, topic.game)))
    out.push(
      `${topic.game} already had a Why Short in the last ${days} days; pick another game.`,
    );
  if (recent.slugs.includes(whySlug(topic.question)))
    out.push(
      `"${topic.question}" was answered in the last ${days} days; pick another question.`,
    );
  return out;
}

/** The first three words of a hook, lowercased and without punctuation: its opening. */
export function hookOpening(hook: string): string {
  return hook
    .trim()
    .split(/\s+/)
    .slice(0, 3)
    .join(" ")
    .toLowerCase()
    .replace(/[^a-z0-9' ]/g, "");
}

/**
 * The shape a hook opens with, coarse enough that three in a row read as a template: a question, a quote, a
 * figure first, a contrast (a fact, then a short turn: "Rockstar never made a sequel."), or a plain claim.
 */
export function hookShape(hook: string): string {
  const h = hook.trim();
  const first = h.split(/(?<=[.?!])\s+/)[0] ?? h;
  if (/^["“']/.test(h)) return "quote";
  if (/\?$/.test(first)) return "question";
  if (/^(\$?\d|one|two|three|four|five|six|seven|eight|nine|ten)\b/i.test(h))
    return "figure";
  const sentences = h.split(/(?<=[.?!])\s+/).filter(Boolean);
  if (
    sentences.length >= 2 &&
    (sentences[sentences.length - 1]!.split(/\s+/).length <= 6 ||
      /\b(never|not once|still|then|yet|but)\b/i.test(
        sentences.slice(1).join(" "),
      ))
  )
    return "contrast";
  if (/,\s*(then|but|yet)\b/i.test(h)) return "contrast";
  return "claim";
}

/**
 * Why a Why Short's hook repeats an opening: the same first three words as any Why Short in WHY_FRESH_DAYS,
 * or the same shape as each of the last two (newest first), which would make three in a row.
 */
export function whyHookProblems(hook: string, recentHooks: string[]): string[] {
  const out: string[] = [];
  const open = hookOpening(hook);
  if (open && recentHooks.some((h) => hookOpening(h) === open))
    out.push(
      `The hook opens "${hook.trim().split(/\s+/).slice(0, 3).join(" ")}" like a recent Why Short; open it another way.`,
    );
  const shape = hookShape(hook);
  const last = recentHooks.slice(0, 2).map(hookShape);
  if (last.length === 2 && last.every((s) => s === shape))
    out.push(
      `The last two Why Shorts also opened with a ${shape} hook; use another shape (a question, a contrast, a figure, a quote or a claim).`,
    );
  return out;
}

/** What the viewer is pointed to at the end: our long video on the same game, or the daily series. */
export interface WhyFollow {
  kind: "documentary" | "ranking" | "series";
  /** The long video's title, when there is one. */
  title?: string;
  videoId?: string;
  /** The franchise as the viewer says it, for the line ("our GTA documentary"). */
  franchise?: string;
}

/**
 * The writer's instruction for the last line. It used to point the viewer at our documentary, ranking or the daily
 * series ("our full GTA documentary checks which launch promises survive the trip"); since 13 Nov 2026 (owner: the
 * scripts were unclear, and plugs tacked on at the end were part of it) the narration points nowhere. The long video
 * is linked in the pinned comment (whyPinnedLine) and as the related video, so the viewer still finds it.
 */
export function followRule(_follow?: WhyFollow): string {
  return `- the loop_line points to nothing outside this Short: no documentary, ranking, guide or "next Why" plug and no "like and subscribe". The pinned comment carries the link. It is the Short's own last line: the answer said plainly, or a hand-back to the question, in one sentence of at most 22 words.`;
}

/** A generic call to action: the reason must be the next story, never the button. */
const GENERIC_CTA =
  /\b(subscribe|smash (that|the)|hit (the )?(like|bell)|like (and|&) (sub|follow)|follow for more|don'?t forget to)\b/i;

/** Why a Why Short's loop line misses its reason to follow, or turns it into a generic plea; empty when it is fine. */
/**
 * A Why Short has to answer its question. 2 Nov 2026: the Silent Hill Short asked why Konami went to casinos, then
 * said "Konami's reasons aren't in the record, and we won't guess". Honest, but a question with no payoff; a pick
 * like that should be rewritten around what the sources do explain, or dropped for a game whose story they tell.
 */
export function whyAnswerProblems(narration: string): string[] {
  return /\b(?:reasons?|motives?)\b[^.?!]{0,40}\b(?:aren't|are not|isn't|is not|unknown|never)\b|won't guess|will not guess|no one knows|nobody knows|never explained|hasn't said why|has not said why/i.test(
    narration,
  )
    ? [
        "A Why Short must answer its question with a sourced reason, but this one says the reason is unknown. Rewrite around a cause the sources state; if they state none, the question is wrong for this format.",
      ]
    : [];
}

export function whyFollowProblems(
  loopLine: string,
  _follow?: WhyFollow,
  _noSeriesFollow = false,
): string[] {
  const out: string[] = [];
  if (GENERIC_CTA.test(loopLine))
    out.push(
      "The loop line asks for a subscribe or a like; end on the story's own payoff.",
    );
  out.push(...videoPlugProblems(loopLine));
  return out;
}

/** What the script writer is told on top of the news rules when the Short answers a question. */
export function whyBrief(
  question: string,
  angle: string,
  follow?: WhyFollow,
  /** Kept for callers: since 13 Nov 2026 the last line points to nothing either way (followRule). */
  _noSeriesFollow = false,
  /** WHY_ANSWER_CHECK: the sentences in the sources that give the reason; `angle` is then a summary of them. */
  evidence: readonly string[] = [],
  /**
   * A Why pick of the Why lane's own (isWhyPick). A callback, a GTA File part or a launch-run topic keeps the brief it
   * had before 10 Dec: its angle is the plan's, never checked against the sources, so it gets no quoted lines and no
   * reason rule written for a checked answer.
   */
  pick = true,
): string {
  const answer = pick ? answerBlock(angle, evidence) : `Likely answer to test against the sources: ${angle}`;
  return `This Short is not breaking news: it answers one question about a game, using the sources (background notes on the game and the originals they cite) as the evidence. Credit the original outlet or studio, never Wikipedia.
Question: ${question}
${answer}${pick ? `\n${WHY_REASON_RULE}` : ""}
Structure for this Short (it replaces the news hook and beat rules where they differ):
- hook: the question as tension, in under 3 seconds, ideally with a contrast fact: "Rockstar has re-released GTA 5 three times. GTA 4? Not once." The hook may be or contain the question itself. When the answer text above says "Open close to" a line, the hook is that line, almost word for word: it was chosen on purpose and it outranks the rule about naming the game in the first five words. Clarity still comes first: if that line would leave a first-time viewer guessing what it means (a metaphor, a "your" on something that isn't theirs, a "this" with nothing to point at), keep its point and its game and say it plainly.
- beats: two to four pieces of evidence from the sources, each with a hard specific (a year, a number, a named person or a quote), told as a story with a turn: what fans loved, what changed, where it stands now.
- pulse_take: the verdict in the Pulse voice, with the fair counterpoint in your own words (never a stock "in fairness" opener).
- loop_line: hand back to the question so the end runs into the start ("So why does it still get ignored?" style), never a call to comment. Read the loop line and then the hook aloud: on a replay the hook must sound like the natural next sentence.
${followRule(follow)}
- story_type is "explainer". If the sources do not support an answer, say what is known and what is not, never guess.
The YouTube title is the question or a claim with a named company or game and a verb, under 60 characters.`;
}

/**
 * A Why Short's brief for the writers' room (SCRIPT_ROOM, src/editorial/room.ts): the question, the answer its sources give
 * with the lines that give it (or the editor's guess to test when WHY_ANSWER_CHECK did not run) and the reason rule, with
 * none of the normal writer's hook and beat structure, which the room's own drafts replace. Its pack, drafts, edits and
 * voice pass all read it, so a Why the room writes follows the same evidence as one the normal writer writes.
 */
export function whyRoomBrief(question: string, angle: string, evidence: readonly string[] = []): string {
  return `${BRIEF_OPEN}
WHY SHORT: this Short is not breaking news. It answers one question about a game from its sources (background notes on the game and the originals they cite). Credit the original outlet or studio, never Wikipedia.
Question: ${question}
${answerBlock(angle, evidence)}
${WHY_REASON_RULE}
Every angle and every draft answers this question.${evidence.length ? " The quoted lines are copied from the sources, so they count as facts; nothing else here does." : ""}
If the sources do not support an answer, say what is known and what is not, never guess.
</brief>`;
}

/** The marker on the room's Why brief at every step that reads it: a brief, never a source (WHY_ROOM). */
export const BRIEF_OPEN =
  '<brief note="Not a source: what this Short must answer. Only its quoted lines are the sources\' words; put nothing else from it in a field or a line unless a source text says it.">';

/**
 * The answer as a Why brief gives it (pure): the verified lines as the only reason, the one-line answer labelled a
 * summary of them (it is model-written), or the editor's guess labelled as one when nothing was checked.
 */
function answerBlock(angle: string, evidence: readonly string[]): string {
  return evidence.length
    ? `Why, in the sources' own words (the only reason you may give, with whoever they say gave it):
${evidence.map((e) => `- "${e}"`).join("\n")}
A summary of those lines, not a source (never go beyond the quoted lines): ${angle}
Build the answer on the quoted lines.`
    : `Likely answer, the editor's guess and not a source; test it against the sources: ${angle}`;
}

/**
 * A Why pick of the Why lane's own, which WHY_ANSWER_CHECK reads (pure): not a callback, a GTA File part or a launch-run
 * topic, which carry a `why` for the writer's structure with an angle from their plan.
 */
export function isWhyPick(c: { why?: unknown; run?: boolean; callback?: unknown; gtaFile?: unknown }): boolean {
  return !!c.why && !c.run && !c.callback && !c.gtaFile;
}

/**
 * The fact check's commonest refusal of a Why (10 Dec 2026): a reason the writer joined on itself. Red Dead Redemption's
 * 14 years to PC were blamed on 2010 layoffs a headline mentioned, and Village was made "less scary so more of you
 * would see it through to the end" where the producer only spoke of "a wider audience".
 */
export const WHY_REASON_RULE = `Every reason, motive or cause you give must be one a source states in its own words. Never join two facts with "because", "so", "which is why" or "that's why" unless a source makes that link, never say why a company or a person did something unless a source says why, and never lean on a source that is only a headline.`;

/**
 * WHY_ANSWER_CHECK (10 Dec 2026): the editor picks a question from memory, sure the article answers it. In the week to
 * 10 Dec, 3 of 21 Why picks were dropped as thin because their sources never said why (the Vice City remaster's broken
 * launch, its cut radio songs, the 2002 Resident Evil remake), and the writer filled the gap itself in two that failed
 * their fact check. Before the slot is spent, one low-tier read finds the sentences that give the reason; each must be
 * in the sources word for word, and the writer gets them as its answer in place of the editor's guess.
 */
export const WhyAnswerSchema = z.object({
  answered: z
    .boolean()
    .describe("True only when the text itself states the reason; what happened, when or how much is not a reason"),
  answer: z
    .string()
    .describe("One plain sentence: the reason as the quoted sentences give it, nothing added; empty when not answered"),
  evidence: z
    .array(z.string())
    .describe("One to three sentences copied word for word from the text that state the reason; empty when not answered"),
});
export type WhyAnswer = z.infer<typeof WhyAnswerSchema>;

export function whyAnswerPrompt(): string {
  return `You check whether a "Why" Short's sources answer its question before anyone writes it.
Read only the text you are given, never what you remember. The question is answered when the text states the reason in its own words: a cause, a decision with who made it and why, or a stated motive ("Mikami decided to produce a remake because he felt the original had not aged well"). A sentence that only says what happened, when, where or how much (a release date, a port, a sales figure, a layoff) is not a reason, and neither is a reason you would have to infer by putting two facts together, nor one the text only reports as speculation, a rumour or something denied.
When it is answered, give the reason in one plain sentence that uses the text's own words and adds nothing to it, and copy one to three whole sentences that state it exactly as they appear, letter for letter, from their first word to their full stop. When it is not, set answered false and leave the rest empty.`;
}

/** One low-tier read: do the sources say why? (WHY_ANSWER_CHECK). */
export async function readWhyAnswer(llm: Llm, question: string, notes: string): Promise<WhyAnswer> {
  return llm.structured({
    site: "why.answer",
    tier: "low",
    effort: "low",
    system: whyAnswerPrompt(),
    content: `Question: ${question}\n\nText:\n${notes}`,
    schema: WhyAnswerSchema,
  });
}

const flat = (t: string) =>
  stripRefMarks(t)
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\s+/g, " ")
    .trim();

/** Words a full stop follows without ending the sentence: "Dr. Mikami", "U.S. sales", "Mar. 2004", "Capcom Co. Ltd.". */
const ABBREVIATION =
  /(?:^|\s)(?:dr|mr|mrs|ms|st|jr|sr|vs|no|vol|inc|ltd|co|corp|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec|e\.g|i\.e|etc|approx)\.["')]?$/i;
/** Initials: "U.S." and "J. R." hold a sentence together; a lone letter ("Grand Theft Auto V.", "Plan B.") ends one. */
const INITIALS = /(?:^|\s)(?:[a-z]\.){2,}["')]?$|(?:^|\s)[a-z]\.\s+[a-z]\.["')]?$/i;

/** A text's sentences, each as written and as compared (case, spacing, curly quotes, reference marks and end stops aside). */
function sentencesOf(t: string): Array<{ raw: string; key: string }> {
  const out: Array<{ raw: string; key: string }> = [];
  for (const line of stripRefMarks(t).split(/\n+/)) {
    let cur = "";
    const pieces = line.split(/(?<=[.!?]["')]?)\s+/);
    for (let i = 0; i < pieces.length; i++) {
      cur = cur ? `${cur} ${pieces[i]}` : pieces[i]!;
      const next = pieces[i + 1];
      // A full stop after an abbreviation, or after a single letter when the sentence plainly runs on, ends nothing.
      if (next !== undefined && (ABBREVIATION.test(cur) || INITIALS.test(cur) || (/(?:^|\s)[a-z]\.$/i.test(cur) && /^[a-z]/.test(next))))
        continue;
      const raw = cur.trim();
      const key = flat(raw).replace(/^["'(]+|["'.!?)]+$/g, "").trim();
      if (key) out.push({ raw, key });
      cur = "";
    }
    const raw = cur.trim();
    const key = flat(raw).replace(/^["'(]+|["'.!?)]+$/g, "").trim();
    if (key) out.push({ raw, key });
  }
  return out;
}

/** A line that reports a guess, a hedge or a denial: the reason it names is not one the sources stand behind. */
//   Always a hedge: speculation, rumour, theory, denial, "reportedly", "may have", "possibly".
//   A hedge when nobody is named: "it is believed", "some fans claimed", "a former developer suggested", "according to
//   a forum post". "Mikami believed" and "according to director Shinji Mikami" are a named person's stated reason.
const HEDGED = new RegExp(
  [
    String.raw`\b(?:speculat\w*|rumou?r\w*|theori[sz]\w*|denied|denies|deny|alleged\w*|unconfirmed|reportedly|purportedly|may have|might have|possibly|perhaps)\b`,
    String.raw`\b(?:it|this|that)\s+(?:is|was|has been|had been)\s+(?:widely\s+|generally\s+|commonly\s+)?(?:believed|suggested|claimed|thought|said)\b`,
    String.raw`\b(?:is|was|were|are)\s+(?:widely|generally|commonly)\s+(?:believed|suggested|claimed|thought)\b`,
    String.raw`\b(?:fans|players|insiders|critics|observers|commentators|people|others|users)\s+(?:have\s+|had\s+)?(?:believed?|suggested|claimed|thought|argued)\b`,
    String.raw`\baccording to\s+(?:a|an|some|many|one|several|unnamed|anonymous|rumou?rs?|reports?|fans|players|speculation|forum|sources?)\b`,
  ].join("|"),
  "i",
);
// "some fans believed", "a former developer suggested": the words between are lower case, so a capitalised name stops
// the match ("In an interview Mikami argued" is Mikami's own reason). Case-sensitive on purpose.
const HEDGE_UNNAMED =
  /\b(?:[Ss]ome|[Mm]any|[Ss]everal|[Oo]ther|[Mm]ost|[Ff]ew|[Aa]n?|[Oo]ne)\s+(?:[a-z][\w'’-]*\s+){0,2}(?:believed?|suggested|claimed|thought|felt|argued)\b/;
const NOT_A_REASON = { test: (t: string) => HEDGED.test(t) || HEDGE_UNNAMED.test(t) };
/** A line before it that sets up guesses ("Fans offered several explanations."), and an opener that leans on it ("One was"). */
const GUESSES_AHEAD =
  /\b(?:explanations|theories|guesses|possibilities|reasons (?:offered|given|suggested)|several reasons|various reasons|speculat\w*|rumou?r\w*|theori[sz]\w*)\b/i;
const LEANS_BACK = /^(?:one|another|the (?:first|second|other|main|likeliest|most)\b|this|that|these|those|it|such|some|others?)\b/i;

const wordsOf = (key: string) => key.split(/[^a-z0-9']+/).filter(Boolean);

/** How much two compared sentences share (pure): the words they have in common over the longer one's. */
function overlap(a: string, b: string): number {
  const wa = wordsOf(a);
  const wb = new Set(wordsOf(b));
  const common = wa.filter((w) => wb.has(w)).length;
  return common / Math.max(wa.length, wb.size, 1);
}

/**
 * The quotes that are whole sentences of the notes (pure), each returned as the notes have it. Case, spacing, curly
 * quotes and the end stop set aside, a quote matches a sentence word for word, or else the one sentence it shares at
 * least 90% of its words with (a read that slipped a letter does not cost the slot). A fragment is refused, so "the songs
 * were cut because of licensing costs" never stands for "Some fans speculated that the songs were cut because of
 * licensing costs"; so is a line that reports a guess, a hedge or a denial, one that leans on a line setting up guesses
 * before it ("Fans offered several explanations. One was that ..."), and one under six words.
 */
export function verifiedEvidence(quotes: readonly string[], notes: string): string[] {
  const all = sentencesOf(notes);
  const out: string[] = [];
  for (const q of quotes) {
    const parts = sentencesOf(q.trim());
    if (!parts.length) continue;
    const found: number[] = [];
    for (const p of parts) {
      let at = all.findIndex((x) => x.key === p.key);
      if (at < 0) {
        const best = all
          .map((x, i) => ({ i, score: overlap(p.key, x.key) }))
          .sort((a, b) => b.score - a.score)[0];
        if (best && best.score >= 0.9) at = best.i;
      }
      if (at < 0) break;
      found.push(at);
    }
    if (found.length !== parts.length) continue;
    const lines = found.map((i) => all[i]!);
    const text = lines.map((l) => l.raw).join(" ");
    if (wordsOf(lines.map((l) => l.key).join(" ")).length < 6) continue;
    if (NOT_A_REASON.test(text)) continue;
    const before = all[found[0]! - 1];
    if (before && GUESSES_AHEAD.test(before.raw) && LEANS_BACK.test(lines[0]!.key))
      continue;
    if (!out.includes(text)) out.push(text);
  }
  return out;
}

const ANSWER_STOP = new Set(
  "that this with from they their them have been were what when which would could should about because into than then there these those after before while also just only very more most some such over under made make makes does didn't doesn't".split(
    " ",
  ),
);
const contentWords = (t: string) =>
  [...new Set(flat(t).split(/[^a-z0-9']+/).filter((w) => w.length >= 4 && !ANSWER_STOP.has(w)))];

/** Words that open a sentence or stand for someone already named: never a speaker the answer must repeat. */
const NOT_A_SPEAKER = new Set(
  "the but and then when while after later before however instead also yet still meanwhile eventually finally initially originally she they them their his her its this that these those many some both most several few all each other others fans players critics developers people".split(
    " ",
  ),
);

/** Who the lines say gave the reason ("Mikami decided", "Sam Houser said"): the answer must keep them. */
function speakers(lines: readonly string[]): string[][] {
  const out: string[][] = [];
  const re =
    /\b([A-Z][\w'’.-]*(?:\s+[A-Z][\w'’.-]*){0,3})\s+(?:has\s+|had\s+)?(?:said|says|told|explained|stated|wrote|admitted|revealed|announced|confirmed|decided|felt|wanted|chose)\b/g;
  for (const l of lines)
    for (const m of l.matchAll(re)) {
      const names = m[1]!
        .split(/\s+/)
        .map((w) => flat(w).replace(/['’]s$|[^a-z0-9]/g, ""))
        .filter((w) => w.length >= 3 && !NOT_A_SPEAKER.has(w));
      if (names.length) out.push(names);
    }
  return out;
}

/** The read judged (pure): the answer and its verified lines, or why the pick gives way. */
export function whyAnswerVerdict(
  read: WhyAnswer,
  notes: string,
  question = "",
): { ok: true; answer: string; evidence: string[] } | { ok: false; why: string } {
  if (!read.answered) return { ok: false, why: "its sources never say why" };
  const evidence = verifiedEvidence(read.evidence, notes);
  if (!evidence.length || !read.answer.trim())
    return { ok: false, why: "the reason given for it is not in its sources word for word" };
  // The one-line answer is model-written: its words must come from its lines or the question.
  const said = new Set(contentWords(`${evidence.join(" ")} ${question}`));
  const words = contentWords(read.answer);
  if (words.length && words.filter((w) => said.has(w)).length / words.length < 0.8)
    return { ok: false, why: "the answer given for it says more than the lines it quotes" };
  // A figure or a name it gives is in its lines or the question, every one.
  const source = flat(`${evidence.join(" ")} ${question}`);
  const exact = [
    ...(read.answer.match(/\d[\d,.]*/g) ?? []).map((n) => n.replace(/[,.]$/, "")),
    ...(read.answer.slice(1).match(/\b[A-Z][a-z'’]+\b/g) ?? []).map((w) => flat(w).replace(/['’]s$/, "")),
  ];
  if (exact.some((w) => !source.includes(w.toLowerCase())))
    return { ok: false, why: "the answer given for it names a figure or a name its lines do not" };
  // A "not" or "never" added or dropped turns the lines' reason round: the answer has as many as its lines (a question
  // that asks why something did not happen may add its own).
  const negations = (t: string) => (flat(t).match(/\b(?:not|never|no|none|nobody|neither|nor|without)\b|n't\b/g) ?? []).length;
  const notsSaid = negations(evidence.join(" "));
  const notsAsked = negations(question);
  const notsGiven = negations(read.answer);
  if (notsGiven < notsSaid || notsGiven > notsSaid + notsAsked)
    return { ok: false, why: "the answer given for it does not keep its lines' not" };
  // A reason someone gave stays theirs: "Mikami felt it had aged" never becomes "it had aged".
  const answerWords = new Set(flat(read.answer).split(/[^a-z0-9']+/).map((w) => w.replace(/'s$/, "")));
  if (speakers(evidence).some((names) => !names.some((n) => answerWords.has(n))))
    return { ok: false, why: "the answer given for it drops who gave the reason" };
  return { ok: true, answer: read.answer.trim(), evidence };
}

/**
 * The research text without the originals' excerpts readPrimaries added under "[Outlet] headline" (pure): the originals
 * are sources of their own in a Why Short, so the notes do not carry them twice.
 */
export function notesWithoutOriginals(text: string, originals: ReadonlyArray<{ outlet: string }>): string {
  const cuts = originals.map((o) => text.indexOf(`\n\n[${o.outlet}] `)).filter((i) => i > 0);
  return cuts.length ? text.slice(0, Math.min(...cuts)).trim() : text;
}

/** How an excerpt kept from pick time is labelled, so the fact check never reads it as the whole article. */
export const EXCERPT_NOTE =
  "(An excerpt read when the question was picked; the full article would not open now, so this is not the whole article.)";

/**
 * A Why Short's source as its writer and fact check read it: the background notes from the research made when the
 * question was picked (`notes`: the article's sections on the question first and whole), an original fetched again when
 * it still carries what was read from it, else that excerpt, labelled as one. Never a bare headline: on 10 Dec a fifth
 * source reached both as one and the writer built a reason on it (Red Dead Redemption).
 */
export async function readWhySource(
  item: { url: string; title: string; summary: string },
  fetch: (url: string) => Promise<ArticleText | undefined>,
  notes?: string,
): Promise<ArticleText | undefined> {
  if (/^https?:\/\/en\.wikipedia\.org\/wiki\//.test(item.url) && notes && notes.length >= 200)
    return { url: item.url, title: item.title, text: notes };
  const read = await fetch(item.url).catch(() => undefined);
  const excerpt = item.summary.trim();
  if (excerpt.length < 60) return read;
  // A cookie wall or a redirect home is not the article the excerpt came from: the excerpt stands.
  const opening = flat(excerpt).split(" ").slice(0, 8).join(" ");
  if (read && flat(read.text).includes(opening)) return read;
  return { url: item.url, title: item.title, text: `${EXCERPT_NOTE}\n${excerpt}` };
}

/** The pinned comment's last line on a Why Short: where the whole story is (comment links are plain text on Shorts). */
export function whyPinnedLine(follow: WhyFollow | undefined): string {
  if (follow?.videoId && follow.title)
    return ` The whole story, in our ${follow.kind}: ${follow.title} https://youtu.be/${follow.videoId}`;
  return " A new Why question every day: tell us which one we should answer next.";
}

/** The hooks of the Why Shorts written in the last `days`, newest first (the episode being written left out). */
export async function recentWhyHooks(
  db: import("../db.ts").Db,
  exceptId: string,
  now: Date,
  days: number,
): Promise<string[]> {
  const rows = await db.query<{ hook: string | null }>(
    `SELECT script_json->>'hook' AS hook FROM episodes
      WHERE story_hash LIKE 'why:%' AND id <> $1 AND script_json IS NOT NULL AND status NOT IN ('failed','rejected')
        AND created_at > $2::timestamptz - ($3 || ' days')::interval
      ORDER BY created_at DESC`,
    [exceptId, now, String(days)],
  );
  return rows.map((r) => r.hook ?? "").filter(Boolean);
}

// ------------------------------------------------------------------------------------------- The Why as a serial
// Format redesign plan (11 Nov 2026, section 4.1, build item 3): the Why converted at 1.26 subscribers per 1,000 views
// against 0.20 for news, and Shorts of 60 s and over did best. So with WHY_SERIAL_ENABLED a Why Short is numbered
// ("THE WHY #24" on the cover, src/render HookPoster, item 5), runs WHY_TARGET_SECONDS (45-60, src/shortlengths.ts
// withWhyTarget), opens on a claim Pulse will defend and is titled "Why [game] [claim]". WHY_HOME_SHARE of the slots
// pick only from the home shelf (WHY_HOME_FRANCHISES: GTA first, Resident Evil second; a third is chosen on 12 Dec).
// Off, the Why lane is exactly as before.

/** The home shelf's well-loved games per franchise, for the home slots. The first two are the plan's shelf. */
export const HOME_SHELF: Record<string, string[]> = {
  "Grand Theft Auto": [
    "Grand Theft Auto: San Andreas",
    "Grand Theft Auto: Vice City",
    "Grand Theft Auto IV",
    "Grand Theft Auto V",
    "Grand Theft Auto III",
    "Grand Theft Auto: Chinatown Wars",
    "Grand Theft Auto: Liberty City Stories",
    "Grand Theft Auto Online",
  ],
  "Resident Evil": [
    "Resident Evil 4",
    "Resident Evil 2",
    "Resident Evil",
    "Resident Evil 7: Biohazard",
    "Resident Evil Village",
    "Resident Evil 3: Nemesis",
    "Resident Evil 5",
    "Resident Evil 6",
  ],
  // Candidates for the third shelf game (12 Dec): listed so the choice is one setting.
  "Silent Hill": ["Silent Hill 2", "Silent Hill", "Silent Hill 3", "Silent Hill f"],
  Cyberpunk: ["Cyberpunk 2077", "Cyberpunk 2077: Phantom Liberty"],
  Fallout: ["Fallout: New Vegas", "Fallout 3", "Fallout 4", "Fallout 76"],
};

/** WHY_HOME_FRANCHISES: "Grand Theft Auto|Resident Evil"; names not on the shelf are dropped. */
export function parseHomeFranchises(raw: string): string[] {
  return raw
    .split("|")
    .map((f) => f.trim())
    .filter((f) => HOME_SHELF[f]);
}

/** A stable 0-1 number for a key (FNV-1a), so a slot is a home slot or not however often it is asked. */
function unit(key: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++)
    h = Math.imul(h ^ key.charCodeAt(i), 0x01000193);
  return (h >>> 0) / 0x100000000;
}

/** Whether a Why slot picks from the home shelf: WHY_HOME_SHARE of slots, decided by the day and the slot. */
export function isHomeSlot(share: number, dayKey: string, slot: string): boolean {
  if (share <= 0) return false;
  if (share >= 1) return true;
  return unit(`why-home|${dayKey}|${slot}`) < share;
}

/** The home slot's candidates: the shelf's games, the franchises taking turns by the day, rotated by the day. */
export function homeCandidates(
  franchises: string[],
  dayKey: string,
): EvergreenCandidate[] {
  const day = Number(dayKey.replace(/-/g, ""));
  const lists = franchises.map((f) => HOME_SHELF[f] ?? []).filter((l) => l.length);
  if (!lists.length) return [];
  const start = day % lists.length;
  const order = [...lists.slice(start), ...lists.slice(0, start)];
  const out: EvergreenCandidate[] = [];
  const longest = Math.max(...order.map((l) => l.length));
  for (let i = 0; i < longest; i++)
    for (const l of order) {
      const g = l[(i + day) % l.length];
      if (g && !out.some((o) => o.name === g))
        out.push({ name: g, source: "home shelf", note: "a game Pulse covers every week" });
    }
  return out;
}

/** The writer's brief for a numbered Why, after the Why brief: where they differ, this one wins. */
export function whySerialBrief(o: {
  number: number;
  seconds?: { min: number; max: number };
}): string {
  const s = o.seconds ?? { min: 45, max: 60 };
  return `This is The Why #${o.number}, Pulse's numbered daily series: one question you have wondered about a game you love, answered properly. It runs ${s.min} to ${s.max} seconds, and where this brief and the one above differ, this one wins.
- hook: the claim Pulse will defend, with the game named, not a question ("GTA San Andreas still feels bigger than GTA V."). The number is on the cover, so never say it.
- first beat: why you should care, in one line. Then two pieces of evidence, each with a hard specific from the sources.
- then the counterpoint: the best case against the claim, in your own words.
- pulse_take: the verdict, with one owned "I" line and no more.
- loop_line: hands back to the claim so the end runs into the start.
- The YouTube title is "Why [game] [claim]": it starts with "Why", names the game and makes the claim as a statement, never a question, under 70 characters ("Why Resident Evil 4 Changed Every Shooter After It").`;
}

/** House rules for a numbered Why: the title pattern and a claim, not a question, in the hook. */
export function whySerialProblems(
  script: { hook: string; youtube: { title: string } },
): string[] {
  const out: string[] = [];
  const t = script.youtube.title.trim();
  if (!/^why\b/i.test(t) || /\?\s*$/.test(t))
    out.push(
      `The Why's title is "Why [game] [claim]", a statement that starts with "Why", never a question; "${t}" is not.`,
    );
  if (/\?\s*$/.test(script.hook.trim()))
    out.push(
      "The Why's hook is the claim Pulse will defend, a statement with the game named, not a question.",
    );
  return out;
}

/**
 * The next Why number: one past the highest numbered Why still standing, or past every Why made so far when none is
 * numbered yet (the series continues the back catalogue). A number whose Short was dropped is used again.
 */
export async function nextWhyNumber(db: import("../db.ts").Db): Promise<number> {
  const [row] = await db.query<{ top: number | string | null; made: number | string }>(
    `SELECT max((story_json->'why'->'serial'->>'number')::int) AS top, count(*) AS made FROM episodes
      WHERE story_hash LIKE 'why:%' AND status NOT IN ('failed','rejected')`,
  );
  const top = row?.top == null ? undefined : Number(row.top);
  return (top ?? Number(row?.made ?? 0)) + 1;
}

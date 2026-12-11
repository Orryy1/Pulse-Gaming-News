// Story selection, scripting and fact-checking. The model does the judgement;
// this file enforces the rules that must never depend on model compliance.

import { replyBrief } from "../commentreply.ts";
import { lateAngleNote } from "../bigstories.ts";
import { airsAtNote, releaseDateNote } from "../launchprep.ts";
import { pulseCheckRule, PULSE_CHECK_ASK } from "./newssegment.ts";
import { isWhyPick, whyBrief, whyRoomBrief, whySerialBrief } from "./why.ts";
import { gtaFileBrief } from "../gtafile.ts";
import { callbackBrief } from "../callbacks.ts";
import {
  voiceFor,
  voiceProblems,
  writingProblems,
  repeatedTitles,
  sharedRuns,
  sentencesIn,
  copiedExamples,
} from "./voice.ts";
import {
  varyOpinion,
  takeShapeFor,
  hasConcession,
  isFactCommaQuestion,
} from "./phrasing.ts";
import { numberWords } from "../voice/speakable.ts";
import { stripVoiceTags } from "../voice/tags.ts";
import { SOURCE_TRUTH_RULE, absenceClaims } from "./shortrules.ts";
import type { Llm } from "./llm.ts";
import { PULSE_FACT_RULES } from "./voice.ts";
import { layoutRule } from "./room.ts";
import { reviseByEdits } from "./revise.ts";
import { skeletonRule, type Skeleton } from "./skeletons.ts";
import { DROP_ANGLE_RULE } from "./dropangle.ts";
import { PayoffSchema, payoffRule } from "./payoff.ts";
import { DeskPlanSchema, deskPlanRule } from "./desk.ts";
import type { ZodTypeAny } from "zod";
import { quoteBrief, quoteProblems, type CutsceneQuote } from "./quotes.ts";
import {
  parsePairs,
  parseMilestones,
} from "../render/components/cards/helpers.ts";
import type { StoryCluster } from "../discovery/cluster.ts";
import type { ArticleText } from "../discovery/article.ts";
import {
  SelectionSchema,
  ScriptSchema,
  FactCheckSchema,
  narrationOf,
  loopLineUnfinished,
  wordCount,
  type Script,
  type Selection,
  type FactCheck,
} from "./schema.ts";
import { searchBrief } from "../searchq/brief.ts";

export const WORDS_MIN = 70;
// Our own Shorts of 38-44 s held 57% of viewers against 39% for those over a minute (26 Oct 2026).
export const WORDS_MAX = 100;

const HOUSE_STYLE = `You write for Pulse Gaming News, a YouTube Shorts channel about video game news.

${voiceFor("news")}`;

export function selectionPrompt(): string {
  return `${HOUSE_STYLE}

You are the editor choosing today's story. Pick the single candidate that will make the best Short for cold viewers:
- Big franchises, release dates, delays, price changes, reveals, sales milestones and major studio news beat niche patch notes.
- Prefer stories with a concrete fact a viewer can repeat to a friend.
- Demand matters most: a Short reaches viewers who are already interested in its game. When a candidate is about a game in YouTube's trending list below (match by game or franchise, not exact words), prefer it over an equally strong story nobody is watching, and say so in your reason. Never pick a weak story just because its game is trending.
- What breaks out in gaming news Shorts (a study of 1,345 Shorts across 87 channels, each channel's hits against its own ordinary Shorts): leaks and credible reports were four times as common among hits, and so were stories with a conflict in them (players against a company, a platform against a publisher, a lawsuit or a ban); PlayStation, GTA, Red Dead and FromSoftware over-indexed. Plain price changes, history pieces, "secret" teases, delays read as a date change, EA and Ubisoft business news and multi-story roundups under-indexed. Prefer a clearly labelled credible leak or a story with a fight in it over an equally strong routine announcement, and treat a price story as a conflict (who pays, who gains), never as a figure. Viewers' comments (12,679 read on the niche's biggest videos) show what they are arguing about now: Sony's pricing and disc-less plans, $70-$100 games and waiting for sales, physical against digital ownership, review scores they no longer trust, scalpers and trade-in values, and older gaming being better; CD Projekt's free updates are cheered and Game Freak is mocked. A story that lands in one of those arguments travels; a story about a trivial detail does not, however big its headline.
- Avoid deals posts, reviews, guides, listicles, podcasts and tragedies.
- The Short can only show official trailers, official store art and official press images. Never pick a story whose point is something to look at that we cannot show: real-world photos (marketing stunts, billboards, cars, merchandise, events), leaked or fan images, cosplay, mods, or the shots of a brand-new trailer. A viewer would hear about it over pictures of something else. Mark such a story real_world_images.
- Avoid anything that repeats a story the channel already covered (listed below). The same announcement, figure, leak or trailer counts as covered even under a new headline or from another outlet; only a genuine new development (a new date, price, confirmation or reversal) makes a new story.
Return candidate_index -1 if nothing is worth a Short today.`;
}

/** The card kinds a news Short's beats choose from (scriptPrompt, and the writers' room's layout). */
export const SHORT_CARD_RULES = `   - "timeline" for a delay or date change: primary is a 2-5 word phrase, date_from is the old date and date_to the new date, both ISO (YYYY-MM or YYYY-MM-DD).
   - "countdown" for a confirmed release date: primary is the date as spoken, date_to is the ISO date.
   - "price" for a price: primary is the US dollar price exactly as written (e.g. $69.99) when the sources or Steam facts give one, else the price as given; was is the old price in the same currency if the story gives one; region is the platform or "US"; items lists the same price in the other currencies (£ and €) only when the sources or Steam facts state them. Speak the US price in the narration.
   - "score" for a review score or rating out of 100: primary is the score as written, value_a the number 0-100, secondary says whose score it is, items up to 3 outlets that themselves gave exactly that score. An aggregate (Metacritic, OpenCritic) has empty items: critics who gave a 5/5 or a 9/10 did not give it a 96, and listing them under it is a misattribution the fact check rejects.
   - "compare" for one number against others (sales, players, prices across platforms): items are 2-5 rows as "label:value" with the subject row marked "*label:value".
   - "platforms" when the platforms are the news (a port, a new console, a "not on Switch" story): primary is a 2-5 word phrase, items are 1-6 platform names as written (PS5, Xbox Series X|S, PC, Switch 2), secondary may carry a short note such as "Day one on Game Pass". The card carries the full list; the narration says platforms the way people do ("PS5, Xbox and PC"), never "Xbox Series X|S" in a list.
   - "versus" for one thing against another (new against old hardware, two games, two prices): primary is a 2-5 word phrase, items are exactly two rows as "label:value", the subject marked with a leading *.
   - "specs" for a sheet of facts (hardware specs, what an edition includes): primary is a 2-5 word phrase, items are 2-6 rows as "label:value" with short values.
   - "milestones" for a history of three to five dates (announced, delayed, trailer, launch): primary is a 2-5 word phrase, items are rows as "YYYY-MM:label" or "YYYY-MM-DD:label", oldest first, labels of 1-3 words.
   - "report" when the news is a named outlet's report (Bloomberg, The Verge, Insider Gaming): primary is what it reported as a 4-10 word headline, stating only what the sources say; secondary is the outlet exactly as the sources name it. It shows as a recreated news page credited to that outlet, never the outlet's real page.
   - "stat" for any other number, "date" for other dates, "quote" for a short official quote (under 12 words, from the sources), "list" for 2-3 short items separated by " | ", "title" for a key phrase.
   Never pad a card with numbers the sources do not give.`;
/** The footage line every beat carries (scriptPrompt, and the room's layout). */
export const SHORT_FOOTAGE_RULE = `   Every beat also carries "footage": what the trailer picture should show while that line is spoken, with 1-4 keywords naming the thing, place, character or action in the line. The picture editor matches real trailer moments to these, so be concrete ("Hyrule Field", "the new ship interior", "a car chase"), and use "calm" for lines whose card needs a quiet background (numbers, dates, prices). "hook_footage" does the same for the opening line and should want the most striking gameplay moment.`;
/** The person and people fields (scriptPrompt, and the room's layout). */
export const SHORT_PEOPLE_RULE = `person: when the story is about one real person (a cameo, a hire, a departure, a statement), their name as commonly written, so the Short can show a licensed photo of them; otherwise empty.
people: every real person the narration names by name (artists, developers, actors), spelled as in the narration, so each can get a small licensed photo on their name; never a band, company, outlet or game character. tracklist: only for a soundtrack, album or tracklist story, the songs the sources name (artist and title as the sources give them); omit it otherwise.`;
/** The stamp (scriptPrompt, and the room's layout). */
export const SHORT_STAMP_RULE = `3a. stamp: the one word that carries the news gets a rubber stamp on screen as it is spoken: a date that was confirmed ("NOV 19" / "CONFIRMED"), a delay ("DELAYED" / "TO 2027"), a price ("$49.99"), "FREE", "LEAKED" (with "REPORTED" under it for a rumor). "word" is that word exactly as written in your narration; the stamp's figures must be the narration's own. Omit it when nothing deserves it.`;
/** Claims, hashtags, title and description (scriptPrompt, and the room's layout). */
export const SHORT_PACKAGE_RULES = `List every factual claim in "claims" with the URL of the provided source that supports it.
"hashtags": 3-5 tags fans of this story actually search, most specific first (#GTA6, #GTA, #RockstarGames); never generic ones like #gaming or #fyp.
The YouTube title reads like a sharp headline a friend would text you, not a press release: the game or company named early, a strong verb, the point (the consequence, the surprise or the stakes) and, when the story has one, the number that carries it (a price, a date, a count: titles with a number were more common among hits, and on our own channel they drew 2.7 times the views a day). A fifth of our views come from YouTube search, so name the game the way people type it into the search bar ("GTA 6", "Switch 2", "MW4", "Elden Ring Nightreign"), never only a subtitle or an internal code name. Under 60 characters, sentence-style with no "Game: fact" colon template, no exclamation marks, no all-caps words, no clickbait the video does not deliver: never "BIG problem" or "ruined" over a small detail, never "no one is talking about" (viewers answer that everyone noticed), and never "every", "ultimate" or "complete" unless the Short truly covers all of it (those titles drew lists of what was missing). Good: "Nintendo Just Made Switch 2 Games Cost $80", "GTA 6 Slips Again, and This Time It's Fall". Bad: "GTA 6: Release Date Delayed". A rumor's title says it is a rumor or report. The description opens with one conversational sentence on why it matters, then credits the sources by name.`;

/** A Short's length lane (SHORT_LENGTHS, src/shortlengths.ts): its seconds, its word budget and how many beats it may have. */
export interface ScriptLength {
  seconds: { min: number; max: number };
  wordsMin: number;
  wordsMax: number;
  beatsMax: number;
}

/** The news writer's brief. With the desk voice off (DESK_SHARE=0, owner 5 Nov 2026) no desk question is asked for: a take
 * written to answer it reads as an answer to nothing once the question is gone. Without a length lane, the old 25-40 s. */
export function scriptPrompt(desk = true, length?: ScriptLength): string {
  const seconds = length
    ? `${length.seconds.min}-${length.seconds.max}`
    : "25-40";
  const words = length
    ? `${length.wordsMin}-${length.wordsMax}`
    : `${WORDS_MIN}-${WORDS_MAX}`;
  const beats =
    length && length.beatsMax > 4
      ? `two to ${numberWords(length.beatsMax)}`
      : "two to four";
  return `${HOUSE_STYLE}

Write a ${seconds} second vertical Short script (${words} spoken words in total across hook, beats, take and loop line). Quoted examples in this brief show a shape; a draft that reuses one word for word is sent back.

Clarity first: before anything else, decide the Short's one point, the sentence a casual viewer should be able to repeat to a friend after hearing it once (who did what, the number that carries it, what it means for them), and put it in "point". Every line then serves that point: the hook says it, each beat follows from the line before, the take gives one opinion on it with its reason, and nothing makes the viewer guess.

Structure:
0. point: that one plain sentence, for the editor; it is never spoken, so it can be blunt ("Rockstar hasn't said whether GTA 6 Standard can be upgraded to Ultimate later, so buy the edition you want now.").
1. hook: 5-10 words with the game or company named in the first five words, in the Pulse voice, never more than 12 (on our channel, hooks of 16 or more words drew a median 114 views a Short against 303 for shorter ones). It opens a gap the Short closes, never a bare "X announced Y" (in a study of 1,345 gaming Shorts, plain announcement openers were twice as common among each channel's weakest Shorts as among its hits, and openers that posed a specific, answerable question or a surprising claim were more than twice as common among hits). Three shapes work; vary them:
   - the news with its stake for the viewer: "GTA 6's launch trailer is out, and November 19 holds."
   - an answerable question the take will answer, carrying the news: "Is Switch 2's $80 Zelda really the new normal?"
   - the surprising fact first: "Silksong sold a million copies before lunch."
   Whatever the shape, a viewer who hears only the hook knows what the Short is about: the news is in it, said plainly, not hinted at. A curiosity gap is a question the Short answers, never a riddle. No "your" on something that isn't the viewer's ("Your GTA 6 Ultimate upgrade", "your unfinished trilogy"): say the thing itself ("GTA 6's Ultimate upgrade isn't confirmed").
   No superlatives or hype in the hook (biggest, greatest, craziest, insane, massive, ever): they were rarer in hits than in weak Shorts. Never open with "So", "Today", "Hey", "Welcome", "In this", "Guys", a greeting or the channel's name, and never a question the Short does not answer.
2. beats: ${beats} short fact beats, each with one on-screen visual card. The first beat must be the single most surprising concrete detail in the story (a number, a date, a price, a named feature), never background, history or "here is what we know": half our viewers leave between seconds five and twelve, so the best fact goes there. It adds a new detail: never the hook's own date or price said again (the card can show it), and no date or price said more than twice in the whole Short. Context and history come later or in the take. Each beat follows from the line before it and tells the story; beats carry no "I" lines, and the narrator's opinion waits for the take. Pick the card that fits the fact:
${SHORT_CARD_RULES}
   Numbers move: a before and after, a this against that, a countdown ($69.99 to $79.99; 10 hours to 3), never a list of specs read out (13 maps, 30 weapons, 6 modes). One turn line by about the second beat pivots to the detail that changes the story, in words that differ from Short to Short ("Except there's a catch.", "That's not the strange part.", "And that's where you come in."); never the banned stock phrases.
   Frame the story by what it does to the viewer (their money, their console, their pre-order, their weekend) or as players against a company, publisher against platform, studio against its own past: that framing carried the news Shorts that broke out, and a price is a conflict, never just a figure.
${SHORT_FOOTAGE_RULE}
${SHORT_PEOPLE_RULE}
3. pulse_take: the Pulse angle, and the payoff: when the hook asked a question, the take answers it, plainly, in its first sentence. This is the reason the Short exists and must add something the headline does not: context (previous delay, series history, price versus the last entry), a comparison, or a clearly framed opinion in natural words that differ from Short to Short (never the stock opener "Our read"). Use the take shape this Short is given below (a concession then a verdict, a comparison, a consequence for the viewer, what happens next, or a plain verdict); never pose a question in the beats or the take and then answer it (no \"Why trust them? Not yet.\"): say the doubt as a statement (\"After September's hike, trust is thin.\"); when the shape is not a concession, no line in the Short concedes a point ("sure", "fair enough", "granted", "in fairness", "to be fair", "yes, but"). The opening words and the closing shape must differ from the recent Shorts listed below when a list is given. Opinions must be framed as opinion. Say it as the narrator's own call: one opinion about the point, with its reason, then at most one first-person line that owns it ("That's steep for a remaster. I'd wait for a sale."): a friend's verdict, never a neutral summary. At most one light aside in the whole Short, and only one that follows straight from the line before and makes sense heard once; none is better than one nobody follows. One "I think" or "honestly" in the whole Short at most, never stacked. Do not invent data.
Talk to the viewer where it is natural: "you" when a fact really lands on them (their console, their money, their pre-order), and "you" rather than "fans" or "gamers" wherever it would do, but never to a count, and never a "your" bolted onto something that isn't theirs.
Community stakes: the framing says plainly what the fan gains, loses or can do about it (save, wait, claim, pre-order, skip), and when the loop line asks, it is a personal either/or the viewer answers about their own choice ("Keep your disc drive, or go all digital?"), never a question about the company.
${SHORT_STAMP_RULE}
${desk ? "3b. desk_question: before the take, the sceptic's objection, the line the top comment would otherwise make, put by a second presenter at the desk in 5-12 words, ending with \"?\". Shapes that work, always in this story's own specifics and fresh words: the feature an older game already had, who wanted this at all, whether it's worth the price on day one, what it means for people who already bought in. Never open two Shorts' questions the same way. The take then answers it head on. In a study of 12,679 top comments on gaming Shorts, the most-liked comment on news Shorts was very often exactly that objection; saying it first takes it off the table. Always provide one." : "3b. desk_question: leave it out. The take answers the hook, so it must make sense on its own."}
4. loop_line: one complete closing sentence (it ends with a full stop or a question mark) that a viewer understands on its own and that follows from the take: never a quip, metaphor or callback the viewer has to decode, and never a pointer to another video. It echoes the hook's subject, so a rewatch feels connected: the game, the people or the stake, never the hook's number again (a price, size or date said in the hook stays out of the loop). Vary the closing shape: a fact, a comma, then a question ("After that, which one...?") is one shape of many, and never the shape the recent Shorts listed below just used. When it asks the viewer something, make it specific enough to answer in five words: a named fork ("Should Pokemon keep turn-based battles, or go full action?"), three options for a buying story ("Day one, wait for a sale, or skip it?"), "name one" ("Which starter deserves a Mega next?") or the viewer's own numbers ("How many raids before your first shiny?"); put the money in it, dollars first, when the story is about money. Specific questions were answered by 73% of top comments in the comment study, "thoughts?" by 46% and rhetorical ones by 12%. Never a rhetorical question, a punchline dressed as a question, or "will you play it?". Never an unfinished sentence or a line ending on "because", "and", "so", "but", "which" or "that": the voice reads it as a stumble followed by silence.

Visual "primary" text must be short enough to read in a second. The headline is factual and readable on a phone.
${SOURCE_TRUTH_RULE}
${SHORT_PACKAGE_RULES}`;
}

export function factCheckPrompt(): string {
  return `You are a strict news fact-checker for a gaming news channel. Compare the script against the provided source texts only.

Mark a "blocker" when the script:
- states something the sources do not support (numbers, dates, platforms, prices, names, quotes),
- presents a rumour, leak or analyst estimate as confirmed fact,
- misattributes who said or reported something,
- makes a claim that could be defamatory about a real person or company,
- says what a source does not say or leaves out ("no price", "no release date", "no platforms", "little else", "the post runs thin"), unless a source's full body text plainly lacks that detail; a source with no body, or only a headline or an opening paragraph, supports no such claim,
- calls something a new game, DLC, expansion or paid product, or tells viewers to wait on, hold off or not pre-order it, when the sources describe an event, update, season, questline or free content for a game that is already out, or say nothing is for sale.
Opinion clearly framed as opinion, and long-established public knowledge, are fine. The narrator's first-person takes ("I'd wait", "honestly, I think this is a mistake"), jokes, sarcastic asides and wry comparisons are opinion, never blockers, unless one of them states a fact the sources don't support. A price rounded and said to be rounded ("under two dollars", "about five dollars" for $1.99 and $4.99) is accurate, not a blocker; a flat "two dollars" for $1.99 is minor at most when the exact price is on screen.
Spelling, style and tone are "minor" at most.
verdict is "fail" if there is any blocker.`;
}

function sourcesBlock(articles: ArticleText[], cluster: StoryCluster): string {
  const byUrl = new Map(articles.map((a) => [a.url, a]));
  return cluster.items
    .map((item, i) => {
      const art = byUrl.get(item.url);
      const body =
        art?.text || item.summary || "(no body text available; headline only)";
      // A press reprint on Steam News is the outlet's article, not the game's own announcement.
      const via = art?.via ? ` reprint-of="${art.via}"` : "";
      return `<source index="${i}" outlet="${item.source}" kind="${art?.via ? "outlet" : item.sourceKind}" url="${item.url}"${via} published="${item.publishedAt}">
<headline>${item.title}</headline>
<body>${body}</body>
</source>`;
    })
    .join("\n");
}

/** Live Steam store numbers: a verified source the Pulse take can draw on. */
function storeBlock(data?: string): string {
  if (!data) return "";
  return `\n<source outlet="Steam store (live data)" kind="official">\n${data}\n</source>\nThe Steam numbers above are live and verified. Use one where it sharpens the Pulse take or makes a strong stat beat (current players, review score, price), and attribute it to Steam once. It is one fact, not a data feed: never stamp it with "today" or "right now", and say "on Steam" at most once in the Short.`;
}

export async function selectStory(
  llm: Llm,
  candidates: StoryCluster[],
  recentHeadlines: string[],
  performance = "",
): Promise<Selection> {
  const list = candidates
    .map(
      (c, i) =>
        `${i}. "${c.headline}" | outlets: ${c.sources.join(", ")} | official source: ${c.hasOfficial ? "yes" : "no"} | rumour signals: ${c.rumourSignals ? "yes" : "no"} | newest: ${c.newestAt}\n   ${c.items[0]?.summary.slice(0, 280) ?? ""}`,
    )
    .join("\n");
  return llm.structured({
    tier: "mid",
    system: selectionPrompt(),
    content: `Already covered recently:\n${recentHeadlines.map((h) => `- ${h}`).join("\n") || "- (nothing yet)"}${performance ? `\n\n${performance}` : ""}\n\nCandidates:\n${list}`,
    schema: SelectionSchema,
    effort: "low",
  });
}

export async function writeScript(
  llm: Llm,
  cluster: StoryCluster,
  articles: ArticleText[],
  opts: {
    mustLabelRumour: boolean;
    /** False when the desk voice is off: no desk question is written. */
    desk?: boolean;
    feedback?: string[];
    storeData?: string;
    lessons?: string;
    /** The last few Shorts' take openers and loop lines, so no shape becomes a tic. */
    recent?: RecentShapes;
    /** The rejected draft: fixed by edits where the feedback points, written again only if that fails. */
    draft?: Script;
    /** The retention tests' rules for this Short (src/growth.ts growthNotes): the running test's variant and the winners so far. */
    variantNote?: string;
    /** The Pulse Check for this Short (NEWS_SEGMENT, src/editorial/newssegment.ts). */
    segment?: boolean;
    /** SHORT_END_PAYOFF: a Why's last line does not point to tomorrow's Why. */
    noSeriesFollow?: boolean;
    /** SHORT_SKELETONS: this Short's structure (src/editorial/skeletons.ts), read after the take shape. */
    skeleton?: Skeleton;
    /** DROP_ANGLE: an official drop, written as one reframing idea (src/editorial/dropangle.ts). */
    dropAngle?: boolean;
    /** SHORT_LENGTHS: this Short's length lane; absent, the old 25-40 seconds and 70-100 words. */
    length?: ScriptLength;
    availableQuotes?: readonly CutsceneQuote[];
    /** The step, so CODEX_CALLS can route this writer (the search lane: "search.write", a reply Short: "reply.write"). Absent: read from the caller. */
    site?: string;
    /** The Pulse Fact Vault's verified facts and quotes for this story's games (FACT_VAULT, src/factvault). */
    vault?: string;
    /** SHORT_PAYOFF_GATE's gate arm: the held-answer rule, and a `payoff` plan in the answer (src/editorial/payoff.ts). */
    payoff?: boolean;
    /** SCRIPT_DESK's desk arm: the angle, mode and kill stated first, in a `desk_plan` in the same answer (src/editorial/desk.ts). */
    deskPlan?: boolean;
    /** The desk's rewrite: edits to the draft only; when they don't apply it throws instead of writing the draft again. */
    editsOnly?: boolean;
    /**
     * SCRIPT_ROOM's layout (src/editorial/room.ts): the room's finished words laid into the Script without a word
     * changed, on the layout's own short brief (none of the stacked shapes). `repair`: an edits-only fix of the
     * laid-out draft for the problems in `feedback` (step "room.repair").
     */
    layout?: { title: string; narration: string; repair?: boolean };
  },
): Promise<Script> {
  if (opts.layout) return layoutScript(llm, cluster, articles, { ...opts, layout: opts.layout });
  // The gate's and the desk's arms ask for their plans in the same answer; off, the schema is the one every Short has
  // always had.
  const plans: Record<string, ZodTypeAny> = {};
  if (opts.payoff) plans.payoff = PayoffSchema;
  if (opts.deskPlan) plans.desk_plan = DeskPlanSchema;
  const schema = (
    Object.keys(plans).length ? ScriptSchema.extend(plans) : ScriptSchema
  ) as unknown as typeof ScriptSchema;
  const rules = opts.mustLabelRumour
    ? "\nThis story is NOT confirmed by an official source or two independent outlets. Set is_rumour true and attribute every claim to whoever reported it."
    : "";
  const feedback = opts.feedback?.length
    ? `\n\nA previous draft was rejected. Fix every one of these problems:\n${opts.feedback.map((f) => `- ${f}`).join("\n")}`
    : "";
  // A GTA File part ends on its own open question, so its last line never points to tomorrow's Why.
  const why = cluster.why
    ? `\n\n${whyBrief(cluster.why.question, cluster.why.angle, cluster.why.follow, opts.noSeriesFollow || !!cluster.gtaFile, cluster.why.evidence, isWhyPick(cluster))}${launchNotes(cluster)}`
    : launchNotes(cluster);
  // The Why as a numbered serial (WHY_SERIAL_ENABLED, src/editorial/why.ts): claim hook, counterpoint, one "I" line.
  const serial =
    cluster.why?.serial && !cluster.gtaFile
      ? `\n\n${whySerialBrief({ number: cluster.why.serial.number, seconds: opts.length?.seconds })}`
      : "";
  // The GTA File (src/gtafile.ts): the part number, the callback to the last part and confirmed facts only.
  const file = cluster.gtaFile
    ? `\n\n${gtaFileBrief({ ...cluster.gtaFile, seconds: opts.length?.seconds })}`
    : "";
  // A callback chain Short (CALLBACK_SHORTS, src/callbacks.ts): one game a beat, in order, the verified facts only.
  const callback = cluster.callback
    ? `\n\n${callbackBrief(cluster.callback, opts.length?.seconds)}`
    : "";
  // A search Short (src/searchq): the answer first and the title in the searcher's own words.
  const search = cluster.search
    ? `\n\n${searchBrief(cluster.search, cluster.gameHint ?? cluster.headline)}`
    : "";
  const recent =
    opts.recent && (opts.recent.takes.length || opts.recent.loops.length)
      ? `\n\nRecent Shorts (do not open the take the same way or end on the same shape as any of these):\n${opts.recent.takes.map((t) => `- take opened: "${t}"`).join("\n")}\n${opts.recent.loops.map((l) => `- closed: "${l}"`).join("\n")}${recentShapeNotes(opts.recent)}`
      : "";
  // One take shape per Short, the same for the same story, so no skeleton repeats Short after Short.
  const shape = takeShapeFor(
    cluster.hash,
    opts.recent ? recentConcessions(opts.recent) : [],
  );
  const shapeNote = `\n\nThis Short's take shape: ${shape.rule}.${shape.id === "concession" ? "" : " Concede nothing anywhere in this Short."}`;
  const structureNote = `${opts.skeleton ? `\n\n${skeletonRule(opts.skeleton)}` : ""}${opts.dropAngle ? `\n\n${DROP_ANGLE_RULE}` : ""}${opts.payoff ? `\n\n${payoffRule()}` : ""}${opts.deskPlan ? `\n\n${deskPlanRule(!!opts.payoff)}` : ""}`;
  // The test variant comes last, after the general shapes, so it is the rule the writer reads nearest the draft.
  const variantNote = opts.variantNote ? `\n\n${opts.variantNote}` : "";
  const segmentNote = opts.segment ? `\n\n${pulseCheckRule()}` : "";
  const late = lateAngleNote(cluster.bigStory?.lateHours);
  // A video reply to a viewer's question (COMMENT_REPLY_SHORTS, src/commentreply.ts): the comment and how to answer it.
  const replyNote = cluster.reply ? `\n\n${replyBrief(cluster.reply)}` : "";
  const brief = `Sources:\n${sourcesBlock(articles, cluster)}${storeBlock(opts.storeData)}${opts.vault ? `\n\n${opts.vault}` : ""}${rules}${late ? `\n\n${late}` : ""}${why}${serial}${file}${callback}${search}${replyNote}${opts.lessons ? `\n\n${opts.lessons}` : ""}${shapeNote}${structureNote}${recent}${variantNote}${segmentNote}${quoteBrief(opts.availableQuotes)}`;
  // Rumour labelling can need the rumour flag itself, which an edit to the text cannot set.
  const edited =
    opts.draft &&
    opts.feedback?.length &&
    !opts.feedback.some((f) => /rumou?r labell?ing/i.test(f))
      ? await reviseByEdits(llm, {
          ...(opts.site ? { site: opts.site } : {}),
          system: scriptPrompt(opts.desk ?? true, opts.length),
          content: brief,
          schema,
          draft: opts.draft,
          problems: opts.feedback,
          job: "news Short",
        })
      : undefined;
  if (opts.editsOnly && !edited)
    throw new Error("the edits did not apply to the draft");
  const script =
    edited ??
    (await llm.structured({
      ...(opts.site ? { site: opts.site } : {}),
      system: scriptPrompt(opts.desk ?? true, opts.length),
      content: `${brief}${feedback}`,
      schema,
      effort: "medium",
    }));
  const problems = quoteProblems(
    [
      { narration: script.hook },
      ...script.beats,
      ...(script.desk_question?.trim()
        ? [{ narration: script.desk_question }]
        : []),
      { narration: script.pulse_take.narration },
      { narration: script.loop_line },
    ],
    opts.availableQuotes,
  );
  if (problems.length)
    throw new Error(`Invalid character quote: ${problems.join(" ")}`);
  return varyOpinion(
    cluster.why ? { ...script, story_type: "explainer" } : script,
    cluster.hash,
  );
}

/** The room's layout brief (SCRIPT_ROOM): the cards, footage, stamp, claims and title rules, and the house safety rules. */
export function layoutPrompt(length?: ScriptLength): string {
  const beats =
    length && length.beatsMax > 4
      ? `two to ${numberWords(length.beatsMax)}`
      : "two to four";
  return `You lay out a finished narration for Pulse Gaming News, a YouTube Shorts channel about video game news. The words are already written; your job is everything around them.

${PULSE_FACT_RULES}

Structure:
1. hook: the narration's first sentence, as written.
2. beats: ${beats} beats, each one or two of the narration's sentences in order, each with one on-screen visual card that fits its line. Pick the card that fits the fact:
${SHORT_CARD_RULES}
${SHORT_FOOTAGE_RULE}
${SHORT_PEOPLE_RULE}
3. pulse_take: narration is the verdict sentence or two, as written; label is a short card label (WHY IT MATTERS, THE CATCH, THE VERDICT); on_screen is a 3-8 word summary of the take.
4. loop_line: the narration's last sentence, as written.
${SHORT_STAMP_RULE}
Visual "primary" text must be short enough to read in a second. The headline is factual and readable on a phone, 3-8 words, and never gives the held-back answer away.
${SOURCE_TRUTH_RULE}
${SHORT_PACKAGE_RULES}`;
}

/** SCRIPT_ROOM's layout: the locked words into the Script (or, with `repair`, an edits-only fix of the laid-out draft). */
async function layoutScript(
  llm: Llm,
  cluster: StoryCluster,
  articles: ArticleText[],
  opts: {
    mustLabelRumour: boolean;
    feedback?: string[];
    storeData?: string;
    vault?: string;
    draft?: Script;
    length?: ScriptLength;
    site?: string;
    layout: { title: string; narration: string; repair?: boolean };
  },
): Promise<Script> {
  const rules = opts.mustLabelRumour
    ? "\nThis story is NOT confirmed by an official source or two independent outlets. Set is_rumour true; the narration already labels it, and the on-screen text and title must say it is a report too."
    : "";
  const system = layoutPrompt(opts.length);
  // A Why Short's question, answer and reason rule: the repair rewrites the very sentences the fact check blocked.
  const why = cluster.why && isWhyPick(cluster) ? `\n\n${whyRoomBrief(cluster.why.question, cluster.why.angle, cluster.why.evidence)}` : "";
  const base = `Sources:\n${sourcesBlock(articles, cluster)}${storeBlock(opts.storeData)}${opts.vault ? `\n\n${opts.vault}` : ""}${rules}${launchNotes(cluster)}${why}`;
  if (opts.layout.repair) {
    if (!opts.draft || !opts.feedback?.length)
      throw new Error("a room repair needs the laid-out draft and its problems");
    const edited = await reviseByEdits(llm, {
      site: opts.site ?? "room.repair",
      system,
      content: base,
      schema: ScriptSchema,
      draft: opts.draft,
      problems: opts.feedback,
      job: "writers' room repair",
    });
    if (!edited) throw new Error("the repair's edits did not apply to the draft");
    return edited;
  }
  const feedback = opts.feedback?.length
    ? `\n\nThe last layout was rejected. Fix this and lay the narration out again, word for word:\n${opts.feedback.map((f) => `- ${f}`).join("\n")}`
    : "";
  return llm.structured({
    site: opts.site ?? "room.layout",
    system,
    content: `${base}\n\n${layoutRule(opts.layout)}${feedback}`,
    schema: ScriptSchema,
    effort: "medium",
  });
}

/** Everything a card will print: its text plus the dates, prices, scores and rows the graphic draws from. */
export function cardText(v: Script["beats"][number]["visual"]): string {
  const extra = [
    v.date_from && `from ${v.date_from}`,
    v.date_to && `to ${v.date_to}`,
    v.was && `was ${v.was}`,
    v.region && `region ${v.region}`,
    v.value_a !== undefined && `score ${v.value_a}`,
    v.items?.length && `rows: ${v.items.join("; ")}`,
  ].filter(Boolean);
  return `[${v.kind}] ${[v.primary, v.secondary].filter(Boolean).join(" ")}${extra.length ? ` (${extra.join(", ")})` : ""}`.trim();
}

/**
 * The final factual adjudication for a ranking or a long video, which the news lane already had: the
 * spoken script, every card figure, the title and the description against the facts the writer was
 * given (Steam figures and Wikipedia background per game). Only those facts and long-established
 * knowledge count; a figure the facts do not support is a blocker.
 */
export async function factCheckRanking(
  llm: Llm,
  script: Script,
  facts: Array<{ title: string; facts: string }>,
): Promise<FactCheck> {
  const cards = [
    script.headline,
    ...script.beats.map((b) => cardText(b.visual)),
    script.pulse_take.on_screen,
    ...(script.entries ?? []).flatMap((e) =>
      (e.moments ?? [])
        .filter((m) => m.graphic.kind !== "none")
        .map((m) =>
          `${e.game_title}: [${m.graphic.kind}] ${m.graphic.primary} ${m.graphic.secondary} ${m.graphic.items?.join("; ") ?? ""}`.trim(),
        ),
    ),
  ];
  return llm.structured({
    site: "factcheck.ranking",
    system: `${factCheckPrompt()}\nThis is a ranking or explainer, not a news story: the "sources" are the facts the writer was given for each game. Release years, platforms, prices, scores, review counts, player counts, sales and dates must match those facts or be long-established public knowledge; a figure that appears in neither is a blocker. Opinions and the ranking order itself are not facts.`,
    content: `Facts given to the writer:\n${facts.map((f) => `<game title="${f.title}">\n${f.facts}\n</game>`).join("\n")}\n\nScript (spoken):\n${narrationOf(script)}\n\nOn-screen text and card figures (every one must be supported):\n${cards.map((c) => `- ${c}`).join("\n")}\n\nYouTube title: ${script.youtube.title}\nYouTube description: ${script.youtube.description}`,
    schema: FactCheckSchema,
    effort: "medium",
  });
}

/** The launch week's notes for the writer and the fact check: when a pre-made Short airs, and GTA VI's release date. */
export function launchNotes(cluster: StoryCluster): string {
  const notes = [
    cluster.why?.airs_at
      ? airsAtNote(new Date(cluster.why.airs_at), "Europe/London")
      : "",
    releaseDateNote(cluster.gameHint ?? cluster.headline),
  ].filter(Boolean);
  return notes.length ? `\n\n${notes.join("\n")}` : "";
}

export async function factCheck(
  llm: Llm,
  script: Script,
  cluster: StoryCluster,
  articles: ArticleText[],
  storeData?: string,
  /** The step, so CODEX_CALLS can route this check (the search lane: "search.check"). Absent: read from the caller. */
  site?: string,
  /** The Pulse Fact Vault's facts for the story's games and what it verified in this script (FACT_VAULT). */
  vault?: string,
): Promise<FactCheck> {
  return llm.structured({
    ...(site ? { site } : {}),
    system: factCheckPrompt(),
    content: `Sources:\n${sourcesBlock(articles, cluster)}${storeBlock(storeData)}${vault ? `\n\n${vault}` : ""}${launchNotes(cluster)}\n\nScript (spoken):\n${narrationOf(script)}\n\nOn-screen text and card figures (every one must be supported):\n- ${script.headline}\n${script.beats
      .map((b) => `- ${cardText(b.visual)}`)
      .join(
        "\n",
      )}\n- ${script.pulse_take.on_screen}\n\nYouTube title: ${script.youtube.title}\nYouTube description: ${script.youtube.description}\nScript labels this as rumour: ${script.is_rumour}${absenceNote(narrationOf(script))}`,
    schema: FactCheckSchema,
    effort: "medium",
  });
}

/** The script's lines about what the sources leave out, put to the fact check one by one. */
function absenceNote(narration: string): string {
  const lines = absenceClaims(narration);
  return lines.length
    ? `\n\nThese lines say what the sources do not say. Each is a blocker unless a source's full body text plainly lacks that detail:\n${lines.map((l) => `- "${l}"`).join("\n")}`
    : "";
}

const BANNED_OPENERS =
  /^(so|today|hey|welcome|in this|guys|what's up|hello)\b/i;
// Hype in the opening line: rarer in each channel's hits than in its weak Shorts (niche study, 26 Oct 2026).
const HOOK_HYPE =
  /\b(biggest|greatest|craziest|insane(?:ly)?|crazy|massive|huge|mind[- ]blowing|of all time)\b/i;
const BANNED_PHRASES = [
  /let me know in the comments/i,
  /like and subscribe/i,
  /smash (that|the) like/i,
  /don'?t forget to subscribe/i,
  /\byou won'?t believe\b/i,
  /\bshocking\b/i,
];
const BRITICISMS: Array<[RegExp, string]> = [
  [/\bcolour(s|ed|ful)?\b/i, "color"],
  [/\bfavourite(s)?\b/i, "favorite"],
  [/\bcentre(s|d)?\b/i, "center"],
  [/\brealis(e|ed|es|ing)\b/i, "realize"],
  [/\borganis(e|ed|ation)\b/i, "organize"],
  [/\bapologis(e|ed)\b/i, "apologize"],
  [/\bdefence\b/i, "defense"],
  [/\bfavour\b/i, "favor"],
  [/\bhonour(s|ed)?\b/i, "honor"],
  [/\banalys(e|ed|ing)\b/i, "analyze"],
  [/\brumour(s|ed)?\b/i, "rumor"],
  [/\bmonetis(e|ed|ation)\b/i, "monetize"],
  [/\bcatalogue\b/i, "catalog"],
  [/\bprogramme(s)?\b/i, "program"],
];

/** The shapes the last few Shorts used, newest first: how each take opened (its first words) and each loop line. */
export interface RecentShapes {
  takes: string[];
  loops: string[];
  /**
   * The recent Shorts' spoken scripts, newest first (up to 20), when the caller has them. With them the
   * concession, data-feed and repeated-story checks see whole scripts, not just the take's first words.
   */
  scripts?: string[];
  /**
   * The newest Shorts' structures (src/editorial/skeletons.ts), newest first, "" for a Short written without one, up
   * to SKELETON_WINDOW: no two of them may share one.
   */
  skeletons?: string[];
}

/** Whether each recent Short (newest first, up to eight) conceded a point. */
export function recentConcessions(recent: RecentShapes): boolean[] {
  const texts = recent.scripts?.length ? recent.scripts : recent.takes;
  return texts.slice(0, 8).map(hasConcession);
}

/** Whether each recent loop line (newest first, up to eight) was the "[fact], [question]?" close. */
export function recentFactQuestions(recent: RecentShapes): boolean[] {
  return recent.loops.slice(0, 8).map(isFactCommaQuestion);
}

/** A shape may come at most once in any three Shorts running, and three times in nine. */
function shapeTooRecent(flags: boolean[]): boolean {
  return flags.slice(0, 2).some(Boolean) || flags.filter(Boolean).length >= 3;
}

const ON_STEAM = /\b(?:on Steam|Steam (?:lists|shows))\b/gi;
const saysOnSteam = (text: string) => (text.match(ON_STEAM) ?? []).length;
/** A store number stamped like a data feed: "right now", or "today" beside Steam, players or reviews. */
function feedLine(text: string): boolean {
  return sentencesIn(text).some(
    (x) =>
      /\bright now\b/i.test(x) ||
      (/\btoday\b/i.test(x) &&
        /\b(?:steam|players?|playing|reviews?|positive)\b/i.test(x)),
  );
}

/** What the writer is told about the recent Shorts' shapes, beside their openers and closers. */
function recentShapeNotes(recent: RecentShapes): string {
  const notes: string[] = [];
  const c = recentConcessions(recent).filter(Boolean).length;
  if (c) notes.push(`- ${c} of them conceded a point before the verdict`);
  const q = recentFactQuestions(recent).filter(Boolean).length;
  if (q) notes.push(`- ${q} closed on a fact, a comma, then a question`);
  const prev = recent.scripts?.[0];
  if (prev && feedLine(prev))
    notes.push(
      `- the last one stamped a store number with "today" or "right now"`,
    );
  if (prev && saysOnSteam(prev)) notes.push(`- the last one said "on Steam"`);
  return notes.length ? `\n${notes.join("\n")}` : "";
}

const MONTH_DAY =
  "(?:January|February|March|April|May|June|July|August|September|October|November|December) \\d{1,2}(?:st|nd|rd|th)?\\b";
/** The dates ("November 19") and prices ("$69.99") a line says, normalised for comparing. */
export function datesAndPrices(text: string): string[] {
  return (
    text.match(
      new RegExp(
        `\\b${MONTH_DAY}|[$£€]\\d[\\d,]*(?:\\.\\d+)?(?:\\s?(?:million|billion))?`,
        "gi",
      ),
    ) ?? []
  ).map((x) =>
    x
      .toLowerCase()
      .replace(/,/g, "")
      .replace(/(\d)(st|nd|rd|th)$/, "$1"),
  );
}

// Platform names repeat across Shorts by nature; a shared run of them is not a repeated story.
const PLATFORM_WORDS =
  /\b(?:pc|ps5|ps4|playstation|xbox|series|switch|steam|deck|nintendo)\b/;

/** The first few words of a line, lowercased, for comparing openers. */
export function opener(text: string, words = 3): string {
  return text
    .trim()
    .split(/\s+/)
    .slice(0, words)
    .join(" ")
    .toLowerCase()
    .replace(/[^a-z0-9' ]/g, "");
}

/** The last few words of a line, lowercased, for comparing closing shapes. */
export function closer(text: string, words = 3): string {
  return text
    .trim()
    .split(/\s+/)
    .slice(-words)
    .join(" ")
    .toLowerCase()
    .replace(/[^a-z0-9' ]/g, "");
}

/**
 * The machine-writer tells a news Short can carry (audit of 60 videos, 28 Oct 2026), checked on the
 * narration as written: how it sounds aloud, figures said again, a store number stamped like a data
 * feed, full titles repeated, and the shapes and stories the recent Shorts already used.
 */
export function writtenTells(s: Script, recent?: RecentShapes): string[] {
  const p: string[] = [];
  const written = [
    s.hook,
    ...s.beats.map((b) => b.narration),
    s.pulse_take.narration,
    s.loop_line,
  ].join(" ");
  p.push(...writingProblems(written));
  if (s.desk_question && copiedExamples(s.desk_question).length)
    p.push(
      `The desk question copies an example from the brief; ask this story's own objection in fresh words.`,
    );
  // The hook's figure said again straight away, or any date or price three times, sounds like a loop.
  const hook = new Set(datesAndPrices(s.hook));
  const again = datesAndPrices(s.beats[0]?.narration ?? "").find((f) =>
    hook.has(f),
  );
  if (again)
    p.push(
      `The first beat says the hook's "${again}" again; give it a new detail and let the card carry the figure.`,
    );
  const said = new Map<string, number>();
  for (const f of datesAndPrices(written)) said.set(f, (said.get(f) ?? 0) + 1);
  for (const [f, n] of said)
    if (n >= 3)
      p.push(
        `"${f}" is said ${n} times; say it once or twice and let the card carry it.`,
      );
  const stamps = (written.match(/\b(?:today|right now)\b/gi) ?? []).length;
  if (stamps > 1)
    p.push(
      `"today" or "right now" comes ${stamps} times; one time stamp at most, or the Short reads like a data feed.`,
    );
  const steam = saysOnSteam(written);
  if (steam > 1)
    p.push(`"on Steam" comes ${steam} times; attribute the store figure once.`);
  for (const t of repeatedTitles(written, 2))
    p.push(
      `"${t.title}" is said in full ${t.times} times; give the full title once, then the short form people say ("Red Dead 2", "GTA 5").`,
    );
  if (!recent) return p;
  if (hasConcession(written) && shapeTooRecent(recentConcessions(recent)))
    p.push(
      `The Short concedes a point before its verdict, as a recent Short did; at most one Short in three does that, so use a comparison, a consequence or a plain verdict.`,
    );
  if (
    isFactCommaQuestion(s.loop_line) &&
    shapeTooRecent(recentFactQuestions(recent))
  )
    p.push(
      `The loop line is a fact, a comma, then a question, like recent Shorts; close on another shape (a fork, a callback, a date or a dry line).`,
    );
  const prev = recent.scripts?.[0];
  if (prev && feedLine(written) && feedLine(prev))
    p.push(
      `The last Short also stamped a store number with "today" or "right now"; leave the time stamp out of this one.`,
    );
  if (prev && saysOnSteam(written) && saysOnSteam(prev))
    p.push(
      `The last Short also said "on Steam"; attribute this figure another way or leave it out.`,
    );
  // The same story told again: two six-word runs shared with one recent Short (a seven-word stretch).
  for (const other of (recent.scripts ?? []).slice(0, 20)) {
    const shared = sharedRuns(written, [other], 6, PLATFORM_WORDS);
    if (shared.length >= 2) {
      p.push(
        `This Short repeats a recent Short word for word ("${shared[0]}"); tell the story in new words, or skip it if it's the same story.`,
      );
      break;
    }
  }
  return p;
}

/** The old "you" floor (three per hundred, never under two): no longer a house rule since 13 Nov 2026; kept for reports. */
export function shortYouMin(words: number): number {
  return Math.max(2, Math.floor((words * 3) / 100));
}

/** Deterministic house-rule checks. Returns human-readable problems; empty means valid. */
/** Questions inside the body or the take (pure); the hook and loop line may ask, nothing between them does. */
export function midQuestions(
  s: Pick<Script, "beats" | "pulse_take">,
  /** SHORT_PAYOFF_GATE's arm: a question inside quotation marks is a source's own words, not the narrator asking. */
  opts: { quotedOk?: boolean } = {},
): string[] {
  const joined = [
    ...s.beats.map((b) => b.narration),
    s.pulse_take.narration,
  ].join(" ");
  const text = opts.quotedOk ? withoutQuotedQuestions(joined) : joined;
  // "My verdict? Wait." (or the older "My Pulse check? Steady.") is the segment's own lead-in, not a question answered to nobody.
  return (text.match(/[^.?!]*\?/g) ?? [])
    .map((q) => q.trim())
    .filter((q) => q && !PULSE_CHECK_ASK.test(q));
}

/**
 * The text with every quoted question taken out (pure): "Wait, what's this?" in double or single quotes, an
 * apostrophe inside the quote ("what's") kept as part of it.
 */
export function withoutQuotedQuestions(text: string): string {
  return text
    .replace(/["“][^"”]*\?["”]/g, "QUOTE")
    .replace(
      /(^|[\s(])['‘](?:[^'’]|['’](?=[a-z]))*\?['’](?=[^a-z]|$)/gi,
      "$1QUOTE",
    );
}

export function validateScript(
  s: Script,
  recent?: RecentShapes,
  /** SHORT_LENGTHS: the lane's word budget and beats; absent, 70-100 words and two to four beats. */
  length?: Pick<ScriptLength, "wordsMin" | "wordsMax" | "beatsMax">,
  /** SHORT_PAYOFF_GATE's arm only: a quoted question may stay (midQuestions quotedOk); everywhere else as before. */
  opts: { quotedQuestionsOk?: boolean } = {},
): string[] {
  const wordsMin = length?.wordsMin ?? WORDS_MIN;
  const wordsMax = length?.wordsMax ?? WORDS_MAX;
  const beatsMax = length?.beatsMax ?? 4;
  const problems: string[] = [];
  const spoken = narrationOf(s);
  const words = wordCount(spoken);
  // "You" is no longer counted (owner, 13 Nov 2026): the floor of three per hundred words sent drafts back until
  // they bolted "your" onto things that weren't the viewer's ("your East Coast unlock"); the clarity judge reads that.
  // Shapes the last few Shorts used become tics: the take's opener and the loop's closing words must differ.
  if (recent) {
    const take = opener(s.pulse_take.narration, 2);
    if (take && recent.takes.some((t) => opener(t, 2) === take))
      problems.push(
        `The take opens "${s.pulse_take.narration.trim().split(/\s+/).slice(0, 2).join(" ")}" like a recent Short; open it another way.`,
      );
    const loop = closer(s.loop_line, 3);
    if (loop && recent.loops.some((l) => closer(l, 3) === loop))
      problems.push(
        `The loop line ends "${s.loop_line.trim().split(/\s+/).slice(-3).join(" ")}" like a recent Short; close on a different shape.`,
      );
  }
  if (words < wordsMin || words > wordsMax)
    problems.push(
      `Spoken word count is ${words}; it must be ${wordsMin}-${wordsMax}.`,
    );
  if (BANNED_OPENERS.test(s.hook.trim()))
    problems.push(
      `The hook must not open with "${s.hook.trim().split(/\s+/)[0]}".`,
    );
  if (wordCount(s.hook) > 12)
    problems.push(
      `The hook is ${wordCount(s.hook)} words, over the 12 most; say the news in 5-10 and move the why into the first beat.`,
    );
  const hype = s.hook.match(HOOK_HYPE);
  if (hype)
    problems.push(
      `The hook leans on "${hype[0]}"; open the gap with the fact or a question instead of a superlative.`,
    );
  if (wordCount(s.loop_line) > 22)
    problems.push(
      "The loop line is longer than 22 words; one short closing sentence.",
    );
  if (s.stamp) {
    if (s.stamp.text.length > 14)
      problems.push(
        `The stamp "${s.stamp.text}" is longer than 14 characters.`,
      );
    // The spoken form reads "14.22" as "fourteen point two two", so the written lines count too: a figure the
    // script says in figures is in the narration however the voice will read it.
    const written = [
      s.hook,
      ...s.beats.map((b) => b.narration),
      s.pulse_take.narration,
      s.loop_line,
    ]
      .map((t) => stripVoiceTags(t))
      .join(" ");
    const said = `${spoken} ${written}`.toLowerCase();
    // A figure said in figures or in words: "3 MONTHS" for "three months", "$40" for "forty billion
    // dollars", "200,000" for "two hundred thousand". The stamp lands on the spoken form either way
    // (stampsFor); the check only took 1-3 digit figures, and two good Shorts paid for a rewrite over
    // "$40" and "200,000" (QA notes, 26 Oct 2026). A different figure still fails.
    const figureSaid = (fig: string) => {
      const digits = fig.replace(/,/g, "").replace(/\.$/, "");
      if (said.replace(/,/g, "").includes(digits)) return true;
      const n = Number(digits);
      return (
        /^\d+$/.test(digits) &&
        n < 1e12 &&
        new RegExp(`\\b${numberWords(n)}\\b`).test(said)
      );
    };
    const word = s.stamp.word.toLowerCase().replace(/[.,!?]$/, "");
    const wordFigures = word.match(/\d[\d,.]*/g) ?? [];
    if (
      !said.includes(word) &&
      !(wordFigures.length > 0 && wordFigures.every(figureSaid))
    )
      problems.push(
        `The stamp's word "${s.stamp.word}" is not in the narration; use a word that is spoken.`,
      );
    for (const fig of s.stamp.text.match(/\d[\d,.]*/g) ?? [])
      if (!figureSaid(fig))
        problems.push(`The stamp's figure "${fig}" is not in the narration.`);
  }
  if (
    s.desk_question &&
    (wordCount(s.desk_question) > 14 || !/\?\s*$/.test(s.desk_question))
  )
    problems.push(
      "The desk question must be one question of at most 14 words, ending with '?'.",
    );
  // The desk voice is gone (5 Nov 2026), yet takes still opened on a sceptic's question and answered it ("Why trust
  // Nintendo after September's $50 hike? No, not anytime soon."): heard alone, the narrator answers nobody. Only the
  // hook and the loop line may ask.
  for (const q of midQuestions(s, { quotedOk: opts.quotedQuestionsOk }))
    problems.push(
      `"${q}" asks a question halfway through and then answers it, which sounds like replying to nobody; say it as a statement.`,
    );
  if (loopLineUnfinished(s.loop_line))
    problems.push(
      `The loop line "${s.loop_line.trim()}" is unfinished; end it as one complete sentence.`,
    );
  if (s.beats.length < 2 || s.beats.length > beatsMax)
    problems.push(
      beatsMax === 4
        ? "There must be two to four beats."
        : `There must be two to ${beatsMax} beats.`,
    );
  const allText = [
    spoken,
    s.headline,
    s.youtube.title,
    s.youtube.description,
    s.pulse_take.on_screen,
    ...s.beats.map((b) => `${b.visual.primary} ${b.visual.secondary}`),
  ].join("\n");
  for (const re of BANNED_PHRASES)
    if (re.test(allText)) problems.push(`Banned phrase matched: ${re.source}.`);
  problems.push(...voiceProblems(spoken));
  problems.push(...writtenTells(s, recent));
  for (const [re, fix] of BRITICISMS)
    if (re.test(allText))
      problems.push(
        `Use American spelling ("${fix}"), found "${allText.match(re)?.[0]}".`,
      );
  if (/\b\w+, [\w ]+, and\b/.test(allText))
    problems.push('Remove the serial (Oxford) comma before "and".');
  if (s.youtube.title.length > 100)
    problems.push("The YouTube title is over 100 characters.");
  if (wordCount(s.headline) > 9)
    problems.push("The on-screen headline is longer than 8 words.");
  if (!s.pulse_take.narration.trim()) problems.push("The Pulse take is empty.");
  if (
    s.is_rumour &&
    !/\b(reportedly|rumoured|according to|allegedly|claims?|reports?|suggests?|rumored)\b/i.test(
      spoken,
    )
  ) {
    problems.push(
      "A rumour script must attribute its claims (reportedly / according to ...).",
    );
  }
  for (const b of s.beats) {
    if (b.visual.kind !== "none" && wordCount(b.visual.primary) > 7)
      problems.push(
        `On-screen text "${b.visual.primary}" is too long to read in a second.`,
      );
    const iso = (d?: string) =>
      !!d && /^\d{4}(-\d{2}(-\d{2})?)?$/.test(d.trim());
    if (b.visual.kind === "chapter")
      problems.push(
        `The "chapter" card is for documentaries only; pick another card for "${b.visual.primary}".`,
      );
    if (
      b.visual.kind === "timeline" &&
      !(iso(b.visual.date_from) && iso(b.visual.date_to))
    )
      problems.push(
        `Timeline card "${b.visual.primary}" needs date_from and date_to as ISO dates.`,
      );
    if (b.visual.kind === "countdown" && !iso(b.visual.date_to))
      problems.push(
        `Countdown card "${b.visual.primary}" needs date_to as an ISO date.`,
      );
    if (b.visual.kind === "price" && !/\d/.test(b.visual.primary))
      problems.push(`Price card "${b.visual.primary}" has no price.`);
    if (
      b.visual.kind === "score" &&
      !(
        typeof b.visual.value_a === "number" &&
        b.visual.value_a >= 0 &&
        b.visual.value_a <= 100
      )
    )
      problems.push(
        `Score card "${b.visual.primary}" needs value_a between 0 and 100.`,
      );
    if (
      b.visual.kind === "score" &&
      b.visual.items?.length &&
      /metacritic|metascore|opencritic/i.test(
        `${b.visual.primary} ${b.visual.secondary}`,
      )
    )
      problems.push(
        `Score card "${b.visual.primary}" is an aggregate, so it lists no outlets: those critics gave their own scores, not this one.`,
      );
    if (
      b.visual.kind === "compare" &&
      (b.visual.items ?? []).filter((r) => /:\s*[^:]*\d/.test(r)).length < 2
    )
      problems.push(
        `Compare card "${b.visual.primary}" needs at least two label:value rows.`,
      );
    if (
      b.visual.kind === "platforms" &&
      !(b.visual.items ?? []).some((x) => x.trim())
    )
      problems.push(
        `Platforms card "${b.visual.primary}" needs at least one platform in items.`,
      );
    if (
      b.visual.kind === "versus" &&
      parsePairs(b.visual.items ?? []).length !== 2
    )
      problems.push(
        `Versus card "${b.visual.primary}" needs exactly two label:value rows.`,
      );
    if (
      b.visual.kind === "specs" &&
      parsePairs(b.visual.items ?? []).length < 2
    )
      problems.push(
        `Specs card "${b.visual.primary}" needs at least two label:value rows.`,
      );
    if (
      b.visual.kind === "report" &&
      (!b.visual.secondary.trim() ||
        b.visual.primary.trim().split(/\s+/).length < 3 ||
        b.visual.primary.trim().split(/\s+/).length > 12)
    )
      problems.push(
        `Report card "${b.visual.primary}" needs a 3-12 word headline and the outlet in secondary.`,
      );
    if (
      b.visual.kind === "milestones" &&
      parseMilestones(b.visual.items ?? []).length < 3
    )
      problems.push(
        `Milestones card "${b.visual.primary}" needs three to five rows as YYYY-MM:label.`,
      );
  }
  return problems;
}

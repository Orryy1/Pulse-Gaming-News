// The per-line visual brief of a long ranking (owner, 5 Dec 2026, on the Half-Life ranking: "It talks about Gordon's
// tram going by, that should be shown. Every single thing spoke about needs actual moving game footage demonstrating
// exactly what is being spoken about"). For every narrated sentence, in spoken order: which game the picture must
// show (always named; both for a comparison), what exactly to show (the shot list's "show": a moment, a mechanic, a
// character, a place) and its search words. A line that names no game and has no shot (the intro's rule, a sign-off)
// is generic: it gets neutral footage of its own chapter or the brand, never a random other game.
// Pure: the footage search (src/assets/exactshots.ts) and the "shows what is said" check (src/qa/showssaid.ts) read it.

import { sentencesOf } from "./longform.ts";
import { canonicalGame, gameAliases } from "../sceneindex/gamenames.ts";

export type BriefKind =
  | "moment"
  | "mechanic"
  | "character"
  | "place"
  | "comparison"
  | "generic";

export interface LineBrief {
  /** The segment it is spoken in (0 the intro, 1..n the entries in spoken order, then the take and the last line). */
  segment: number;
  /** The entry's index in spoken order (the chapter's beatIndex) for an entry's line. */
  entry?: number;
  /** The sentence's place in its segment, and the moment it maps to in the entry's shot list. */
  sentence: number;
  text: string;
  /** The game whose footage the line needs; undefined for a generic line. */
  game?: string;
  /** Every game the line is about: two for a comparison, in the order named. */
  games: string[];
  /** What the picture shows: the shot list's moment, or the line itself when it has none. */
  show: string;
  keywords: string[];
  kind: BriefKind;
}

export interface BriefMoment {
  show: string;
  keywords?: string[];
  person?: string;
  /** The writer's own call (src/editorial/longform.ts MomentSchema): the other game a line is about. */
  other_game?: string;
  subject?: string;
  graphic?: { kind: string; items?: string[] };
  broll?: string;
}

interface BriefScript {
  hook: string;
  beats: Array<{ narration: string }>;
  entries?: Array<{
    rank: number;
    game_title: string;
    moments?: BriefMoment[];
  }>;
  pulse_take?: { narration: string };
  loop_line?: string;
}

/** A game's names as they are said: its own aliases plus a two-word subtitle ("Blue Shift", "Episode Two"). */
export function spokenNames(game: string): string[] {
  const out = new Set(
    gameAliases(game).filter((a) => a.length >= 4 && !/^\d/.test(a)),
  );
  const sub = game.split(/:\s+/)[1];
  if (sub) {
    const key = canonicalGame(sub);
    // One short word ("Alyx") is as often the character as the game: only a subtitle of two words or a long one.
    if (key.split(" ").length >= 2 || key.length >= 7) out.add(key);
  }
  return [...out].sort((a, b) => b.length - a.length);
}

/**
 * The games of `titles` a sentence names, in the order said (pure). A longer name wins where two overlap, so
 * "Half-Life 2: Episode Two" is not also read as "Half-Life 2" or "Half-Life".
 */
export function gamesNamed(text: string, titles: readonly string[]): string[] {
  // A possessive is the name itself: "Half-Life's opening tram ride".
  const t = ` ${canonicalGame(text.replace(/['’]s\b/g, ""))} `;
  const hits: Array<{ game: string; from: number; to: number }> = [];
  for (const game of titles)
    for (const name of spokenNames(game)) {
      let at = t.indexOf(` ${name} `);
      while (at >= 0) {
        hits.push({ game, from: at, to: at + name.length + 1 });
        at = t.indexOf(` ${name} `, at + 1);
      }
    }
  // A one-word title that is also a common word ("Journey", "Inside", "Control") counts only written as a name.
  const capitalised = new Set(
    text
      .split(/[^A-Za-z0-9’']+/)
      .filter((w) => /^[A-Z0-9]/.test(w))
      .map((w) => canonicalGame(w.replace(/['’]s$/, ""))),
  );
  for (let i = hits.length - 1; i >= 0; i--) {
    const name = t.slice(hits[i]!.from + 1, hits[i]!.to);
    if (!name.includes(" ") && !capitalised.has(name)) hits.splice(i, 1);
  }
  const kept = hits.filter(
    (h) =>
      !hits.some(
        (o) =>
          o !== h &&
          o.from <= h.from &&
          o.to >= h.to &&
          o.to - o.from > h.to - h.from,
      ),
  );
  kept.sort((a, b) => a.from - b.from);
  return [...new Set(kept.map((h) => h.game))];
}

/** The same title however it is written (pure). */
function sameGame(a: string, b: string): boolean {
  return canonicalGame(a) === canonicalGame(b);
}

const KIND_WORDS: Array<[BriefKind, RegExp]> = [
  [
    "mechanic",
    /\b(gun|physics|puzzle|portal gun|gravity|jump|crouch|shoot|shooting|combat|reload|weapon|ability|grapple|crafting|mechanic|controls?|aim|throw|pick(?:s|ing)? up|stealth|vehicle|driving|movement)\b/i,
  ],
  [
    "place",
    /\b(city|town|level|map|area|station|lab|labs|facility|base|canal|canals|highway|prison|citadel|forest|island|mines?|tram|train|bridge|room|world)\b/i,
  ],
];

/** The kind of picture a line's own words name, a mechanic or a place, else undefined (pure). */
export function namedKind(text: string): BriefKind | undefined {
  for (const [kind, re] of KIND_WORDS) if (re.test(text)) return kind;
  return undefined;
}

/** What kind of picture a moment asks for (pure): the writer's own call first, else from its words. */
export function briefKind(
  m: BriefMoment | undefined,
  games: string[],
): BriefKind {
  if (games.length >= 2 || m?.graphic?.kind === "versus") return "comparison";
  const own = String(m?.subject ?? "").toLowerCase();
  if (["moment", "mechanic", "character", "place", "comparison"].includes(own))
    return own as BriefKind;
  if (!m?.show?.trim()) return "generic";
  if (m.person?.trim()) return "character";
  for (const [kind, re] of KIND_WORDS) if (re.test(m.show)) return kind;
  return "moment";
}

/**
 * The games an entry's line is about, the one its picture shows first (pure): a versus graphic's two games; the
 * writer's other_game; two games the line names; the one other game it names; the one other game its shot note names
 * ("Opposing Force's Shock Roach"); else the entry's own game.
 */
export function lineGames(own: string, sentence: string, m: BriefMoment | undefined, titles: readonly string[]): string[] {
  const named = gamesNamed(sentence, titles);
  // The entry's own game leads whenever the line names it beside another: the line is still about this entry.
  const ownFirst = (gs: string[]) => [...gs.filter((g) => sameGame(g, own)), ...gs.filter((g) => !sameGame(g, own))];
  const writer = m?.other_game?.trim();
  const versus = m?.graphic?.kind === "versus" ? (m.graphic.items ?? []).filter(Boolean) : [];
  if (versus.length >= 2) return ownFirst(versus.slice(0, 2));
  // The writer's own call wins: the line is about that game, with the entry's own as the second picture if named.
  if (writer && !sameGame(writer, own)) return [writer, ...named.filter((g) => sameGame(g, own))];
  if (named.length >= 2) return ownFirst(named);
  if (named.length === 1 && !sameGame(named[0]!, own)) return named;
  // The shot note alone may name the other game ("Opposing Force's Shock Roach"); a series name the entry's own title
  // starts with ("Half-Life" on a Blue Shift line) is the series, not another game.
  const ownKey = canonicalGame(own);
  const shown = gamesNamed(m?.show ?? "", titles).filter(
    (g) => !sameGame(g, own) && !ownKey.startsWith(`${canonicalGame(g)} `),
  );
  return shown.length === 1 ? shown : [own];
}

/**
 * Every narrated sentence's brief, in spoken order (pure). An entry's line shows the game it is about: the writer's
 * other_game, else the one other game it names and not its own, else the entry's own game; a comparison line names
 * both. An intro, take or last line shows the games it names, or is generic.
 */
export function lineBriefs(script: BriefScript): LineBrief[] {
  const entries = [...(script.entries ?? [])].sort((a, b) => b.rank - a.rank);
  const titles = entries.map((e) => e.game_title);
  const out: LineBrief[] = [];
  const loose = (segment: number, text: string) =>
    sentencesOf(text).forEach((sentence, k) => {
      const games = gamesNamed(sentence, titles);
      out.push({
        segment,
        sentence: k,
        text: sentence,
        ...(games[0] ? { game: games[0] } : {}),
        games,
        show: games[0] ? `${games[0]}: ${sentence}` : sentence,
        keywords: games.slice(0, 2),
        kind:
          games.length >= 2
            ? "comparison"
            : games.length
              ? "moment"
              : "generic",
      });
    });
  loose(0, script.hook);
  script.beats.forEach((beat, i) => {
    const entry = entries[i];
    if (!entry) return loose(i + 1, beat.narration);
    const own = entry.game_title;
    sentencesOf(beat.narration).forEach((sentence, k) => {
      const m = entry.moments?.[k];
      const games = lineGames(own, sentence, m, titles);
      const show = m?.show?.trim() || sentence;
      out.push({
        segment: i + 1,
        entry: i,
        sentence: k,
        text: sentence,
        game: games[0],
        games,
        show,
        keywords: [
          ...new Set([
            games[0]!,
            ...(m?.keywords ?? []).filter((x) => x !== m?.person),
          ]),
        ].slice(0, 4),
        kind: briefKind(m, games),
      });
    });
  });
  const tail = script.beats.length + 1;
  if (script.pulse_take?.narration) loose(tail, script.pulse_take.narration);
  if (script.loop_line) loose(tail + 1, script.loop_line);
  return out;
}

/** Words that point at a game without naming it ("that one", "its sequel"): the writer must say the title instead. */
const UNNAMED_GAME =
  /\b(the other one|the former|the latter|its (?:predecessor|sequel|prequel|follow-up)|the (?:sequel|prequel|follow-up)|that game|the other game)\b/i;
/**
 * "That one" opening a sentence points back at the thing just named, in a ranking usually a game ("That one is a 2011
 * sandbox"); inside a sentence it is as often a boss or a level ("This one took me an hour"), so only the opening counts.
 */
const THAT_ONE_OPENING = /^(?:and |but |so )?(that one)\b/i;

/**
 * Sentences of an entry that point at a game without naming any (pure): each comes back as a problem for the writer's
 * revision ("Name the game ..."), so a line about another game always says which, and its picture can show it.
 */
export function unnamedGameProblems(
  narration: string,
  titles: readonly string[],
): string[] {
  return sentencesOf(narration).flatMap((s) => {
    const m = s.match(UNNAMED_GAME) ?? s.match(THAT_ONE_OPENING);
    if (!m) return [];
    if (gamesNamed(s, titles).length) return [];
    return [
      `"${s}" says "${m[1]}" without naming the game: say the game's title in that sentence, so the picture can show it.`,
    ];
  });
}

/**
 * A chapter's footage targets split by the game each line is about (pure; LONG_LINE_GAMES): the entry's own, and per
 * other game its lines with that game's title leading the search words, so the gather asks that game for them.
 */
export function splitByLineGame<T extends { game?: string; keywords: string[] }>(
  targets: readonly T[],
  own: string,
): { own: T[]; others: Map<string, T[]> } {
  const others = new Map<string, T[]>();
  const mine: T[] = [];
  for (const t of targets) {
    if (!t.game || sameGame(t.game, own)) {
      mine.push(t);
      continue;
    }
    const keywords = [t.game, ...t.keywords.filter((k) => !sameGame(k, own) && !sameGame(k, t.game!))].slice(0, 4);
    // A retrospective's act span belongs to the entry's own game's index: meaningless in another game's.
    const { within: _within, ...rest } = t as T & { within?: unknown };
    others.set(t.game, [...(others.get(t.game) ?? []), { ...(rest as T), keywords }]);
  }
  return { own: mine, others };
}

// Credits the writer was never given (CREDIT_SCRUB, default on). The fact check drops a Short whose narration credits
// an outlet or document that is not among its sources ("GameSpot's 2021 coverage says...", "Bethesda's update notes
// say...", "GameSpot's review said..."): on 12-14 Nov 2026 that was most of the fact-check failures. Two fixes:
//   - CREDIT_RULE goes to every Short writer, not only when the Fact Vault had facts for the game (the rule lived in the
//     vault's brief, and a game the vault knew nothing about got no rule at all);
//   - scrubCredits takes such a credit off before the fact check runs: the fact stays, the invented credit goes.

/** The writer's rule, word for word as the Fact Vault's brief carries it (src/factvault/vault.ts). */
export const CREDIT_RULE = `Credit rule: name only sources you were actually given (the facts above and the story's own sources). Never credit a guide, walkthrough, manual, wiki, panel, update notes or an outlet you were not given; say the fact plainly instead. In our fact checks, invented credits like these are a common reason a video is dropped.`;

export function creditScrubOn(): boolean {
  return process.env.CREDIT_SCRUB !== "off";
}

/** Outlets a writer reaches for from memory. A credit to one is kept only when it is among the story's sources. */
export const OUTLETS = [
  "IGN",
  "GameSpot",
  "Eurogamer",
  "Kotaku",
  "Polygon",
  "PC Gamer",
  "Digital Foundry",
  "The Verge",
  "Verge",
  "Bloomberg",
  "VGC",
  "Video Games Chronicle",
  "GamesRadar",
  "GamesRadar+",
  "Edge",
  "Famitsu",
  "Game Informer",
  "Insider Gaming",
  "Push Square",
  "Nintendo Life",
  "Pure Xbox",
  "Rock Paper Shotgun",
  "Destructoid",
  "Metacritic",
  "OpenCritic",
  "Gamesindustry.biz",
  "GamesIndustry.biz",
  "Variety",
  "Forbes",
  "The Guardian",
  "Guardian",
  "Reuters",
  "Axios",
  "Wired",
  "Ars Technica",
  "USA Today",
  "Windows Central",
  "Gematsu",
  "Siliconera",
  "VentureBeat",
  "Game Rant",
  "Screen Rant",
  "TheGamer",
  "Dexerto",
  "Gamesradar",
  "Electronic Gaming Monthly",
  "EGM",
  "Official PlayStation Magazine",
  "Official Xbox Magazine",
  "Nintendo Power",
];

/** The documents a credit names ("X's update notes", "X's 2021 coverage"). */
const DOC =
  "(?:review|reviews|coverage|report|reporting|article|preview|interview|feature|piece|retrospective|update notes|patch notes|release notes|notes|guide|walkthrough|manual|wiki|panel|documentary|video|investigation|analysis|breakdown|post|blog post|blog|write-up|story)";
const SAY =
  "(?:said|says|say|notes|noted|note|reported|reports|wrote|writes|put it|puts it|called it|calls it|claims|claimed|found|finds|revealed|reveals|confirmed|confirms|explained|explains|described|describes|added|adds|states|stated|argued|argues|pointed out|points out)";
const NAME = "[A-Z][\\w.+&]*(?:[ -](?:[A-Z][\\w.+&]*|of|the))*";

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "");

/** True when `name` is one of the sources the writer was given (pure). */
export function creditAllowed(name: string, allowed: string[]): boolean {
  const n = norm(name.replace(/^the\s+/i, ""));
  if (!n) return true;
  return allowed.some((a) => {
    const m = norm(a.replace(/^the\s+/i, ""));
    return m.length > 1 && (m.includes(n) || (n.length > 3 && n.includes(m)));
  });
}

const isOutlet = (name: string) =>
  OUTLETS.some((o) => norm(o) === norm(name.replace(/^the\s+/i, "")));

const capitalise = (t: string) =>
  t.replace(
    /(^|[.!?]["”’]?\s+)([a-z])/g,
    (_, a: string, b: string) => `${a}${b.toUpperCase()}`,
  );

export interface Scrubbed {
  text: string;
  removed: string[];
}

/**
 * Takes off every credit to an outlet or document the writer was not given (pure). "GameSpot's 2021 coverage of the
 * documentary says executives doubted..." becomes "Executives doubted..."; "According to IGN, X" becomes "X";
 * "Bethesda's update notes say the patch..." becomes "The patch...". A credit to a given source stays as it is.
 * `allowed` is the story's own sources (their outlet names) and the Fact Vault's brief.
 */
export function scrubCredits(text: string, allowed: string[]): Scrubbed {
  const removed: string[] = [];
  let t = text;
  // "X's [up to 8 words] DOC [of/on/about ...] says (that)": any named owner of a document.
  const docCredit = new RegExp(
    `(^|[.!?]["”’]?\\s+|,\\s*|\\b(?:and|but|so)\\s+)(?:[Aa]s\\s+)?(${NAME})['’]s\\s+((?:[\\w-]+\\s+){0,8}?${DOC})(?:\\s+(?:of|on|about|for)\\s+[^,.;!?]{1,70}?)?\\s+${SAY}(?:\\s+that)?,?\\s+`,
    "g",
  );
  t = t.replace(docCredit, (all, lead: string, name: string) => {
    if (creditAllowed(name, allowed)) return all;
    removed.push(all.trim());
    return lead;
  });
  // "According to X('s DOC)," at a sentence's start, or ", according to X" inside it.
  t = t.replace(
    new RegExp(
      `(^|[.!?]["”’]?\\s+)[Aa]ccording to (${NAME})(?:['’]s\\s+(?:[\\w-]+\\s+){0,6}?${DOC})?,?\\s+`,
      "g",
    ),
    (all, lead: string, name: string) => {
      if (!isOutlet(name) && !/['’]s\s/.test(all)) return all;
      if (creditAllowed(name, allowed)) return all;
      removed.push(all.trim());
      return lead;
    },
  );
  t = t.replace(
    new RegExp(
      `,?\\s+according to (${NAME})(?:['’]s\\s+(?:[\\w-]+\\s+){0,6}?${DOC})?(?=[,.;!?])`,
      "g",
    ),
    (all, name: string) => {
      if (!isOutlet(name) && !/['’]s\s/.test(all)) return all;
      if (creditAllowed(name, allowed)) return all;
      removed.push(all.trim());
      return "";
    },
  );
  // "IGN reported that X" / "As Kotaku noted, X": outlets only (a studio saying something is its own news).
  t = t.replace(
    new RegExp(
      `(^|[.!?]["”’]?\\s+)(?:[Aa]s\\s+)?(${NAME})\\s+${SAY}(?:\\s+that)?,?\\s+`,
      "g",
    ),
    (all, lead: string, name: string) => {
      if (!isOutlet(name) || creditAllowed(name, allowed)) return all;
      removed.push(all.trim());
      return lead;
    },
  );
  // ", in IGN's review," / "in GameSpot's 2021 coverage": the aside goes.
  t = t.replace(
    new RegExp(
      `,?\\s+in (${NAME})['’]s\\s+(?:[\\w-]+\\s+){0,5}?${DOC}(?=[,.;!?])`,
      "g",
    ),
    (all, name: string) => {
      if (creditAllowed(name, allowed)) return all;
      removed.push(all.trim());
      return "";
    },
  );
  if (!removed.length) return { text, removed };
  t = t.replace(/\s{2,}/g, " ").replace(/\s+([,.;!?])/g, "$1");
  return { text: capitalise(t.trim()), removed };
}

/** The names a Short's writer was given: its sources' outlets and the Fact Vault's brief (pure). */
export function givenSources(o: {
  outlets: Array<string | undefined>;
  vault?: string;
  extra?: string[];
}): string[] {
  return [
    ...o.outlets.filter((x): x is string => !!x),
    ...(o.extra ?? []),
    ...(o.vault ? [o.vault] : []),
  ];
}

/** Every spoken line of a Short scrubbed; returns the new script and what was taken off. */
export function scrubScriptCredits<
  S extends {
    hook: string;
    beats: Array<{ narration: string }>;
    pulse_take: { narration: string };
    loop_line: string;
  },
>(script: S, allowed: string[]): { script: S; removed: string[] } {
  const removed: string[] = [];
  const fix = (t: string) => {
    const r = scrubCredits(t, allowed);
    removed.push(...r.removed);
    return r.text;
  };
  const out = {
    ...script,
    hook: fix(script.hook),
    beats: script.beats.map((b) => ({ ...b, narration: fix(b.narration) })),
    pulse_take: {
      ...script.pulse_take,
      narration: fix(script.pulse_take.narration),
    },
    loop_line: fix(script.loop_line),
  };
  return removed.length ? { script: out, removed } : { script, removed };
}

// DESC_SOURCES_SCRUB (10 Dec 2026): the description's own "Sources:" line. The narration's invented credits come off
// above, but the description's source list went to the fact check as the writer wrote it, and a publisher named only
// in the background notes ("Take-Two Interactive" on 4 Dec, "Rockstar Games" on 9 Dec) failed both checks and dropped
// two Why Shorts. The line keeps only names that are among the story's sources; the facts in the video stay.

/** The outlets a Fact Vault brief tags its facts with ("[IGN, review: https://...]") (pure). */
export function vaultOutlets(brief?: string): string[] {
  if (!brief) return [];
  const out = new Set<string>();
  for (const m of brief.matchAll(/\[([^,\]\n]{1,60}), [^:\]\n]{1,40}: https?:\/\//g)) {
    const name = m[1]!.trim();
    if (name && name.toLowerCase() !== "source") out.add(name);
  }
  return [...out];
}

/** A web address's host without "www." ("www.nintendolife.com" is nintendolife.com); never the path (pure). */
export function hostOf(url: string | undefined): string | undefined {
  if (!url) return undefined;
  try {
    return new URL(url).hostname.replace(/^www\./i, "") || undefined;
  } catch {
    return undefined;
  }
}

/**
 * The names a description's source line may keep (pure): the story items' outlets and hosts, the articles' outlets
 * and hosts, Steam when its store data was used, and the Fact Vault's tagged outlets. Hosts, never whole addresses:
 * a path such as "/take-two-earnings" would let a name back in through the match.
 */
export function sourceLineGiven(o: {
  items: Array<{ source?: string; url?: string }>;
  articles: Array<{ via?: string; url?: string }>;
  steam: boolean;
  vaultBrief?: string;
}): string[] {
  return givenSources({
    outlets: [
      ...o.items.flatMap((i) => [i.source, hostOf(i.url)]),
      ...o.articles.flatMap((a) => [a.via, hostOf(a.url)]),
      o.steam ? "Steam" : undefined,
    ],
    extra: vaultOutlets(o.vaultBrief),
  });
}

/** A source-list entry's outlet: the words before a possessive ("IGN's PS4 review" is IGN). */
const entryName = (entry: string) =>
  entry
    .replace(/['’]s\b[\s\S]*$/, "")
    .replace(/^the\s+/i, "")
    .trim();

/** An entry that names nobody: a date, a year, a figure ("12 March 2013", "2024", "p. 4"). */
const notAName = (entry: string) =>
  /^\d/.test(entry) ||
  !/[A-Za-z]{2,}/.test(entry) ||
  /^(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+\d{1,2}(?:st|nd|rd|th)?,?(?:\s+\d{4})?|p{1,2}\.\s*\d+)$/i.test(entry);

/** The entries of a "Sources:" list: split on commas, semicolons and slashes, and the last "X and Y" pair. */
function sourceEntries(list: string): string[] {
  const parts = list
    .split(/\s*[,;]\s*|\s+\/\s+/)
    .map((p) => p.trim().replace(/^(?:and|&)\s+/i, ""))
    .filter(Boolean);
  const out: string[] = [];
  for (const p of parts) {
    // "GameSpot and Eurogamer" (no serial comma) is two outlets; "IGN's PS4 and PC reviews" is one document.
    const and = /^(.+?)\s+(?:and|&)\s+(.+)$/.exec(p);
    if (and && !/['’]s\b/.test(and[1]!) && /^[A-Z0-9]/.test(and[2]!)) out.push(and[1]!.trim(), and[2]!.trim());
    else out.push(p);
  }
  return out;
}

/** Whether an entry stays: Pulse, a date or figure, or an outlet among the given (judged on its name or the whole entry). */
function entryKept(entry: string, given: string[]): boolean {
  if (notAName(entry) || /\bpulse\b/i.test(entry)) return true;
  const name = entryName(entry);
  if (!/[A-Za-z0-9]/.test(name)) return true;
  if (creditAllowed(name, given) || creditAllowed(entry, given)) return true;
  // A site's own section under its host ("Rockstar Newswire" on rockstargames.com): the name's first word starts the host.
  const first = norm(name.split(/[\s-]+/)[0] ?? "");
  return (
    first.length >= 4 &&
    given.some((g) => /^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(g) && norm(g.replace(/\.[a-z]{2,}(?:\.[a-z]{2})?$/i, "")).startsWith(first))
  );
}

/**
 * Every "Sources:" (or "Source:") line of a description keeps only the entries whose outlet is among `given` (pure),
 * the list on the same line or as "- X" bullets under a bare heading. Pulse itself always stays. A line or heading
 * left empty goes. With nothing given the text is left alone: a list cannot be judged against nothing.
 */
export function scrubSourceLine(text: string, given: string[]): Scrubbed {
  if (!text || !given.length) return { text, removed: [] };
  const removed: string[] = [];
  const lines = text.split("\n");
  const out: string[] = [];
  for (let k = 0; k < lines.length; k++) {
    const raw = lines[k]!;
    const cr = raw.endsWith("\r") ? "\r" : "";
    const line = raw.slice(0, raw.length - cr.length).trimEnd();
    const m = /^(\s*)(sources?)\s*:(.*)$/i.exec(line);
    if (!m) {
      out.push(raw);
      continue;
    }
    // Whitespace runs folded first: the list's patterns stay linear on a padded line.
    const rest = m[3]!.replace(/\s+/g, " ").trim();
    if (!rest) {
      // A bare heading: its "- X" bullet lines are the list.
      const bullets: number[] = [];
      for (let j = k + 1; j < lines.length && /^\s*[-*•]\s+\S/.test(lines[j]!); j++) bullets.push(j);
      const keep = bullets.filter((j) => {
        const e = lines[j]!.replace(/\r$/, "").replace(/^\s*[-*•]\s+/, "").trim().replace(/[.!]$/, "");
        if (entryKept(e, given)) return true;
        removed.push(e);
        return false;
      });
      if (bullets.length && keep.length) out.push(raw, ...keep.map((j) => lines[j]!));
      else if (!bullets.length) out.push(raw);
      k += bullets.length;
      continue;
    }
    const end = /[.!]$/.test(rest) ? rest.slice(-1) : "";
    const entries = sourceEntries(end ? rest.slice(0, -1) : rest);
    const kept = entries.filter((e) => {
      if (entryKept(e, given)) return true;
      removed.push(e);
      return false;
    });
    if (kept.length === entries.length) {
      out.push(raw);
      continue;
    }
    if (!kept.length) continue;
    const label = kept.length === 1 ? m[2]!.replace(/s$/i, "") : m[2]!;
    out.push(`${m[1]}${label}: ${kept.join(", ")}${end}${cr}`);
  }
  if (!removed.length) return { text, removed };
  return { text: out.join("\n"), removed };
}

/** A script with its description's source line scrubbed; an untouched script comes back as it was (pure). */
export function scrubScriptSourceLine<S extends { youtube: { description: string } }>(
  script: S,
  given: string[],
): { script: S; removed: string[] } {
  const r = scrubSourceLine(script.youtube?.description ?? "", given);
  return r.removed.length
    ? { script: { ...script, youtube: { ...script.youtube, description: r.text } }, removed: r.removed }
    : { script, removed: [] };
}

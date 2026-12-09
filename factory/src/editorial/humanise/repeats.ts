// The repeat guard (REPEAT_GUARD, queue item 125, frontier check 9 Dec 2026). The blind judges' notes on Pulse's Shorts
// are mostly repetition a count can catch: the same sentence twice (the Blue Shift Short opened with its line twice), a
// phrase of three content words said again far apart ("best-selling game", the price twice), and one name said over and
// over in 150 words ("Half-Life 2", "September"). The near-repeat rule only looks 15 words back, so these got through.
//
// A sentence said twice is a fault on every arm: the later copy is dropped when its line keeps another sentence,
// otherwise the writer is told. The phrase and name findings carry a note for the writer only on the guard's arm ("note");
// the other arm ("count") is measured and logged so it has a baseline.
//
// Pure: no I/O, no model calls.

import { createHash } from "node:crypto";
import type { Finding, RuleContext, RuleOutput } from "./rules.ts";
import {
  capitalise,
  maskQuotes,
  sentences,
  stem,
  unmaskQuotes,
  wordsOf,
} from "./text.ts";

export type RepeatGuard = "count" | "note";

/** Which arm of the REPEAT_GUARD split an episode is in (pure); off below a share above 0. */
export function repeatGuardArm(
  episodeId: string,
  share: number,
): RepeatGuard | undefined {
  if (!(share > 0)) return undefined;
  if (share >= 1) return "note";
  const n = createHash("sha1")
    .update(`repeat-guard:${episodeId}`)
    .digest()
    .readUInt16BE(0);
  return n / 65536 < share ? "note" : "count";
}

// Words that carry no content of their own: a repeated "it's going to be the" is just English.
const STOP = new Set(
  "a an the and or but so if of to in on at by for from with as is are was were be been being it its it's this that these those there there's here they them their you your you're we our i i'm i'd i'll my me he she his her him not no yes do does did done have has had will would can could should may might must just also still then than now when what which who whom whose why how all any some more most much many very really only even about into over out up down off again too one get got gets that's what's isn't doesn't don't won't can't didn't wasn't aren't because since while though after before like well way going gonna make made want wants".split(
    " ",
  ),
);

const norm = (w: string) =>
  w
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/^[^a-z0-9$£€]+|[^a-z0-9%]+$/g, "");

/** A sentence as plain lower-case words, for the duplicate test. */
const plain = (s: string) => wordsOf(s).map(norm).filter(Boolean).join(" ");

/** Content words of a sentence in order, stemmed, with whether each was capitalised mid-sentence. */
function contentWords(s: string): Array<{ key: string; cap: boolean }> {
  const ws = wordsOf(s);
  const out: Array<{ key: string; cap: boolean }> = [];
  ws.forEach((raw, i) => {
    const w = norm(raw);
    if (!w || STOP.has(w)) return;
    if (w.length < 3 && !/\d/.test(w)) return;
    out.push({
      key: /\d/.test(w) ? w : stem(w),
      // A figure inside a name ("Persona 4 Golden", "GTA 5") is part of the name.
      cap:
        /^["“']?[A-Z]/.test(raw) ||
        (/^\d+$/.test(w) && /^["“']?[A-Z]/.test(ws[i - 1] ?? "")),
    });
  });
  return out;
}

/** Names said in a sentence: runs of capitalised words, the sentence's first word only when it starts a run of two. */
function namesIn(s: string): string[] {
  const ws = wordsOf(s);
  const out: string[] = [];
  let run: string[] = [];
  const flush = (startedAtZero: boolean) => {
    if (run.length && (!startedAtZero || run.length > 1))
      out.push(run.join(" "));
    run = [];
  };
  let runStart = -1;
  ws.forEach((raw, i) => {
    const bare = raw.replace(/^["“'‘(]+|[,.;:!?"”'’)]+$/g, "");
    const isCap =
      /^[A-Z][\w'’:-]*$/.test(bare) &&
      !/^(?:I|I'm|I'd|I'll|I've|A|An|The|And|But|So|It|It's|That|This|There|Then|Now|You|Your|We|They|He|She|If|When|What|Why|How|Here|Just|Not|No|Yes|Even|Still|Plus|Also|Or)$/.test(
        bare,
      );
    const isNum = /^\d[\w.]*$/.test(bare) && run.length > 0;
    if (isCap || isNum) {
      if (!run.length) runStart = i;
      run.push(bare.replace(/['’]s$/, ""));
    } else flush(runStart === 0);
    // A comma or stop ends a name.
    if (/[,.;:!?]["”']?$/.test(raw)) flush(runStart === 0);
  });
  flush(runStart === 0);
  return out;
}

/**
 * The repeat guard over a script's spoken segments (pure). Off (no findings, no change) unless `guard` is set.
 * Short scripts only count names; a long video says its subject's name by design.
 */
export function repeats(
  segments: string[],
  ctx: RuleContext & { guard?: RepeatGuard },
): RuleOutput {
  if (!ctx.guard) return { segments, findings: [] };
  const findings: Finding[] = [];
  const note = ctx.guard === "note";
  const flat: Array<{ seg: number; text: string }> = [];
  const masked = segments.map((s) => maskQuotes(s));
  masked.forEach((m, seg) =>
    sentences(m.text).forEach((text) => flat.push({ seg, text })),
  );

  // 1. A sentence said twice (same words, punctuation aside). A fault on both arms.
  const drop = new Set<number>();
  const dup = new Set<number>();
  const seen = new Map<string, number>();
  flat.forEach((f, i) => {
    const p = plain(f.text);
    if (wordsOf(p).length < 4) return;
    const first = seen.get(p);
    if (first === undefined) {
      seen.set(p, i);
      return;
    }
    dup.add(i);
    const sameSeg = flat.filter((x) => x.seg === f.seg).length;
    const last = f.seg === segments.length - 1;
    const droppable = ctx.fix && !ctx.locked?.[f.seg] && sameSeg > 1 && !last;
    findings.push({
      rule: "repetition.sentence",
      text: `"${f.text.slice(0, 60)}" said twice`,
      ...(droppable
        ? {}
        : {
            note: `The sentence "${f.text}" is said twice; say it once and use the second place for something new.`,
          }),
    });
    if (droppable) drop.add(i);
  });

  // 2. A phrase of three content words said again in a later sentence (names aside: the naming rule has those).
  const phraseAt = new Map<string, number>();
  const phrasePairs = new Set<string>();
  flat.forEach((f, i) => {
    if (dup.has(i)) return;
    const cw = contentWords(f.text);
    for (let k = 0; k + 3 <= cw.length; k++) {
      const tri = cw.slice(k, k + 3);
      if (tri.every((t) => t.cap)) continue;
      const key = tri.map((t) => t.key).join(" ");
      const at = phraseAt.get(key);
      if (at === undefined) {
        phraseAt.set(key, i);
        continue;
      }
      if (at === i || dup.has(i)) continue;
      const pair = `${at}:${i}`;
      if (phrasePairs.has(pair)) continue;
      phrasePairs.add(pair);
      const words = wordsOf(f.text);
      findings.push({
        rule: "repetition.phrase",
        text: `"${key}" said again`,
        ...(note
          ? {
              note: `"${f.text.slice(0, 70)}${words.length > 12 ? "..." : ""}" says again what "${flat[at]!.text.slice(0, 50)}..." already said (${key}); give the second one a new fact or cut it.`,
            }
          : {}),
      });
    }
  });

  // 3. One name said three times or more in a Short.
  if (ctx.format === "short") {
    const count = new Map<string, { n: number; shown: string }>();
    flat.forEach((f) =>
      namesIn(f.text).forEach((n) => {
        const k = n.toLowerCase();
        const c = count.get(k) ?? { n: 0, shown: n };
        c.n++;
        count.set(k, c);
      }),
    );
    for (const { n, shown } of count.values())
      if (n >= 3)
        findings.push({
          rule: "repetition.name",
          text: `"${shown}" ${n} times`,
          ...(note
            ? {
                note: `"${shown}" is said ${n} times; after the first, use "it", "the game", the studio or the fan name, as a person would.`,
              }
            : {}),
        });
  }

  if (!drop.size) return { segments, findings };
  let k = 0;
  const out = segments.map((s, seg) => {
    const ss = sentences(masked[seg]!.text);
    const keep = ss.filter(() => !drop.has(k++));
    return keep.length === ss.length
      ? s
      : unmaskQuotes(capitalise(keep.join(" ")), masked[seg]!.quotes);
  });
  return { segments: out, findings };
}

// The last thing tried before a long ranking is lost to its fact-check (3 Dec 2026). Five of the week's rankings, each
// about two hours of writing, were thrown away over one to four lines the deterministic repair (src/longrepair.ts) could
// not place: a quote over two sentences, a line the next one leans on, a line in an entry's last three. Here the writer
// rewords those lines only, on its own draft, adding nothing; the caller fact-checks the result again and ships it only
// on a clean pass.
import type { Llm } from "./editorial/llm.ts";
import { EditsSchema, applyEdits } from "./editorial/revise.ts";
import { sentencesOf, type LongformScript } from "./editorial/longform.ts";
import { RANK_LINE, parseBlocker } from "./factrepair.ts";
import { cardCarries } from "./longrepair.ts";
import { errorMessage, log } from "./lib/util.ts";

export const MEND_ROUNDS = 3;
/** More lines than this wrong and the draft is not worth mending line by line. */
export const MEND_MAX_BLOCKERS = 10;

const SYSTEM = `You correct a finished script for a narrated games ranking. A fact-checker blocked a few lines. Return edits that fix exactly those lines: "find" is a passage copied character for character from the script, long enough to appear only once; "replace" is what goes there.
- Never add a fact, a figure, a name or a date. The only new value allowed is one the checker's own note gives as correct.
- Prefer, in this order: correct it with the value in the note; narrow it to what the note says is supported; make it plainly the narrator's own opinion when it is a judgement ("for me", "I think"); take the claim out and keep the rest of the line.
- Keep each sentence one sentence, in the same voice and about the same length. Only when nothing is left to say, replace the sentence with an empty string, and make sure the next line still makes sense.
- Fix the same claim everywhere it appears: narration, cards, title and description. An edit to a card keeps it a short card; an empty string clears it.
- Never touch a game's title, its rank, the line that announces its rank, or any line the checker did not name, except the words needed to keep the next line making sense.
- British English, no em dashes, no serial comma.`;

/** What the model sees of the draft: every string a viewer hears or reads, and nothing else. */
const view = (d: LongformScript) => ({
  title: d.youtube.title,
  description: d.youtube.description,
  intro: d.intro.narration,
  entries: d.entries.map((e) => ({
    game: e.game_title,
    narration: e.narration,
    cards: e.moments
      .filter((m) => m.graphic.kind !== "none")
      .map((m) =>
        [m.graphic.primary, m.graphic.secondary, ...m.graphic.items].filter(
          Boolean,
        ),
      ),
  })),
  outro: d.outro.narration,
});

const NONE = { kind: "none", primary: "", secondary: "", items: [] } as const;
const figures = (t: string) =>
  new Set(
    (t.match(/\d[\d,.]*/g) ?? []).map((x) =>
      x.replace(/[,.]+$/, "").replace(/,/g, ""),
    ),
  );
const tidy = (t: string) =>
  t
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\s+([.,!?])/g, "$1")
    .trim();

/**
 * An entry's moments after its narration was edited: one per sentence again. A sentence that stands keeps its own; a
 * reworded one keeps the moment it stood on, without a card that says what the sentence no longer does. Pure.
 */
export function realignMoments<
  M extends LongformScript["entries"][number]["moments"][number],
>(before: string, after: string, moments: readonly M[], game: string): M[] {
  const was = sentencesOf(before);
  const now = sentencesOf(after);
  if (moments.length !== was.length) return [...moments];
  const out: M[] = [];
  let from = 0;
  now.forEach((s, n) => {
    const same = was.indexOf(s, from);
    if (same >= 0) {
      out.push(moments[same]!);
      from = same + 1;
      return;
    }
    // Reworded: it stands on the lost sentence it shares most words with, before the next one kept.
    const next =
      now
        .slice(n + 1)
        .map((x) => was.indexOf(x, from))
        .find((i) => i >= 0) ?? was.length;
    if (from < next) {
      const words = new Set(s.toLowerCase().match(/[a-z0-9']+/g) ?? []);
      const shared = (i: number) =>
        (was[i]!.toLowerCase().match(/[a-z0-9']+/g) ?? []).filter((w) =>
          words.has(w),
        ).length;
      // As many lost sentences must stay free as reworded ones still to place.
      const toPlace = now
        .slice(n + 1)
        .findIndex((x) => was.indexOf(x, from) >= 0);
      const after = toPlace < 0 ? now.length - n - 1 : toPlace;
      const last = Math.max(from, next - 1 - after);
      for (let i = from + 1, best = shared(from); i <= last; i++)
        if (shared(i) > best) {
          best = shared(i);
          from = i;
        }
      const m = moments[from]!;
      const g = m.graphic;
      const card = [g.primary, g.secondary, ...g.items].join(" ");
      const said = figures(s);
      const stale =
        g.kind !== "none" &&
        ([...figures(card)].some((f) => !said.has(f)) ||
          (!cardCarries(g, s) && cardCarries(g, was[from]!)));
      out.push({
        ...m,
        ...(stale ? { graphic: { ...g, ...NONE, items: [] } } : {}),
        ...(m.emphasis && !s.includes(m.emphasis) ? { emphasis: "" } : {}),
      });
      from++;
      return;
    }
    const near = moments[Math.max(0, Math.min(from, moments.length) - 1)]!;
    out.push({
      ...near,
      show: `${game}: ${s}`.slice(0, 120),
      keywords: [game],
      graphic: { ...near.graphic, ...NONE, items: [] },
      emphasis: "",
      person: "",
    });
  });
  return out;
}

/** The edited draft made whole again, or undefined when the edits broke something a mend may never touch. Pure. */
export function settleMend(
  before: LongformScript,
  edited: LongformScript,
  /** The checker blocked the title itself: the one case it may change. */
  titleBlocked = false,
): LongformScript | undefined {
  if (edited.entries.length !== before.entries.length) return undefined;
  const entries = edited.entries.map((e, i) => {
    const b = before.entries[i]!;
    const narration = tidy(e.narration);
    // A game's own name, its rank and its year are the list itself; an edit that landed there is put back.
    const moments = realignMoments(
      b.narration,
      narration,
      e.moments.map((m) => ({
        ...m,
        graphic:
          !tidy(m.graphic.primary) &&
          m.graphic.kind !== "none" &&
          !m.graphic.items.length
            ? { ...m.graphic, ...NONE, items: [] }
            : m.graphic,
      })),
      b.game_title,
    );
    return { ...b, narration, moments };
  });
  // Only what is spoken, the cards, the title and the description can change; everything else is the draft's own.
  const out: LongformScript = {
    ...before,
    intro: { ...before.intro, narration: tidy(edited.intro.narration) },
    entries,
    outro: { ...before.outro, narration: tidy(edited.outro.narration) },
    youtube: {
      ...before.youtube,
      title:
        (titleBlocked && tidy(edited.youtube.title)) || before.youtube.title,
      description: edited.youtube.description.trim(),
    },
  };
  // The line that announces a place stays word for word.
  const announces = (t: string) =>
    sentencesOf(tidy(t)).filter((x) => RANK_LINE.test(x));
  if (
    out.entries.some(
      (e, i) =>
        announces(before.entries[i]!.narration).slice(0, 1).join() !==
        announces(e.narration).slice(0, 1).join(),
    )
  )
    return undefined;
  if (
    out.entries.some(
      (e) =>
        sentencesOf(e.narration).length < 3 ||
        e.moments.length !== sentencesOf(e.narration).length,
    )
  )
    return undefined;
  if (!out.intro.narration || !out.outro.narration) return undefined;
  return out;
}

/** One round: the writer's edits for these blockers, applied and made whole. Undefined when none could be. */
export async function mendLongDraft(
  llm: Llm,
  draft: LongformScript,
  blockers: readonly string[],
): Promise<LongformScript | undefined> {
  if (!blockers.length || blockers.length > MEND_MAX_BLOCKERS) return undefined;
  try {
    const r = await llm.structured({
      site: "longform.write",
      system: SYSTEM,
      content: `THE SCRIPT (JSON):\n${JSON.stringify(view(draft), null, 1)}\n\nTHE CHECKER BLOCKED THESE LINES:\n${blockers.map((b) => `- ${b}`).join("\n")}`,
      schema: EditsSchema,
      effort: "medium",
      maxTokens: 6000,
    });
    // An edit that names no text of the script is left out; the check afterwards says what is still wrong.
    // One after another: an edit another has already swallowed is skipped, and the rest still land.
    let edited = draft;
    let landed = 0;
    for (const e of r.edits ?? []) {
      if (e.find.trim().split(/\s+/).length < 2) continue;
      const next = applyEdits(edited, [e]);
      if (!next) continue;
      edited = next;
      landed++;
    }
    if (!landed) return undefined;
    const title = draft.youtube.title.toLowerCase();
    return settleMend(
      draft,
      edited,
      blockers.some(
        (b) =>
          /\btitle\b/i.test(b) ||
          (parseBlocker(b)?.quote.toLowerCase() ?? "").includes(title),
      ),
    );
  } catch (err) {
    log("warn", "long fact mend failed", { error: errorMessage(err) });
    return undefined;
  }
}

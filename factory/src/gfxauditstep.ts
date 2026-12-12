// The render steps' calls into the graphics audit (src/qa/gfxaudit.ts), kept out of src/pipeline.ts so the steps'
// edits stay a few lines. GRAPHICS_AUDIT=report measures and logs; =fix also applies the fixes the renderer reads
// (cards moved or held through visual.span, trimmed or dropped, word moments and shelf strips dropped, fillers that
// cut a card taken off) and fails the render only for a wrong graphic it cannot drop. Every fix is its own
// `graphics_fix` event and the audit's totals a `graphics_audit` event, which the alert digest sums each morning.
// GRAPHICS_FRAME_CHECK adds the after-render half: each card's settled frame goes to the picture checker for text
// that is cut off, overlapping or unreadable, and a faulted card is dropped from the retry's plan.

import type { Services } from "./pipeline.ts";
import { logEvent } from "./episodes.ts";
import type { Db } from "./db.ts";
import type { RenderPlan } from "./render/plan.ts";
import type { Segment } from "./render/timeline.ts";
import { FatalError, log } from "./lib/util.ts";
import {
  auditLongGraphics,
  auditShortGraphics,
  fixShortGraphics,
  graphicsDigestLine,
  gfxSummary,
  readNeed,
  READ_PER_WORD_MIN,
  shortElements,
  type ShortGfxInput,
} from "./qa/gfxaudit.ts";
import { framesNamed } from "./qa/vision.ts";
import { explainerAt, shortExplainer } from "./render/components/explainers/ground.ts";
import { explainerSettleFrame } from "./render/components/explainers/types.ts";
import { HOUSE } from "./render/shortcraft.ts";
import { FRAMES } from "./render/motion.ts";

/** What the Short's render goes on with: the audited segments, stamps, shelf and craft. */
export interface ShortGateOut {
  segments: Segment[];
  stamps: ShortGfxInput["stamps"];
  shelf: RenderPlan["shelf"];
  craft: RenderPlan["craft"];
  summary: string;
}

/**
 * The gate on a Short, before its render. `muted`: cards the frame check faulted on an earlier render (keys
 * "card3"), dropped first. Throws a FatalError in fix mode when a wrong graphic is left.
 */
export async function graphicsGateShort(
  s: Pick<Services, "db" | "cfg">,
  episodeId: string,
  input: ShortGfxInput,
  muted: string[] = [],
): Promise<ShortGateOut | undefined> {
  const mode = s.cfg.graphicsAudit;
  if (mode === "off") return undefined;
  // The frame check's faults from the last render: those cards are not drawn again. A line's explainer draws in
  // its card's place (EXPLAINERS), so the faulted frame may be the explainer: it goes too, or the retry draws the same
  // fault again (26 Nov 2026: the Halo 3 "why" Short lost three times, its muted card left an explainer and no card).
  const segments = input.segments.map((g, i) => {
    if (!muted.includes(`card${i}`)) return g;
    const keepCard = g.kind === "take" || g.visual?.kind === "rank";
    if (keepCard && !g.explainer) return g;
    return {
      ...g,
      ...(keepCard ? {} : { visual: undefined }),
      explainer: undefined,
    };
  });
  for (const k of muted)
    await logEvent(s.db, episodeId, "graphics_fix", {
      key: k,
      action: "drop",
      detail: "the frame check found its text cut off or overlapping",
    });
  const start = { ...input, segments };
  if (mode === "report") {
    const audit = auditShortGraphics(start);
    await logEvent(s.db, episodeId, "graphics_audit", {
      mode,
      stats: audit.stats,
      findings: audit.findings.slice(0, 40),
      unreadableBefore: audit.stats.unreadable,
      unreadableAfter: audit.stats.unreadable,
      fixes: 0,
      dropped: 0,
      wrong: audit.stats.wrong,
    });
    return undefined;
  }
  const r = fixShortGraphics(start);
  const summary = gfxSummary(r);
  for (const f of r.fixes)
    await logEvent(s.db, episodeId, "graphics_fix", { ...f });
  const failed = r.wrong.length > 0;
  await logEvent(s.db, episodeId, "graphics_audit", {
    mode,
    summary,
    before: r.before.stats,
    after: r.after.stats,
    findings: r.before.findings.filter((f) => f.level !== "warn").slice(0, 40),
    unreadableBefore: r.before.stats.unreadable,
    unreadableAfter: r.after.stats.unreadable,
    fixes: r.fixes.length + muted.length,
    dropped: r.fixes.filter((f) => f.action === "drop").length + muted.length,
    wrong: r.wrong.length,
    failed,
  });
  log("info", "graphics audit", {
    episode: episodeId,
    summary,
  });
  if (failed)
    throw new FatalError(
      `graphics audit: ${r.wrong.map((w) => `${w.t} s ${w.key}: ${w.detail}`).join("; ")}`,
    );
  return {
    segments: r.segments,
    stamps: r.stamps,
    shelf: r.shelf,
    craft: r.craft,
    summary,
  };
}

/**
 * A long video's sentence graphics, before its render: report mode logs; fix mode also mutes the graphics that
 * would be gone in under half their reading time (a flash nobody can read) or show a wrong figure. Returns the keys
 * to mute (they join assets.quietMoments, which the renderer and the graphics check already read).
 */
export async function graphicsGateLong(
  s: Pick<Services, "db" | "cfg">,
  episodeId: string,
  input: Parameters<typeof auditLongGraphics>,
): Promise<string[]> {
  const mode = s.cfg.graphicsAudit;
  if (mode === "off") return [];
  const audit = auditLongGraphics(...input);
  const mute =
    mode === "fix"
      ? audit.elements
          .filter(
            (e) =>
              (e.shown > 0 &&
                e.shown < 0.5 * readNeed(e.words, READ_PER_WORD_MIN)) ||
              audit.findings.some(
                (f) => f.key === e.key && f.level === "wrong",
              ),
          )
          .map((e) => e.key)
      : [];
  for (const key of mute) {
    const why = audit.findings.find(
      (f) => f.key === key && (f.level === "wrong" || f.check === "reading"),
    );
    await logEvent(s.db, episodeId, "graphics_fix", {
      key,
      action: "drop",
      detail: why?.detail ?? "unreadable",
    });
  }
  await logEvent(s.db, episodeId, "graphics_audit", {
    mode,
    long: true,
    stats: audit.stats,
    findings: audit.findings.filter((f) => f.level !== "warn").slice(0, 60),
    unreadableBefore: audit.stats.unreadable,
    unreadableAfter: Math.max(0, audit.stats.unreadable - mute.length),
    fixes: mute.length,
    dropped: mute.length,
    wrong: audit.stats.wrong,
  });
  return mute;
}

/**
 * The frame (from a card's first frame) by which everything on it has landed, or 0 when a second in is enough.
 * The date card (cards/Timeline.tsx) brings its new date in 40 frames after it starts and its month pill at 58,
 * each with a spring; an explainer (explainers/*) brings each item in on the word that names it, so a versus
 * board's second side can land seconds in. Sampled a second in, the check saw "SEP 2003 / WAS" with no new date
 * and a VS with one side, and failed six Shorts in a week as "half drawn" (3 to 10 Dec 2026).
 */
export const TIMELINE_DRAWN_FRAMES = FRAMES.ruleLead + 54 + 12;
export function cardDrawnBy(
  input: Pick<ShortGfxInput, "segments" | "words" | "plan">,
  key: string,
  from: number,
  len: number,
): number {
  const m = /^card(\d+)$/.exec(key);
  const seg = m ? input.segments[Number(m[1])] : undefined;
  if (!seg) return 0;
  const i = Number(m![1]);
  const fps = input.plan.fps;
  // The line's frames as the renderer reads them (src/render/Short.tsx segmentStarts / segmentEnds).
  const line = {
    start: i === 0 ? 0 : Math.round(seg.start * fps),
    end:
      i === input.segments.length - 1
        ? input.plan.totalFrames
        : Math.round(input.segments[i + 1]!.start * fps),
  };
  // An explainer is drawn only when its window is long enough to read (Short.tsx explainerShown); otherwise the card is.
  if (seg.explainer?.items.length && shortExplainer(seg.explainer, input.words, line, fps)) {
    // The same words, measured from the board's first frame, that the renderer gives it (src/render/Short.tsx).
    const words = input.words
      .filter((w) => w.start >= from / fps - 0.05 && w.start < (from + len) / fps)
      .map((w) => ({ text: w.text, start: w.start - from / fps, end: w.end - from / fps }));
    const at = explainerAt(seg.explainer, words, fps, len);
    return at.length ? explainerSettleFrame(seg.explainer, at, len) : 0;
  }
  // The house date card only (cards/Timeline.tsx, drawn with both dates); a vertical look builds its own way.
  const look = input.plan.craft?.cards.find((c) => c.segment === i)?.look;
  if (look !== undefined && look !== HOUSE) return 0;
  const v = seg.visual;
  if (v?.kind === "timeline" && v.date_from && v.date_to) return TIMELINE_DRAWN_FRAMES;
  return 0;
}

/**
 * The frames the after-render check looks at: each card's settled moment (a second in, or its middle). With
 * `settle` (CARD_CHECK_SETTLE), a card that builds later than that is looked at once it has landed
 * (cardDrawnBy), never inside its exit fade.
 */
export function cardCheckTimes(
  input: ShortGfxInput,
  max = 6,
  opts: { settle?: boolean } = {},
): Array<{ key: string; t: number }> {
  const fps = input.plan.fps;
  return shortElements(input)
    .elements.filter(
      (e) =>
        (e.kind === "card" || e.kind === "take" || e.kind === "entry") &&
        e.to - e.from >= 12,
    )
    .map((e) => {
      const len = e.to - e.from;
      let at = Math.min(30, Math.floor(len / 2));
      if (opts.settle) {
        const need = cardDrawnBy(input, e.key, e.from, len);
        const latest = len - FRAMES.exit - 4;
        if (need > at && latest > at) at = Math.min(need, latest);
      }
      return { key: e.key, t: (e.from + at) / fps };
    })
    .slice(0, max);
}

/** The keys of the cards whose frames the checker faulted ("Frame 2: ..." is the second card checked). */
export function faultedCards(
  problems: string[],
  checked: Array<{ key: string }>,
): string[] {
  return framesNamed(problems)
    .map((n) => checked[n - 1]?.key)
    .filter((k): k is string => !!k);
}

/** The alert digest's graphics line for the last day (undefined on a day without an audit). */
export async function graphicsDigest(
  db: Db,
  now: Date,
): Promise<string | undefined> {
  const rows = await db.query<{ detail: Record<string, unknown> }>(
    `SELECT detail FROM events WHERE kind = 'graphics_audit' AND created_at > $1`,
    [new Date(now.getTime() - 24 * 3_600_000).toISOString()],
  );
  return graphicsDigestLine(
    rows.map(
      (r) => r.detail as Parameters<typeof graphicsDigestLine>[0][number],
    ),
  );
}

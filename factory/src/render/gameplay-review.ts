import { textWidth } from "./components/packs/fit.ts";
import { CONTENT_WIDTH, LOW_WIDTH } from "./layout.ts";
import { FPS } from "./props.ts";

/** Optional on-screen edit notes for reviews cut from owner-supplied footage.
 * Times refer to the clip, not the original VOD. A missing cue stays silent.
 */
export type ReviewCue = { from: number; to: number; text: string };
export type ReviewCut = {
  game: string;
  cues: ReviewCue[];
  hookPosition?: "upper" | "lower";
  /** Brief look ahead within the same shot. It must end before the answer. */
  teaser?: { at: number; seconds: number };
};
export type EditTiming = {
  durationSeconds: number;
  hookEnd: number;
  payoffAt: number;
  hook: string;
  resultLine: string;
};

export const REVIEW_HANDLE = "@PulseGMG";

type ReviewFace = "anton" | "inter";

// The shared estimates understate a few glyphs in the bundled Anton and Inter
// weights. Use the measured upper bounds here, including the wide percent sign.
function reviewEm(text: string, face: ReviewFace): number {
  let width = 0;
  for (const ch of text) {
    const estimate = textWidth(ch, face, 1);
    if (ch.codePointAt(0)! > 126) width += Math.max(estimate, 1.1);
    else if (face === "anton") {
      const floor = ch === "%" ? 1.08 : ch === "@" ? .88 : ch === "#" ? .56 : 0;
      width += Math.max(estimate, floor);
    } else {
      const floor = /[W@%]/.test(ch) ? 1.09 : /[AOVQ]/.test(ch) ? .81 :
        /[0-9$#=+<>~]/.test(ch) ? .72 : /[.,:;!'|]/.test(ch) ? .41 :
        ch === "-" ? .48 : /[a-z]/.test(ch) && !/[iljfrt]/.test(ch) ? .66 : 0;
      width += Math.max(estimate, floor);
    }
  }
  return width;
}

/** For these short two-line cards, consider all word boundaries. Prefer one
 * line when possible at the same size, then the most even readable split. */
function reviewBlock(text: string, face: ReviewFace, maxWidth: number, sizes: number[]) {
  const words = text.trim().split(/\s+/);
  const whole = words.join(" ");
  const fullWidth = reviewEm(whole, face);
  let best = [whole], balanced = Infinity;
  for (let i = 1; i < words.length; i++) {
    if (/\d$/.test(words[i - 1]!) && /^(?:seconds?|secs?|s|ms|minutes?|mins?|fps|mph|km\/h|m|km)\b/i.test(words[i]!))
      continue;
    const pair = [words.slice(0, i).join(" "), words.slice(i).join(" ")];
    const wider = Math.max(reviewEm(pair[0]!, face), reviewEm(pair[1]!, face));
    if (wider < balanced) {
      best = pair;
      balanced = wider;
    }
  }
  for (const size of sizes) {
    if (fullWidth * size <= maxWidth) return { lines: [whole], size, fits: true };
    if (balanced * size <= maxWidth) return { lines: best, size, fits: true };
  }
  return { lines: best, size: sizes[sizes.length - 1]!, fits: false };
}

/** Size the same glyphs and line breaks the overlay will draw. Reserve room for
 * the label padding, hook slide, rotated stamp at its largest scale and Shorts UI. */
export function reviewTypography(review: ReviewCut, timing: Pick<EditTiming, "hook" | "resultLine">) {
  const labelWidth = CONTENT_WIDTH - 84 - reviewEm(REVIEW_HANDLE, "inter") * 31 -
    (REVIEW_HANDLE.length + review.game.length) * 1.1;
  const gameEm = reviewEm(review.game, "inter");
  const gameSize = [31, 29, 27, 25, 23, 21].find((size) => gameEm * size <= labelWidth);
  const widest = Math.max(...timing.hook.split("\n").map((s) => reviewEm(s.toUpperCase(), "anton")));
  const hookSize = Math.min(116, Math.floor((LOW_WIDTH - 24) / widest));
  const result = reviewBlock(timing.resultLine.toUpperCase(), "anton",
    Math.floor((LOW_WIDTH - 18) / 1.03) - 52, [96, 88, 80, 72, 64, 56, 50, 44, 40]);
  const cues = review.cues.map((cue) =>
    reviewBlock(cue.text, "inter", LOW_WIDTH - 54, [58, 53, 48, 44, 40, 36]));
  if (!gameSize || hookSize < 40 || !result.fits || cues.some((c) => !c.fits))
    throw new Error("The review text does not fit in the readable area");
  return { gameSize, hookSize, result, cues };
}

function requireReadTime(text: string, from: number, to: number) {
  // Both ends are half-open, the same as reviewBeat and the composition.
  const frames = Math.ceil(to * FPS) - Math.ceil(from * FPS);
  const seconds = Math.max(0.7, text.trim().split(/\s+/).length / 5, text.trim().length / 28);
  if (frames < Math.ceil(seconds * FPS))
    throw new Error("The review line needs more frames to be read");
}

export function validateReview(
  review: ReviewCut,
  timing: EditTiming,
): ReviewCue[] {
  const {
    durationSeconds: length,
    hookEnd,
    payoffAt,
    hook,
    resultLine,
  } = timing;
  if (
    ![length, hookEnd, payoffAt].every(Number.isFinite) ||
    length < 20 ||
    length > 35 ||
    hookEnd <= 0 ||
    hookEnd >= payoffAt ||
    payoffAt >= length
  )
    throw new Error(
      "Expected a 20 to 35 second clip with an opening and a visible result",
    );
  function checkText(text: string, max: number) {
    if (!text?.trim() || text.length > max || /[\p{Cc}\u2028\u2029]/u.test(text))
      throw new Error("Review line does not fit the allotted space");
  }
  if (review.teaser) {
    const { at, seconds } = review.teaser;
    if (![at, seconds].every(Number.isFinite) || seconds < .1 || seconds >= hookEnd ||
        at < hookEnd || at + seconds >= payoffAt)
      throw new Error("An opening excerpt must show the attempt without giving away the result");
    const take = Math.round(seconds * FPS);
    const start = Math.round(at * FPS);
    if (take < 10 || Math.ceil(hookEnd * FPS) - take < 10 ||
        start < Math.ceil(hookEnd * FPS) || start + take > Math.ceil(payoffAt * FPS))
      throw new Error("The opening and return need enough frames before the result");
  }
  checkText(review.game, 24);
  checkText(resultLine, 30);
  const lines = hook.split("\n");
  if (lines.length > 2) throw new Error("The hook has room for two lines");
  for (const line of lines) checkText(line, 24);
  requireReadTime(hook, 0, hookEnd);
  requireReadTime(resultLine, payoffAt, length);
  let previous = hookEnd;
  for (const { from, to, text } of review.cues) {
    checkText(text, 42);
    if (
      !Number.isFinite(from) ||
      !Number.isFinite(to) ||
      from < previous ||
      from >= to ||
      to > payoffAt
    )
      throw new Error(
        "Review cues must fit between the question and the result",
      );
    requireReadTime(text, from, to);
    previous = to;
  }
  reviewTypography(review, timing);
  return review.cues;
}

export function reviewBeat(
  cues: ReviewCue[],
  t: number,
): ReviewCue | undefined {
  return cues.find((cue) => cue.from <= t && t < cue.to);
}

export function sampleReviewFrame(
  seconds: number,
  payoff: number,
  fps: number,
): number {
  return Math.min(
    Math.ceil(seconds * fps) - 1,
    Math.round((payoff + 0.5) * fps),
  );
}

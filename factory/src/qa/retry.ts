// What a failed vision check tells the retry. The checker names frames; the
// frames map to sample times, the times to shots, the shots to the clip or
// still on screen. A moment it faulted for text, a logo, the wrong game or ad
// safety is taken out of the episode's media so the retry re-plans without it
// instead of rendering the same fault three times and losing the slot.

import { banMoment } from "../assets/screencache.ts";

const MEDIA_FAULT =
  /\b(text|captions?|subtitles?|words|letter(?:ing|s)?|watermarks?|logos?|title cards?|taglines?|different game|wrong game|wrong (?:era|entry)|blur(?:ry)?|smear(?:ed)?|artefacts?|artifacts?|not .{0,20}artwork|mismatch)\b/i;

/**
 * The final check's ad-safety faults (src/qa/vision.ts VISION_PROMPT: gore, nudity, anything sexualised or suggestive,
 * a crop dominated by a chest, groin or underwear). Until 14 Nov 2026 none of these words were media faults, so the
 * retry rendered the same bent-over GTA VI shot three times over and five Shorts failed on it (QA_AD_SWAP, default on).
 */
export const AD_FAULT =
  /\b(sexuali[sz]ed|sexual|suggestive(?:ly)?|revealing|cleavage|nudity|nude|naked|lingerie|underwear|bikini|swimwear|bra(?:-style)?|thong|buttocks?|groin|crotch|bare chest|shirtless|chest[- ](?:dominated|focused)|bent[- ](?:over|forward)|bends? over|bending over|twerk\w*|strip(?:per|-club| club)|pole[- ]danc\w*|provocative(?:ly)?|exposed (?:flesh|skin|upper thighs|thighs|chest|torso)|gore|gory|blood(?:y)?|dismember\w*|advertiser[- ]unfriendly|ad[- ]unsafe|not advertiser[- ]friendly|advertiser[- ]friendly (?:requirement|rule|criteria|restriction))\b|\b(?:crop|framing|shot) (?:emphasi[sz]\w*|dwell\w*|focus\w*) (?:on )?(?:the |a |her |his )?(?:chest|hips|buttocks|thighs|body)/i;

/**
 * Edge faults the depth layers leave on a still (SHORT_PARALLAX, PARALLAX_DEEP): the cut-out subject's jagged or torn
 * outline, strips of the picture repeated where a layer slid, stray lines along a seam. After the depth camera went on
 * (20 Nov 2026) these were most of the Shorts' final-check faults: 10 of 39 on 20 Nov, 6 of 8 on 26 Nov. The picture
 * itself is fine, so the retry renders it flat (QA_FLATTEN_DEPTH) instead of the same tear again ("jagged cutout edges"
 * matched no media fault) or throwing a good picture away ("rendering artefacts" did).
 */
const DEPTH_EDGE_SOURCE =
  "\\b(?:jagged|blocky|stair-?stepp?(?:ed|ing)|aliased|aliasing|torn|tearing|cut-?out(?: edges?| outlines?)?|duplicated (?:image )?strips?|image strips?|repeated strips?|stray lines?|seams?|rendering (?:artefacts?|artifacts?|glitch(?:es)?)|image corruption|corrupt(?:ed|ion)|smeared edges?|ghost(?:ed|ing)|blurred into the background|halo(?:ing)? around)\\b";
export const DEPTH_EDGE_FAULT = new RegExp(DEPTH_EDGE_SOURCE, "i");

/** A problem's other faults once its depth-edge words are taken out (pure): a logo or the wrong game still drops it. */
function otherMediaFault(problem: string): boolean {
  const rest = problem
    .replace(new RegExp(DEPTH_EDGE_SOURCE, "gi"), " ")
    .replace(/\b(?:artefacts?|artifacts?)\b/gi, " ");
  return MEDIA_FAULT.test(rest) || AD_FAULT.test(rest);
}

export interface ShotLike {
  start: number;
  end: number;
  media: { type: string; index: number };
}

export interface Offending {
  clips: Set<number>;
  images: Set<number>;
  /** true when a media fault named no frame, so every clip is suspect */
  allClips: boolean;
  /** The clips (indices) faulted for ad safety: their moments are remembered so no later gather picks them. */
  unsafeClips?: Set<number>;
}

/**
 * The frame numbers (1-based) a problem names (pure): "Frame 3", "Frames 5 and 6", "Frames 3-4" or "3–4", "frames 4 to
 * 6", and "the last frame" (the final sample). Until 14 Nov 2026 a range read as its first frame only.
 */
export function problemFrames(problem: string, sampleCount: number): number[] {
  const out = new Set<number>();
  for (const m of problem.matchAll(
    /frames?\s+(\d+(?:\s*(?:,|and|&|-|–|—|to)\s*\d+)*)/gi,
  )) {
    const list = m[1]!;
    for (const part of list.split(/\s*(?:,|and|&)\s*/i)) {
      const r = part.match(/^(\d+)\s*(?:-|–|—|to)\s*(\d+)$/i);
      if (r) {
        const [a, b] = [Number(r[1]), Number(r[2])];
        for (let n = Math.min(a, b); n <= Math.max(a, b) && n - a < 50; n++)
          out.add(n);
      } else if (/^\d+$/.test(part)) out.add(Number(part));
    }
  }
  if (sampleCount > 0 && /\b(?:the )?(?:last|final) frame\b/i.test(problem))
    out.add(sampleCount);
  return [...out].filter((n) => n > 0);
}

export function offendingMedia(
  problems: string[],
  sampleTimes: number[],
  plan: { fps: number; shots: ShotLike[] },
  o: { adSwap?: boolean } = {},
): Offending {
  const adSwap = o.adSwap ?? true;
  const out: Offending = {
    clips: new Set(),
    images: new Set(),
    allClips: false,
    unsafeClips: new Set(),
  };
  for (const p of problems) {
    // The technical check's black stretches (src/qa/media.ts says where): the clip on screen there goes.
    const black = adSwap ? p.match(/black frames \(at ([^)]*?)s?\)/i) : null;
    if (black) {
      for (const span of black[1]!.split(/\s*,\s*/)) {
        const [a, b] = span.split("-").map(Number);
        if (!Number.isFinite(a) || !Number.isFinite(b)) continue;
        for (const t of [a!, (a! + b!) / 2, b! - 0.05]) {
          const f = Math.round(t * plan.fps);
          const shot = plan.shots.find((s) => f >= s.start && f < s.end);
          if (shot?.media.type === "clip") out.clips.add(shot.media.index);
        }
      }
      continue;
    }
    const ad = adSwap && AD_FAULT.test(p);
    if (!ad && !MEDIA_FAULT.test(p)) continue;
    const frames = adSwap
      ? problemFrames(p, sampleTimes.length)
      : [
          ...p.matchAll(
            /frames?\s+(\d+(?:\s*,\s*\d+)*(?:\s*(?:and|&)\s*\d+)?)/gi,
          ),
        ].flatMap((m) =>
          m[1]!
            .split(/[^\d]+/)
            .filter(Boolean)
            .map(Number),
        );
    if (!frames.length) {
      out.allClips = true;
      continue;
    }
    for (const n of frames) {
      const t = sampleTimes[n - 1];
      if (t === undefined) continue;
      const f = Math.round(t * plan.fps);
      const shot = plan.shots.find((s) => f >= s.start && f < s.end);
      if (!shot) continue;
      if (shot.media.type === "clip") {
        out.clips.add(shot.media.index);
        if (ad) out.unsafeClips!.add(shot.media.index);
      }
      if (shot.media.type === "image") out.images.add(shot.media.index);
    }
  }
  return out;
}

/**
 * QA_FLATTEN_DEPTH: the layered stills (with depth layers) on a frame the check faulted for a depth edge lose their
 * layers and are marked depthFault, so the retry renders them flat and the depth step does not layer them again. A
 * picture faulted only for its edges is taken out of the dropped set (it stays, and is not marked faulty in the game
 * library); one with another media fault on its frame (text, a logo, the wrong game) is still dropped. Returns the
 * flattened image indices. Problems naming no frame flatten nothing.
 */
export function flattenDepthFaults<T extends { layers?: unknown; depthFault?: boolean }>(
  problems: string[],
  sampleTimes: number[],
  plan: { fps: number; shots: ShotLike[] },
  images: T[],
  off: Offending,
): number[] {
  const imageAt = (n: number): number | undefined => {
    const t = sampleTimes[n - 1];
    if (t === undefined) return undefined;
    const f = Math.round(t * plan.fps);
    const shot = plan.shots.find((s) => f >= s.start && f < s.end);
    return shot?.media.type === "image" ? shot.media.index : undefined;
  };
  const flat = new Set<number>();
  const stillDrop = new Set<number>();
  for (const p of problems) {
    const at = problemFrames(p, sampleTimes.length)
      .map(imageAt)
      .filter((i): i is number => i !== undefined);
    const edge = DEPTH_EDGE_FAULT.test(p);
    if (edge) for (const i of at) if (images[i]?.layers) flat.add(i);
    // Only a depth-edge problem has its edge words discounted; any other media fault on the frame still drops it.
    if (edge ? otherMediaFault(p) : MEDIA_FAULT.test(p) || AD_FAULT.test(p))
      for (const i of at) stillDrop.add(i);
  }
  for (const i of flat) {
    const img = images[i]!;
    delete img.layers;
    img.depthFault = true;
    if (!stillDrop.has(i)) off.images.delete(i);
  }
  return [...flat].sort((a, b) => a - b);
}

/** Removes the faulted media from an assets object (clips and images arrays), returning what was dropped. */
export function dropOffending<
  T extends { clips?: unknown[]; images?: unknown[] },
>(assets: T, off: Offending): { clips: number; images: number } {
  const clips = assets.clips ?? [];
  const images = assets.images ?? [];
  const keepClips = off.allClips
    ? []
    : clips.filter((_, i) => !off.clips.has(i));
  const keepImages = images.filter((_, i) => !off.images.has(i));
  // Never strip the episode of all its art: a wrong still is only dropped while another remains.
  const dropped = {
    clips: clips.length - keepClips.length,
    images: keepImages.length ? images.length - keepImages.length : 0,
  };
  assets.clips = keepClips as T["clips"];
  if (keepImages.length) assets.images = keepImages as T["images"];
  return dropped;
}

/**
 * The clips the final check faulted for ad safety, remembered as unsafe in the footage screen cache by their source and
 * time (src/assets/screencache.ts), so the retry's gather and every later Short skip that stretch. Returns the keys written.
 */
export function rememberUnsafe(
  clips: ReadonlyArray<{
    sourceUrl?: string;
    sourceSectionId?: string;
    startSeconds?: number;
    durationSeconds?: number;
  }>,
  off: Offending,
  why: string,
): number {
  let n = 0;
  for (const i of off.unsafeClips ?? []) {
    const c = clips[i];
    if (!c) continue;
    n += banMoment({
      sourceUrl: c.sourceUrl,
      sectionId: c.sourceSectionId,
      start: c.startSeconds,
      seconds: c.durationSeconds,
      why,
    });
  }
  return n;
}/** He, she and their forms: a line about a person the narration names elsewhere. */
const PERSON_PRONOUN = /\b(?:he|she|him|her|his|hers|himself|herself)\b/i;

const escapeRe = (s: string): string =>
  s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const lowerWords = (s: string): string[] =>
  s.toLowerCase().match(/[\p{L}\p{N}']+/gu) ?? [];

/**
 * The narration sentence a shot's words belong to (the one sharing most of them), so a photo pointed at a short shot
 * is placed on its whole line, not on an earlier cut that happens to say one of its two words. Falls back to the words.
 */
export function sentenceOf(words: string, narration: string): string {
  const said = new Set(lowerWords(words));
  let best = { text: words.trim(), hits: 0 };
  for (const sentence of narration.split(/(?<=[.!?])\s+/)) {
    const hits = new Set(lowerWords(sentence).filter((w) => said.has(w))).size;
    if (hits > best.hits) best = { text: sentence.trim(), hits };
  }
  return best.text;
}

/**
 * SHOT_MISFIT_PERSON: each narrated shot the shot reviewer scored under 2 whose line is about a person the Short has a
 * licensed photo of (an image of kind "photo" with the person's name as its label) gets that photo pointed at its
 * sentence (forWords), so the retry's planner shows the person there instead of more game footage that cannot show a
 * tweet or a sale (the Minecraft why Short, 2-3 Dec 2026). A line counts as about the person when it says their surname,
 * or says "he"/"she" (or a form) and the narration names them somewhere. Only a free photo is taken: none already chosen
 * for other words, tied to an entry or line (beatIndex, so a ranking never borrows another entry's person), or a "then"
 * photo. A person the rejected shot itself showed (shownLabel) is not offered again for that line. One photo serves one
 * line. Call after dropOffending, so a photo faulted on this render is already gone. Returns the indices re-pointed; the
 * only change made is forWords on those photos.
 */
export function rebindMisfitsToPeople<
  T extends {
    kind: string;
    label?: string;
    forWords?: string;
    then?: unknown;
    beatIndex?: number;
  },
>(
  images: T[],
  misfits: ReadonlyArray<{ words: string; shownLabel?: string }>,
  narration: string,
): number[] {
  const free = images
    .map((im, i) => ({ im, i }))
    .filter(
      ({ im }) =>
        im.kind === "photo" &&
        !!im.label?.trim() &&
        !im.forWords &&
        !im.then &&
        im.beatIndex === undefined,
    );
  const used = new Set<number>();
  for (const m of misfits) {
    const shot = m.words.replace(/\s+/g, " ").trim();
    if (!shot) continue;
    const line = sentenceOf(shot, narration);
    const shown = m.shownLabel?.trim().toLowerCase();
    const pick = free.find(({ im, i }) => {
      if (used.has(i)) return false;
      if (shown && im.label!.trim().toLowerCase() === shown) return false;
      const name = im.label!.trim().split(/\s+/).pop()!;
      if (name.length < 2) return false;
      const said = new RegExp(`\\b${escapeRe(name)}\\b`, "i");
      return (
        said.test(line) || (PERSON_PRONOUN.test(line) && said.test(narration))
      );
    });
    if (!pick) continue;
    pick.im.forWords = line;
    used.add(pick.i);
  }
  return [...used].sort((a, b) => a - b);
}

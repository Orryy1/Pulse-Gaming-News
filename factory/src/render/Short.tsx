import { bedEnvelope } from "./musicplan.ts";
import React, { useMemo } from "react";
import { inKey, UNDER_VOICE } from "./soundscape.ts";
import {
  AbsoluteFill,
  Audio,
  Sequence,
  interpolate,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import type { ShortProps } from "./props.ts";
import { COLOUR, themeFor } from "./brand.ts";
import { DISPLAY } from "./components/fonts.ts";
import { safeScale } from "./safetransform.ts";
import { displayWords, pageCaptions } from "./timeline.ts";
import { phrasePages } from "./captionphrases.ts";
import { buildPlan, STING_FRAMES, type RenderPlan } from "./plan.ts";
import type { Word } from "../voice/elevenlabs.ts";
import {
  ArtTrack,
  Finish,
  focusPosition,
  Scrim,
  TurnWipe,
} from "./components/Background.tsx";
import {
  Captions,
  FactCard,
  HookHeadline,
  ProgressRail,
  TopBar,
} from "./components/Overlays.tsx";
import { Shelf } from "./components/Shelf.tsx";
import { STAMP_FRAMES } from "./components/Stamp.tsx";
import { W_STYLES, DEFAULT_LOOK } from "./components/wordmoment/index.ts";
import type { Tone } from "./components/wordmoment/types.ts";
import { pickWordLook } from "./wordlook.ts";
import { PipReactions, PIP_SHORT } from "./components/Pip.tsx";
import { pipMoments } from "./mascot.ts";
import type { ShotDressing } from "./components/Background.tsx";
import type { CutMove, ShotMove } from "./camera.ts";
import {
  CutAccent,
  ACCENT_FRAMES,
  ACCENT_LEAD,
  type AccentKind,
} from "./components/Accents.tsx";
import { ChannelStatic, STATIC_FRAMES } from "./components/Retro.tsx";
import { OLD_YEAR } from "./retroplan.ts";
import { ExplainerShot } from "./components/explainers/index.tsx";
import { shortExplainer } from "./components/explainers/ground.ts";
import { keyTime } from "./longplan.ts";
import { HookPoster } from "./components/HookPoster.tsx";
import { CommentCard, commentCardFrames } from "./components/CommentCard.tsx";
import { V_STYLES, V_STYLES_CORE } from "./components/vertical/index.ts";
import { VBOX, type VStyle } from "./components/vertical/types.ts";
import { storyYearOf } from "./components/vertical/pulse/map.ts";
import { VFiller, VFreezeLabel } from "./components/vertical/craft.tsx";
import { HOUSE, SHORT_TRACK_FRAMES, cardData, spanWindow } from "./shortcraft.ts";
import { arbitrate, keptSpan, OPENING_LABEL_FRAMES, overlaySpans, shelfStepsBack, shortLayout, yieldingSpans } from "./cleanframe.ts";
import { lowerLineSize, LOWER_WIDTH, silenceDipAt } from "./untemplate.ts";
import { lowerTitleSize } from "./shortTypography.ts";
import { peopleGroups } from "./people.ts";
import { PeopleRow, TracklistCard } from "./components/PeopleInsets.tsx";
import { MentionCompanionView, MentionInsetView } from "./components/MentionInsets.tsx";
import { ENTRY_CARD_TOP, ENTRY_CARD_TOP_CHROME, isEntryCard } from "./rankcard.ts";
import { motifsFor } from "./components/motifs/index.ts";
import { CodeSceneView } from "./components/codescene/CodeScenes.tsx";
import { QuoteMoment, inQuote, quoteBedFactor } from "./components/QuoteMoment.tsx";
import { GameMap3DShort } from "./components/GameMap3D.tsx";
import { DepthType } from "./components/BoldIdeas.tsx";
import { DepthOrbit } from "./components/DepthOrbit.tsx";
import { CompareWipeTall, ShortBlenderClip } from "./components/ShortUpgrades.tsx";
import { KitOverlay } from "./components/GtaKit.tsx";
import { LookContext, PULSE_LOOK, gameLookFor, type GameLook } from "./gamelook.ts";
import { lookTitleAt } from "./shortupgrades.ts";
import { musicDipAt } from "./gamebed.ts";
import { BoardMarks, BoardMode } from "./components/EvidenceStyle.tsx";
import { LiveProofBadge } from "./components/LiveProofBadge.tsx";
import { PressCollage } from "./components/PressCollage.tsx";
import { shortMix } from "./pulseMix.ts";

/** Bare names are brand files in public/; anything else is a full URL. */
/** Frames the new-look motif sting lasts after the hook (0.47s crisp frosted wipe, zero 1s blackout dip). */
const MOTIF_STING = 14;

/** The motif's 16:9 card shown across the Short's middle briefly over a translucent frosted scrim (never an 82% blackout). */
const MotifSting: React.FC<{ children: React.ReactNode; frames?: number }> = ({ children, frames = MOTIF_STING }) => {
  const frame = useCurrentFrame();
  const o = interpolate(
    frame,
    [0, 3, Math.max(4, frames - 4), frames],
    [0, 1, 1, 0],
    {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    },
  );
  const sc = interpolate(frame, [0, Math.max(1, frames)], [0.96, 1.01], {
    extrapolateRight: "clamp",
  });
  return (
    <AbsoluteFill style={{ opacity: o, pointerEvents: "none" }}>
      <AbsoluteFill
        style={{
          background: "rgba(5,5,7,0.34)",
        }}
      />
      <div
        style={{
          position: "absolute",
          left: 0,
          top: 400,
          width: 1920,
          height: 1080,
          transform: `scale(${0.5625 * sc})`,
          transformOrigin: "0 0",
          overflow: "hidden",
        }}
      >
        {children}
      </div>
    </AbsoluteFill>
  );
};

/** A year spoken over the old game's picture, filling the frame's width. */
const ThenYear: React.FC<{ year: string; accent: string }> = ({ year, accent }) => {
  const frame = useCurrentFrame();
  const sc = interpolate(frame, [0, 4, 8], [1.35, 0.97, 1], { extrapolateRight: "clamp" });
  return (
    <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", pointerEvents: "none" }}>
      <div
        style={{
          marginTop: -260,
          fontFamily: DISPLAY,
          fontWeight: 900,
          fontSize: 340,
          lineHeight: 1,
          letterSpacing: -6,
          color: "#fff",
          transform: `scale(${safeScale(sc)})`,
          textShadow: `0 10px 0 ${accent}, 0 26px 60px rgba(0,0,0,0.75)`,
        }}
      >
        {year}
      </div>
    </AbsoluteFill>
  );
};

/**
 * SHORT_LAYOUTS' lower-third opening (src/render/untemplate.ts lowerLine): the headline (else the thumbnail words), never cut
 * as one line above the captions, in from
 * the left over 8 frames and gone by the hook's end, the picture full frame behind it.
 */
const LowerLine: React.FC<{ text: string; accent: string; frames: number }> = ({ text, accent, frames }) => {
  const frame = useCurrentFrame();
  const size = lowerTitleSize(text, lowerLineSize(text) ?? 52, LOWER_WIDTH);
  const o = interpolate(frame, [0, 6, Math.max(7, frames - 8), Math.max(8, frames)], [0, 1, 1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const x = interpolate(frame, [0, 8], [-40, 8], { extrapolateRight: "clamp" });
  return (
    <div
      style={{
        position: "absolute",
        left: 64,
        top: 1000 - size - 36,
        maxWidth: 952,
        opacity: o,
        transform: `translateX(${x}px)`,
        display: "flex",
        alignItems: "stretch",
        pointerEvents: "none",
      }}
    >
      <div style={{ width: 14, marginRight: 6, background: accent, transform: "skewX(-7deg)" }} />
      <div
        style={{
          position: "relative",
          padding: "14px 22px 12px",
          fontFamily: DISPLAY,
          fontKerning: "none",
          fontSize: size,
          lineHeight: 1.05,
          color: COLOUR.paper,
          whiteSpace: "nowrap",
          textTransform: "uppercase",
        }}
      >
        <div style={{ position: "absolute", inset: 0, background: "rgba(9,10,14,0.9)", transform: "skewX(-7deg)" }} />
        <span style={{ position: "relative" }}>{text}</span>
      </div>
    </div>
  );
};

const resolveSrc = (src: string | null) =>
  src && !/^(https?:|data:|blob:)/.test(src) ? staticFile(src) : src;

/** Studio previews have no narration; spread the words evenly over each segment. */
function synthWords(props: ShortProps): Word[] {
  const out: Word[] = [];
  for (const s of props.segments) {
    const ws = s.text.split(/\s+/).filter(Boolean);
    const step = (s.end - s.start) / Math.max(1, ws.length);
    ws.forEach((w, i) =>
      out.push({
        text: w,
        start: s.start + i * step,
        end: s.start + (i + 0.85) * step,
      }),
    );
  }
  return out;
}

export const Short: React.FC<ShortProps> = (props) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const theme = themeFor(props.storyType, props.isRumour);
  const accent = theme.accent;
  // SHORT_* upgrades (src/render/shortupgrades.ts): planned in the pipeline, drawn here.
  const up = props.upgrades ?? {};
  // SHORT_GAME_LOOK: a line's card wears its game's look (a ranking: the entry's game); the take, the captions and the
  // logo stay Pulse's, and a rumour Short is never planned with the look (its colour says rumour).
  const lookOf = (i: number): GameLook =>
    up.look && props.segments[i]?.kind !== "take"
      ? (gameLookFor(lookTitleAt(props.segments, i, props.gameTitle)) ?? PULSE_LOOK)
      : PULSE_LOOK;
  const cardAccent = (i: number) => (lookOf(i) === PULSE_LOOK ? accent : lookOf(i).accent);
  // Full-frame upgrades (the map, the 3D clip, the wipe): the shelf steps back under them like under a full card.
  const upgradeOver = (f: number) =>
    [...(up.maps ?? []), ...(up.blender ?? []), ...(up.wipes ?? [])].some((m) => f >= m.from - 4 && f < m.from + m.len + 4);
  const words = props.words.length ? props.words : synthWords(props);
  const pages = useMemo(
    () => (props.captionPhrases ? phrasePages : pageCaptions)(displayWords(words)),
    [words, props.captionPhrases],
  );
  const pipShown = useMemo(
    () =>
      props.mascot
        ? pipMoments({
            segments: props.segments,
            stamps: props.stamps,
            isRumour: props.isRumour,
            words,
            durationSeconds: props.durationSeconds,
          })
        : [],
    [props.mascot, props.segments, props.stamps, props.isRumour, words, props.durationSeconds],
  );
  const emphasis = useMemo(
    () => new Set(props.emphasis.map((w) => w.toLowerCase())),
    [props.emphasis],
  );
  // The plan is normally built in the pipeline and persisted; previews build it here from the same pure function.
  const plan: RenderPlan = useMemo(
    () =>
      props.plan ??
      buildPlan({
        segments: props.segments,
        words,
        durationSeconds: props.durationSeconds,
        images: props.images.map((i) => ({
          kind: i.kind,
          aspect: i.aspect,
          luma: i.luma,
        })),
        clips: props.clips.map((c) => ({
          durationSeconds: c.durationSeconds,
          motion: c.motion,
          luma: c.luma,
          beatIndex: c.beatIndex,
        })),
        storyType: props.storyType,
        isRumour: props.isRumour,
        attribution: props.attribution,
        variant: props.variant,
        steam: props.steam,
      }),
    [props, words],
  );
  const segmentStarts = props.segments.map((s, i) =>
    i === 0 ? 0 : Math.round(s.start * fps),
  );
  const segmentEnds = props.segments.map((_, i) =>
    i === props.segments.length - 1 ? durationInFrames : segmentStarts[i + 1]!,
  );
  const hookIndex = props.segments.findIndex((s) => s.kind === "hook");
  const hookEnd =
    hookIndex >= 0 ? segmentEnds[hookIndex]! : Math.round(3 * fps);
  // COMMENT_REPLY_SHORTS: the viewer's comment is up over the opening while "You asked..." is said; no shelf under it.
  const replyFrames = props.reply ? commentCardFrames(hookEnd, fps) : 0;
  // The hook's cut to the old game (plan.ts thenWindows) ends the opening poster: the year needs the whole frame.
  const hookThen = plan.shots.find((s) => s.then && s.start < hookEnd);
  const posterEnd = hookThen && hookThen.start > 12 ? hookThen.start : hookEnd;
  const thenYears = plan.shots.flatMap((s) => {
    // Only over the hook, where nothing else claims the frame; a later card keeps its place.
    if (!s.then || s.start >= hookEnd) return [];
    const w = displayWords(words).find(
      (x) => Math.round(x.start * fps) >= s.start - 2 && Math.round(x.start * fps) < s.end && /^\d{4}/.test(x.text),
    );
    return w ? [{ from: s.start, len: s.end - s.start, year: w.text.replace(/\D/g, "").slice(0, 4) }] : [];
  });
  const loopIndex = props.segments.findIndex((s) => s.kind === "loop");
  const deskIndex = props.segments.findIndex((s) => s.kind === "desk");
  // While a stamp is up the shelf fades almost out (6 frames each way), then comes back.
  const shelfOpacity = (props.stamps ?? []).reduce((o, st) => {
    const a = Math.round(st.at * fps);
    const b = a + STAMP_FRAMES;
    if (frame < a - 6 || frame > b + 6) return o;
    const dim = interpolate(
      frame,
      [a - 6, a, b - 4, b + 6],
      [1, 0.06, 0.06, 1],
      {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
      },
    );
    return Math.min(o, dim);
  }, 1);
  // The shelf also steps back under a full-width card or a filler, which draw over its band.
  const overShelf = (f: number) =>
    upgradeOver(f) ||
    // A kept mention inset, people row or tracklist card (cleanframe.ts shelfStepsBack; peopleKept is set further down,
    // before any frame is drawn).
    shelfStepsBack(peopleKept, f) ||
    (plan.craft?.fillers ?? []).some((x) => f >= x.from - 4 && f < x.from + x.len + 4) ||
    // EXPLAINERS: an explainer fills the frame.
    props.segments.some((sg, i) => {
      if (!explainerShown(i)) return false;
      const w = cardAt(i);
      return !!w && f >= w.from - 4 && f < w.from + w.len + 4;
    }) ||
    (plan.craft?.photos ?? []).some((p) => {
      const s = plan.shots[p.shot];
      return !!s && f >= s.start - 4 && f < s.end + 4;
    }) ||
    (plan.craft?.cards ?? []).some((c) => {
      if (V_STYLES[c.look]?.frame !== "full") return false;
      const w = graphicWindow(c.segment);
      return f >= w.from - 4 && f < w.from + w.len + 4;
    });
  const shelfLevel = () => (overShelf(frame) ? Math.min(shelfOpacity, 0.06) : shelfOpacity);
  // A code scene (src/render/codescene.ts) has the screen to itself, and draws the line's card as its own figure.
  // Over a bare landscape the line keeps its card. Either way the shelf stands back.
  const scenes = plan.scenes ?? [];
  const inScene = scenes.some((x) => frame >= x.from - 2 && frame < x.to + 2);
  const sceneOwnsCard = (i: number) =>
    scenes.find((x) => x.segment === i && !(x.scene.type === "terrain" && !x.scene.title));
  // A take's verdict still has to be read: when a scene opens the take, its card closes it, once the scene is done.
  const afterScene = (i: number) => {
    const sc = sceneOwnsCard(i);
    const end = segmentEnds[i]!;
    if (!sc || props.segments[i]!.kind !== "take" || end - sc.to < 45) return undefined;
    const len = Math.min(150, end - sc.to);
    return { from: end - len, len };
  };
  const loopStart =
    loopIndex >= 0
      ? segmentStarts[loopIndex]!
      : durationInFrames - plan.tailFrames;
  const hasPlate = plan.shots.some((s) => s.media.type === "plate");
  const rankTotal = props.segments.filter(
    (s) => s.visual?.kind === "rank",
  ).length;
  const beatIndexOf = props.segments.map((s, i) =>
    s.kind === "beat"
      ? props.segments.slice(0, i).filter((x) => x.kind === "beat").length
      : undefined,
  );
  // A graphic lands on the word it is about and stays a beat or two, not for the whole sentence (owner,
  // 29 Oct 2026: cards sat for 4-10 s and covered the footage). Its words: the figure or name it shows.
  // EXPLAINERS: a line's explainer is drawn when it clears the hook and has time to be read; otherwise its card.
  const explainerShown = (i: number) =>
    !!shortExplainer(props.segments[i]!.explainer, words, { start: segmentStarts[i]!, end: segmentEnds[i]! }, fps);
  const graphicWindow = (i: number): { from: number; len: number } => {
    const s = props.segments[i]!;
    const start = segmentStarts[i]!;
    const end = segmentEnds[i]!;
    // A rank card stays up for its whole entry (src/render/rankcard.ts); word-level timing is for the small graphics.
    if (isEntryCard(s)) return { from: start, len: Math.max(1, end - start) };
    // EXPLAINERS: an explainer explains the whole line (shortcraft.ts cardWindow does the same for the clean frame).
    const shown = shortExplainer(s.explainer, words, { start, end }, fps);
    if (shown) return shown;
    const v = s.visual;
    // GRAPHICS_AUDIT moved or held the card (src/qa/gfxaudit.ts): drawn exactly there.
    if (v?.span) return spanWindow(v.span, fps, durationInFrames);
    const hold = Math.round(
      (s.kind === "take" ? 3.5 : v && ["list", "timeline", "compare"].includes(v.kind) ? 3 : 2.5) * fps,
    );
    let at = start;
    if (v && s.kind !== "take") {
      const lo = Math.max(0, words.findIndex((w) => w.start >= s.start - 0.05));
      let hi = words.findIndex((w) => w.start >= s.end);
      if (hi < 0) hi = words.length;
      for (const key of [v.primary, ...(v.items ?? []), v.secondary].filter(Boolean)) {
        const t = keyTime(words, lo, hi, key);
        if (t !== undefined) {
          at = Math.max(start, Math.round(t * fps) - 6);
          break;
        }
      }
    }
    const len = Math.max(1, Math.min(end - at, hold));
    return { from: at, len };
  };

  // The new-look test (props.suite): the picture punches in on key words, some cuts get an accent (channel
  // static for an old game) and an old game's shots wear a tape or tube look by turns. The opening frame (the
  // Short's thumbnail) and the loop's return to it stay clean.
  const year =
    Number(props.gameSubtitle.match(/\b(19|20)\d\d\b/)?.[0]) || undefined;
  const old = Boolean(year && year <= OLD_YEAR);
  const dressing = useMemo((): {
    dress: ShotDressing;
    accents: Array<{ at: number; kind: AccentKind | "static" }>;
  } => {
    const punches = new Map<number, number>();
    const looks = new Map<number, "vhs" | "crt">();
    const accents: Array<{ at: number; kind: AccentKind | "static" }> = [];
    // The craft (src/render/shortcraft.ts): treated photos and camera moves, which keep every other dressing off their shots.
    const craft = plan.craft;
    const photos = new Map((craft?.photos ?? []).map((p) => [p.shot, { treatment: p.treatment, seed: p.seed }]));
    const camera = new Map<number, { into?: CutMove; out?: CutMove; move?: ShotMove }>();
    for (const m of craft?.moves ?? []) {
      if (m.kind === "freeze")
        camera.set(m.shot, { ...camera.get(m.shot), move: { kind: "freeze", at: m.at, hold: m.hold, label: m.label } });
      else {
        const cut: CutMove = { kind: "track", dir: 1, frames: SHORT_TRACK_FRAMES };
        camera.set(m.shot, { ...camera.get(m.shot), into: cut });
        camera.set(m.shot - 1, { ...camera.get(m.shot - 1), out: cut });
      }
    }
    const crafted = (i: number) => photos.has(i) || camera.has(i);
    if (!props.suite) return { dress: { punches, looks, photos, camera }, accents };
    const shots = plan.shots;
    const last = shots.length - 1;
    // Punch-ins: the first time each kept-lit word is spoken after the hook, at most three, 5 s apart.
    let lastPunch = -Infinity;
    for (const w of words) {
      const f = Math.round(w.start * fps);
      if (
        f < hookEnd + 6 ||
        f >= loopStart ||
        f - lastPunch < 5 * fps ||
        punches.size >= 3
      )
        continue;
      if (!emphasis.has(w.text.toLowerCase().replace(/[^a-z0-9'’$%-]/g, "")))
        continue;
      const i = shots.findIndex((s) => f >= s.start && f < s.end);
      const s = shots[i];
      if (
        !s ||
        i === 0 ||
        i === last ||
        punches.has(i) ||
        crafted(i) ||
        f - s.start < 18 ||
        s.end - f < 24
      )
        continue;
      punches.set(i, f);
      lastPunch = f;
    }
    // An old game: every other shot after the first wears the tape (or, before 1994, the tube).
    if (old)
      shots.forEach((s, i) => {
        if (i > 0 && i < last && i % 2 === 1 && !photos.has(i))
          looks.set(i, year! < 1994 ? "crt" : "vhs");
      });
    // Then and now (plan.ts thenWindows): the old game's shots wear the tube and arrive through channel static.
    shots.forEach((s, i) => {
      if (s.then) {
        looks.set(i, "crt");
        accents.push({ at: s.start, kind: "static" });
      }
    });
    // Accents on about one cut in three, 4 s apart, clear of the turns, the stamps and the loop.
    const kinds: AccentKind[] = ["flare", "burn", "flash", "glitch"];
    let lastAccent = -Infinity;
    let n = props.variant;
    shots.forEach((s, i) => {
      const at = s.start;
      if (
        i === 0 ||
        at < hookEnd ||
        at >= loopStart - 12 ||
        at - lastAccent < 4 * fps
      )
        return;
      if ((i * 5 + props.variant) % 3 !== 0) return;
      if (crafted(i) || camera.get(i - 1)?.out) return;
      if (s.media.type === "scene" || shots[i - 1]?.media.type === "scene") return;
      if (plan.turns.some((t) => Math.abs(t - at) < 20)) return;
      if (
        (props.stamps ?? []).some(
          (st) => Math.abs(Math.round(st.at * fps) - at) < STAMP_FRAMES + 10,
        )
      )
        return;
      accents.push({ at, kind: old ? "static" : kinds[n++ % kinds.length]! });
      lastAccent = at;
    });
    return { dress: { punches, looks, photos, camera }, accents };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    props.suite,
    plan,
    words,
    emphasis,
    hookEnd,
    loopStart,
    old,
    year,
    fps,
    props.variant,
    props.stamps,
  ]);

  // The new-look opening poster needs the hero still under frame 0 (a Short opening on footage keeps the headline).
  const firstShot = plan.shots[0];
  const poster =
    props.suite &&
    firstShot?.media.type === "image" &&
    firstShot.media.index === plan.heroIndex
      ? props.images[plan.heroIndex]?.src
      : undefined;

  // A delay beat's two dates as the departures board's rows ("2027-03: Now March").
  const flapRows = (from: string, to: string) => {
    const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
    const when = (iso: string) => {
      const [, m, d] = iso.split("-").map(Number);
      return m ? `${MONTHS[m - 1]}${d ? ` ${d}` : ""}` : "";
    };
    const a = when(from);
    const b = when(to);
    return [`${from}: ${a ? `Was due ${a}` : "Was due"}`, `${to}: ${b ? `Now ${b}` : "Now due"}`];
  };

  // The new-look fact cards: each beat's card rotates between the house card and every vertical style that
  // can draw it (src/render/components/vertical), so two stats in a Short never look the same.
  const vstyleOf = useMemo(() => {
    const out = new Map<number, VStyle>();
    // A plan with the craft carries every card's look, chosen with the channel's memory (src/render/shortcraft.ts).
    if (plan.craft) {
      for (const c of plan.craft.cards)
        if (c.look !== HOUSE && V_STYLES[c.look]) out.set(c.segment, V_STYLES[c.look]!);
      return out;
    }
    if (!props.suite) return out;
    const turn = new Map<string, number>();
    props.segments.forEach((sg, i) => {
      const v = sg.visual;
      if (sg.kind !== "beat" || !v || v.kind === "none" || !v.primary.trim())
        return;
      const data = {
        kind: v.kind,
        primary: v.primary,
        secondary: v.secondary,
        items:
          v.kind === "timeline" && v.date_from && v.date_to
            ? flapRows(v.date_from, v.date_to)
            : (v.items ?? []),
      };
      // Plans from before the craft rotate through the packs they knew, so a re-render looks the same.
      const styles = Object.keys(V_STYLES_CORE)
        .sort()
        .map((k) => V_STYLES_CORE[k]!)
        .filter((st) => st.kind === v.kind && (!st.fits || st.fits(data)));
      if (!styles.length) return;
      const n = turn.get(v.kind) ?? 0;
      turn.set(v.kind, n + 1);
      const pick = [undefined, ...styles][
        (n + props.variant) % (styles.length + 1)
      ];
      if (pick) out.set(i, pick);
    });
    return out;
  }, [props.suite, props.segments, props.variant, plan.craft]);
  const madeYear = Number(String(props.renderDate ?? "").slice(0, 4)) || 2026;
  // The new-look motif sting: the story's series, console or genre look for a second as the hook ends.
  const motif = props.suite
    ? motifsFor({
        title: props.gameTitle,
        platforms: "",
        year,
        theme: props.gameTitle,
      })[0]
    : undefined;

  // The clean frame (src/render/cleanframe.ts): one overlay at a time besides the caption, by priority; a lower
  // one is cut to the stretch the higher ones leave free, or dropped. The old Short draws every overlay as planned.
  const clean = Boolean(props.clean);
  // The collage card: where the render step placed it on a line naming the game (props.motifSting), never when it
  // said there is none (null); a plan from before keeps the old second after the hook.
  const collagePictures = props.images.filter((im) => !im.noCollage && im.aspect >= 1.2);
  const stingAt =
    props.motifSting === null
      ? undefined
      : props.motifSting ?? (motif?.card && props.images.length && hookEnd < durationInFrames - 120 ? { from: hookEnd, frames: MOTIF_STING } : undefined);
  const stingOn = Boolean(motif?.card && collagePictures.length && stingAt);
  const layout = useMemo(
    () => shortLayout(props.segments, fps, durationInFrames, plan.tailFrames),
    [props.segments, fps, durationInFrames, plan.tailFrames],
  );
  const allSpans = useMemo(
    () =>
      overlaySpans({
        segments: props.segments,
        words,
        plan,
        layout,
        stamps: props.stamps ?? [],
        sting: stingOn && stingAt ? stingAt : false,
        people: props.people,
        tracklist: props.tracklist,
        mentions: props.mentions,
        shape: props.shape,
      }),
    [props.segments, words, plan, layout, props.stamps, stingOn, stingAt?.from, stingAt?.frames, props.people, props.tracklist, props.mentions, props.shape],
  );
  const kept = useMemo(() => (clean ? arbitrate(allSpans) : undefined), [clean, allSpans]);
  // PEOPLE_INSETS (src/render/people.ts) and MENTION_*: the insets and the tracklist never cover another overlay, clean
  // or not, except the shelf in the full chrome, which steps back under them (overShelf); the clean frame cuts it.
  const peopleKept = useMemo(
    () =>
      (kept ?? yieldingSpans(allSpans, ["people", "tracklist", "mention"])).filter(
        (k) => k.kind === "people" || k.kind === "tracklist" || k.kind === "mention",
      ),
    [kept, allSpans],
  );
  const rows = useMemo(() => peopleGroups(props.people ?? [], fps, durationInFrames), [props.people, fps, durationInFrames]);
  /** Where an overlay is drawn: as planned, or on a clean Short its kept stretch (undefined: not drawn). */
  const placed = (key: string, from: number, len: number): { from: number; len: number } | undefined => {
    if (!kept) return { from, len };
    const k = keptSpan(kept, key);
    return k ? { from: k.from, len: k.to - k.from } : undefined;
  };
  // A word moment over the hook: the headline is hidden for the moment's stretch (cleanframe.ts arbitrate).
  const headlineAside =
    !props.coverStill && !!kept && frame < hookEnd && kept.some((k) => k.kind === "stamp" && frame >= k.from && frame < k.to);
  const cardAt = (i: number) =>
    // SHORT_MAP_PINS: the line's map stands in for its card where they would overlap.
    (up.maps ?? []).some((m) => m.segment === i && m.replacesCard) ||
    // GTA_KIT: the kit's overlay stands in for its line's card where they would overlap.
    (up.kit ?? []).some((k) => k.line === i && k.replacesCard) ||
    // The tracklist card stands in for its line's own card.
    props.tracklist?.segment === i ||
    // MENTION_*: an inset stands in for its beat's card (cleanframe.ts settleMentions left the card out of the spans).
    (props.mentions?.length && !allSpans.some((x) => x.key === `card${i}`))
      ? undefined
      : sceneOwnsCard(i) ? afterScene(i) : placed(`card${i}`, ...cardFrames(i));
  // SHORT_PIP: a card cut short for a picture-in-picture group (cleanframe.ts settleMentions) keeps only the stretch the
  // group leaves free, in the full chrome too.
  function cardFrames(i: number): [number, number] {
    const cut = allSpans.find((x) => x.key === `card${i}` && x.cut);
    return cut ? [cut.from, cut.to - cut.from] : [graphicWindow(i).from, graphicWindow(i).len];
  }
  // The flair, rule and source line: the opening 3 s (fading over its last 10 frames) and the loop's return to frame 0.
  // SHORT_LAYOUTS: the lower third is the opening's one line of text, so the label sits out (a rumour never opens on
  // it); a held close never returns to frame 0, so the label does not come back for it, except on a rumour, whose
  // label comes back on every close as on the card's (the rumour flag must show).
  const openShape = props.shape?.open ?? "card";
  const closeShape = props.shape?.close ?? "card";
  // The series strip occupies the rail's row only on an actual poster.
  const stripOn = poster && props.seriesCover && (
    (openShape === "card" && frame < posterEnd && !headlineAside) ||
    (closeShape === "card" && frame >= Math.max(loopStart, durationInFrames - 2 * fps))
  );
  const labelOpacity = !clean
    ? 1
    : frame >= layout.loopFrom
      ? closeShape === "hold" && !props.isRumour ? 0 : 1
      : openShape === "lower"
        ? 0
      : interpolate(frame, [OPENING_LABEL_FRAMES - 10, OPENING_LABEL_FRAMES], [1, 0], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        });
  const cleanShelf = kept
    ? {
        ...plan,
        shelf: plan.shelf.map((it, i) => {
          const k = keptSpan(kept, `shelf${i}`);
          // SHORT_VIVID: each small strip says its piece once, then the picture has the frame.
          if (props.vivid && (it.device === "gamecard" || plan.shelf.findIndex((x) => x.device === it.device) !== i))
            return { ...it, to: it.from };
          return k ? { ...it, from: k.from, to: k.to } : { ...it, to: it.from };
        }),
      }
    : plan;

  // The word moment's look (src/render/components/wordmoment): the plan's choice (src/render/wordlook.ts); a plan
  // from before the suite draws the rubber stamp, and a preview with no plan picks as the pipeline would.
  const firstStamp = props.stamps?.[0];
  const wordLook =
    W_STYLES[plan.wordLook ?? ""] ??
    W_STYLES[
      props.plan || !firstStamp
        ? DEFAULT_LOOK
        : pickWordLook(
            firstStamp,
            { year, motif: motif?.id, day: props.renderDate ?? "", seed: props.variant },
            [],
          )
    ]!;

  // Music ducks under the voice with a fast attack and a slower release, and is held (never faded out) through the tail.
  const speaking = useMemo(() => {
    const on = new Uint8Array(durationInFrames + 1);
    for (const w of words) {
      const a = Math.max(0, Math.floor((w.start - 0.06) * fps));
      const b = Math.min(durationInFrames, Math.ceil((w.end + 0.3) * fps));
      for (let f = a; f <= b; f++) on[f] = 1;
    }
    return on;
  }, [words, fps, durationInFrames]);
  // The bed under the voice (src/render/musicplan.ts bedEnvelope): no pumping between sentences.
  const bedLevels = useMemo(
    () => bedEnvelope(speaking, fps, 0.085, 0.13),
    [speaking, fps],
  );
  // CHARACTER_QUOTES: the game's own lines, in the silences the narration left for them; the bed dips under them too.
  const quoteSpans = (props.quotes ?? []).map((q) => ({
    q,
    from: Math.round(q.start * fps),
    frames: Math.max(1, Math.round(q.seconds * fps)),
  }));
  const musicVolume = (f: number) => {
    const fadeIn = interpolate(f, [0, 12], [0, 1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });
    return (
      fadeIn *
      (bedLevels[Math.min(durationInFrames, Math.max(0, f))] ?? 0.085) *
      quoteBedFactor(quoteSpans, f) *
      // SHORT_SOUND_PLAN=sparse: the bed dips through the silence beat before the verdict.
      silenceDipAt(plan.silences, f) *
      // GAME_AUDIO_BED: the music steps back where the game itself is heard.
      (props.gameBed ? musicDipAt(props.gameBed.spans, f, fps, props.gameBed.dip) : 1)
    );
  };

  return (
    <AbsoluteFill style={{ backgroundColor: COLOUR.ink }}>
      <ArtTrack
        plan={plan}
        images={props.images}
        clips={props.clips}
        accent={accent}
        gameTitle={props.gameTitle}
        footageCredit={props.footageCredit}
        dress={dressing.dress}
        clean={clean}
      />
      {/* SHORT_* upgrades over the picture, under the cards: the wipe, the depth type and the orbit each stand in for
          their shot's own picture (src/render/shortupgrades.ts). */}
      {(up.wipes ?? []).map((w) =>
        props.images[w.left] && props.images[w.right] ? (
          <Sequence key={w.key} from={w.from} durationInFrames={w.len} layout="none">
            <CompareWipeTall
              top={props.images[w.left]!.src}
              bottom={props.images[w.right]!.src}
              topLabel={w.leftGame}
              bottomLabel={w.rightGame}
              topPosition={focusPosition(props.images[w.left]!)}
              bottomPosition={focusPosition(props.images[w.right]!)}
              len={w.len}
              accent={accent}
            />
          </Sequence>
        ) : null,
      )}
      {(up.depthTypes ?? []).map((d) =>
        props.images[d.image]?.layers ? (
          <Sequence key={d.key} from={d.from} durationInFrames={d.len} layout="none">
            <DepthType
              layers={props.images[d.image]!.layers!}
              phrase={d.phrase}
              at={d.at}
              len={d.len}
              dir={props.variant % 2 ? -1 : 1}
              position={focusPosition(props.images[d.image]!)}
              until={d.until}
            />
          </Sequence>
        ) : null,
      )}
      {(up.orbits ?? []).map((o) =>
        props.images[o.image]?.layers?.mesh ? (
          <Sequence key={o.key} from={o.from} durationInFrames={o.len} layout="none">
            <DepthOrbit
              src={props.images[o.image]!.src}
              mesh={props.images[o.image]!.layers!.mesh!}
              aspect={props.images[o.image]!.aspect}
              len={o.len}
              dir={o.dir}
            />
          </Sequence>
        ) : null,
      )}
      {dressing.accents.map((a, k) => (
        <Sequence
          key={`acc${k}`}
          from={Math.max(0, a.at - ACCENT_LEAD)}
          durationInFrames={ACCENT_FRAMES}
          layout="none"
        >
          {a.kind === "static" ? (
            <Sequence
              from={ACCENT_LEAD - 3}
              durationInFrames={STATIC_FRAMES}
              layout="none"
            >
              <ChannelStatic variant={props.variant + k} />
            </Sequence>
          ) : (
            <CutAccent kind={a.kind} variant={props.variant + k} />
          )}
        </Sequence>
      ))}
      <TurnWipe turns={plan.turns} accent={accent} />
      {scenes.map((x, k) => (
        <Sequence key={`scene${k}`} from={x.from} durationInFrames={x.to - x.from} layout="none">
          <CodeSceneView
            planned={x}
            len={x.to - x.from}
            accent={accent}
            src={props.images.find((im) => im.aspect >= 1.2)?.src}
          />
        </Sequence>
      ))}
      {/* EVIDENCE_STYLE board mode: the stills of a mystery or lore Short pinned to the board (absent: nothing). */}
      {props.board ? (
        <BoardMode
          plan={{
            ...props.board,
            // A window gives way to a code scene drawn over its shot.
            windows: props.board.windows.filter((w) => !scenes.some((x) => x.from < w.to && x.to > w.from)),
          }}
          images={props.images}
        />
      ) : null}
      <Scrim
        profile={hasPlate && !props.images.length ? "plate" : props.vivid ? "vivid" : "footage"}
        bright={props.bright}
      />
      <Finish
        grainSrc={staticFile("grain.png")}
        vignette={props.vivid ? 0.25 : 0.55}
        bright={props.bright}
      />

      {/* The headline is fully rendered at frame 0 (the thumbnail) and returns, pixel-identical, for the loop.
          On the new-look Shorts it is a thumbnail-grade poster over the hero art (components/HookPoster.tsx). */}
      {openShape === "lower" && props.shape?.line ? (
        <Sequence durationInFrames={hookEnd} layout="none">
          <AbsoluteFill style={{ opacity: headlineAside ? 0 : 1 }}>
            <LowerLine text={props.shape.line} accent={accent} frames={hookEnd} />
          </AbsoluteFill>
        </Sequence>
      ) : null}
      {openShape !== "card" ? null : (
      <Sequence durationInFrames={posterEnd} layout="none">
        {/* On a clean Short the headline steps aside while a word moment holds, then comes back. */}
        <AbsoluteFill style={{ opacity: headlineAside ? 0 : 1 }}>
        {poster ? (
          <HookPoster
            headline={props.headline}
            accent={accent}
            gameTitle={props.gameTitle}
            heroSrc={poster}
            cutSrc={props.heroCut?.fg}
            cutX={props.heroCut?.x}
            durationInFrames={posterEnd}
            vivid={props.vivid}
            heroPosition={props.images[plan.heroIndex] ? focusPosition(props.images[plan.heroIndex]!) : undefined}
            series={props.seriesCover}
          />
        ) : (
          <HookHeadline
            headline={props.openingWords ?? props.headline}
            accent={accent}
            gameTitle={props.gameTitle}
            durationInFrames={posterEnd}
          />
        )}
        </AbsoluteFill>
      </Sequence>
      )}
      {loopStart < durationInFrames && closeShape === "card" ? (
        <Sequence
          from={Math.max(loopStart, durationInFrames - 2 * fps)}
          durationInFrames={Math.min(durationInFrames - loopStart, 2 * fps)}
          layout="none"
        >
          {poster ? (
            <HookPoster
              headline={props.headline}
              accent={accent}
              gameTitle={props.gameTitle}
              heroSrc={poster}
              cutSrc={props.heroCut?.fg}
            cutX={props.heroCut?.x}
              durationInFrames={Number.POSITIVE_INFINITY}
              vivid={props.vivid}
              heroPosition={props.images[plan.heroIndex] ? focusPosition(props.images[plan.heroIndex]!) : undefined}
              series={props.seriesCover}
            />
          ) : (
            <HookHeadline
              headline={props.openingWords ?? props.headline}
              accent={accent}
              gameTitle={props.gameTitle}
              durationInFrames={Number.POSITIVE_INFINITY}
            />
          )}
        </Sequence>
      ) : null}

      {thenYears.map((y, k) => (
        <Sequence key={`then${k}`} from={y.from} durationInFrames={y.len} layout="none">
          <ThenYear year={y.year} accent={accent} />
        </Sequence>
      ))}
      {props.segments.map((s, i) =>
        (s.kind === "beat" || s.kind === "take") && cardAt(i) ? (
          <Sequence
            key={i}
            from={cardAt(i)!.from}
            durationInFrames={cardAt(i)!.len}
            layout="none"
          >
            <LookContext.Provider value={lookOf(i)}>
            {s.explainer && explainerShown(i) ? (
              <ExplainerShot
                e={s.explainer}
                len={cardAt(i)!.len}
                fps={fps}
                accent={cardAccent(i)}
                backdrop={resolveSrc(props.images.find((im) => im.aspect >= 1.2)?.src ?? null) ?? undefined}
                seed={props.variant + i}
                words={words
                  .filter((w) => w.start >= cardAt(i)!.from / fps - 0.05 && w.start < (cardAt(i)!.from + cardAt(i)!.len) / fps)
                  .map((w) => ({ text: w.text, start: w.start - cardAt(i)!.from / fps, end: w.end - cardAt(i)!.from / fps }))}
              />
            ) : vstyleOf.get(i) && cardData(s) ? (
              <div
                style={
                  vstyleOf.get(i)!.frame === "full"
                    ? { position: "absolute", inset: 0 }
                    : {
                        position: "absolute",
                        left: VBOX.left,
                        top: VBOX.top,
                        width: VBOX.width,
                        height: VBOX.height,
                      }
                }
              >
                {React.createElement(vstyleOf.get(i)!.component, {
                  // The same data the look was fitted on: a dated timeline's rows are made from its dates.
                  v: cardData(s)!,
                  storyYear: storyYearOf(
                    { kind: s.visual!.kind, primary: s.visual!.primary, secondary: s.visual!.secondary, items: [] },
                    madeYear,
                  ),
                  len: cardAt(i)!.len,
                  accent: cardAccent(i),
                  variant: props.variant + i,
                  src: props.images.find((im) => im.aspect >= 1.2)?.src,
                  year,
                })}
              </div>
            ) : (
              <FactCard
                segment={s}
                accent={cardAccent(i)}
                takeLabel={theme.takeLabel}
                durationInFrames={cardAt(i)!.len}
                renderDate={props.renderDate}
                images={props.images}
                rankTotal={rankTotal}
                entryTop={clean ? ENTRY_CARD_TOP : ENTRY_CARD_TOP_CHROME}
                beatIndex={beatIndexOf[i]}
                steamPrices={props.steam?.prices}
                quickFigures={props.quickFigures}
                chrono={props.chrono}
                box3d={up.box3d}
              />
            )}
            </LookContext.Provider>
          </Sequence>
        ) : null,
      )}
      {/* SHORT_MAP_PINS: the game's map, full frame over its line, the pin landing on the place's word. */}
      {(up.maps ?? []).map((m) =>
        m.graphic.gameMap.src ? (
          <Sequence key={m.key} from={m.from} durationInFrames={m.len} layout="none">
            <LookContext.Provider value={lookOf(m.segment)}>
              <GameMap3DShort
                g={{ kind: "map", primary: m.graphic.primary, secondary: m.graphic.secondary, items: m.graphic.items, gameMap: m.graphic.gameMap }}
                len={m.len}
              />
            </LookContext.Provider>
          </Sequence>
        ) : null,
      )}
      {/* GTA_KIT: the kit's place card, cash readout or head-to-head over its line (src/render/gtakit.ts). */}
      {(up.kit ?? []).map((k) => (
        <Sequence key={k.key} from={k.from} durationInFrames={k.len} layout="none">
          <KitOverlay m={k} tall accent={accent} />
        </Sequence>
      ))}
      {/* SHORT_BLENDER: the number one's 3D podium opens its entry; its card follows. */}
      {(up.blender ?? []).map((b) =>
        b.src ? (
          <Sequence key={b.key} from={b.from} durationInFrames={b.len} layout="none">
            <ShortBlenderClip src={b.src} len={b.len} />
          </Sequence>
        ) : null,
      )}

      {(plan.craft?.fillers ?? []).map((f, k) =>
        placed(`fill${k}`, f.from, f.len) ? (
        <Sequence key={`fill${k}`} from={placed(`fill${k}`, f.from, f.len)!.from} durationInFrames={placed(`fill${k}`, f.from, f.len)!.len} layout="none">
          <VFiller f={{ ...f, len: placed(`fill${k}`, f.from, f.len)!.len }} seed={props.variant + k} src={props.images.find((im) => im.aspect >= 1.2)?.src} />
        </Sequence>
        ) : null,
      )}
      {(plan.craft?.moves ?? []).map((m, k) =>
        m.kind === "freeze" && placed(`freeze${k}`, m.at, m.hold + 8) ? (
          <Sequence key={`frz${k}`} from={m.at} durationInFrames={m.hold + 8} layout="none">
            <VFreezeLabel label={m.label} hold={m.hold} seconds={m.at / fps} accent={accent} />
          </Sequence>
        ) : null,
      )}

      {peopleKept.map((k) => {
        const g = rows.find((r) => r.key === k.key);
        if (k.kind === "people" && g)
          return (
            <Sequence key={k.key} from={k.from} durationInFrames={k.to - k.from} layout="none">
              <PeopleRow group={g} from={k.from} len={k.to - k.from} accent={accent} />
            </Sequence>
          );
        const mention = k.kind === "mention" ? props.mentions?.find((x) => x.key === k.key) : undefined;
        if (mention)
          return (
            <Sequence key={k.key} from={k.from} durationInFrames={k.to - k.from} layout="none">
              <MentionInsetView m={mention.m} len={k.to - k.from} accent={accent} layout="short" anchor={mention.anchor} />
            </Sequence>
          );
        if (k.kind === "tracklist" && props.tracklist)
          return (
            <Sequence key={k.key} from={k.from} durationInFrames={k.to - k.from} layout="none">
              <TracklistCard t={props.tracklist} len={k.to - k.from} accent={accent} />
            </Sequence>
          );
        return null;
      })}
      {/* EVIDENCE_STYLE: the date cards, the case card and the red stamps, on their words (absent: nothing). */}
      {props.board ? <BoardMarks plan={props.board} musicSrc={props.musicSrc} /> : null}
      {/* WAVE15 PRESS_COLLAGE: Vox-style animated press-clipping B-roll timed to citations. */}
      {(props.pressCollages ?? []).map((pc, i) => {
        const from = Math.max(0, Math.round(pc.start * fps));
        const len = Math.max(15, Math.round(pc.seconds * fps));
        return (
          <Sequence key={`press${i}`} from={from} durationInFrames={len} layout="none">
            <PressCollage
              outlet={pc.outlet}
              headline={pc.headline}
              highlight={pc.highlight}
              dateline={pc.dateline}
              excerpt={pc.excerpt}
              accent={accent}
              layout="short"
              frames={len}
            />
          </Sequence>
        );
      })}
      {(props.stamps ?? []).map((st, i) => (up.depthTypes ?? []).some((d) => d.stamp === i) ? null : (
        <Sequence
          key={`stamp${i}`}
          from={placed(`stamp${i}`, Math.round(st.at * fps), STAMP_FRAMES)?.from ?? Math.round(st.at * fps)}
          durationInFrames={STAMP_FRAMES}
          layout="none"
        >
          {React.createElement(wordLook.component, {
            stamp: { ...st, tone: st.tone as Tone | undefined },
            hold: STAMP_FRAMES,
            top: props.vivid ? 760 : 930,
            size: props.vivid ? 170 : 104,
            variant: props.variant,
          })}
        </Sequence>
      ))}
      {/* The shelf steps back while a stamp holds the band, so the two never overlap. */}
      <AbsoluteFill style={{ opacity: inScene || frame < replyFrames ? 0 : clean ? 1 : shelfLevel() }}>
        <Shelf
          plan={cleanShelf}
          accent={accent}
          isRumour={props.isRumour}
          images={props.images}
          gameTitle={props.gameTitle}
          gameSubtitle={props.gameSubtitle}
        />
      </AbsoluteFill>

      <TopBar
        chip={props.ownWork ? "" : theme.chip}
        accent={accent}
        isRumour={props.isRumour}
        attribution={props.attribution}
        logoSrc={resolveSrc(props.logoSrc)}
        reserveRight={props.mascot ? 1016 - PIP_SHORT.left + 12 : 0}
        labelOpacity={labelOpacity}
      />
      {props.ownWork && !props.mascot ? <LiveProofBadge format="short" /> : null}
      {/* LOGO_ON_WORD (src/render/companion.ts): a company's mark beside the headline or a word moment that holds its
          word, in the top corner opposite the logo (cleanframe.ts settleMentions and arbitrate placed it; it gives way to all but its host). */}
      {(kept ?? allSpans)
        .filter((k) => k.kind === "companion")
        .map((k) => {
          const mention = props.mentions?.find((x) => x.key === k.key);
          return mention ? (
            <Sequence key={`ride-${k.key}`} from={k.from} durationInFrames={k.to - k.from} layout="none">
              <MentionCompanionView m={mention.m} len={k.to - k.from} accent={accent} />
            </Sequence>
          ) : null;
        })}
      {/* Pip the mascot test (props.mascot): in the brand band beside the logo row, clear of the Shorts header
          above, the hero picture, the captions and the right-hand rail. Only at his two or three moments
          (src/render/mascot.ts): the reveal, the joke or twist and the verdict; he never talks. */}
      {pipShown.length ? <PipReactions moments={pipShown} /> : null}
      {clean || stripOn ? null : (
        <ProgressRail
          segments={props.segments}
          accent={accent}
          totalFrames={durationInFrames}
        />
      )}
      {/* The cover still (SHORT_FULL_COVER) carries the headline alone: a caption at frame 0 is a fragment of a line. */}
      {props.coverStill || inQuote(quoteSpans, frame) ? null : <Captions
        pages={pages}
        accent={accent}
        emphasis={emphasis}
        blankFromFrame={durationInFrames - 6}
        desk={
          deskIndex >= 0
            ? {
                start: segmentStarts[deskIndex]! / fps,
                end: segmentEnds[deskIndex]! / fps,
                name: props.deskName ?? "THE DESK",
              }
            : undefined
        }
      />}
      {props.reply && replyFrames > 0 ? (
        <Sequence from={0} durationInFrames={replyFrames} layout="none">
          <CommentCard handle={props.reply.handle} text={props.reply.text} frames={replyFrames} accent={accent} />
        </Sequence>
      ) : null}
      {motif?.card && stingOn && stingAt && (!kept || (keptSpan(kept, "sting")?.from === stingAt.from && keptSpan(kept, "sting")?.to === stingAt.from + stingAt.frames)) ? (
        <Sequence from={stingAt.from} durationInFrames={stingAt.frames} layout="none">
          <MotifSting frames={stingAt.frames}>
            {/* Joined part-way through its build so the second shows the look already standing. */}
            <Sequence from={-40} layout="none">
              {React.createElement(motif.card, {
                heading: props.gameTitle,
                kicker: theme.chip,
                game: props.gameTitle,
                year: year ? String(year) : undefined,
                pictures: collagePictures
                  .map((im) => im.src)
                  .slice(0, 6),
                frames: Math.max(120, stingAt.frames + 50),
                variant: props.variant,
              })}
            </Sequence>
          </MotifSting>
        </Sequence>
      ) : null}

      {shortMix({
        fps,
        durationInFrames,
        turns: plan.turns,
        soundPlan: plan.soundPlan,
        existingCues: plan.sfx,
        quiet: [
          ...quoteSpans.map(q => ({ from: q.from, to: q.from + q.frames })),
          ...(plan.silences ?? []),
        ],
        pressCollages: props.pressCollages,
        showLiveProofBadge: Boolean(props.ownWork && !props.mascot),
        cameraMoveFrames: (plan.craft?.moves ?? []).map(m => m.at),
        statCardFrames: props.segments.flatMap((s, i) => {
          if (!s.visual || !["stat", "score", "price", "compare", "bar"].includes(s.visual.kind)) return [];
          const card = cardAt(i);
          return card && card.len > 0 ? [card.from] : [];
        }),
      }).map((cue, i) => (
        <Sequence
          key={`sfx${i}`}
          from={cue.frame}
          durationInFrames={Math.max(
            1,
            Math.min(3 * fps, durationInFrames - cue.frame),
          )}
          layout="none"
        >
          <Audio
            src={staticFile(inKey(cue.file, props.musicSrc))}
            volume={(f) =>
              cue.volume *
              (speaking[Math.min(durationInFrames, cue.frame + f)]
                ? UNDER_VOICE
                : 1) *
              (inQuote(quoteSpans, cue.frame + f) ? 0 : 1)
            }
          />
        </Sequence>
      ))}

      {quoteSpans.map(({ q, from, frames }, k) => (
        <Sequence key={`quote${k}`} from={from} durationInFrames={frames} layout="none">
          <QuoteMoment src={q.src} speaker={q.speaker} text={q.text} credit={q.credit} mode={q.mode} frames={frames} accent={accent} />
        </Sequence>
      ))}

      {props.audioSrc ? <Audio src={props.audioSrc} /> : null}
      {/* GAME_AUDIO_BED: the footage's own sound, already ducked, cut and faded (src/assets/gameaudio.ts). */}
      {props.gameBed ? <Audio src={props.gameBed.src} /> : null}
      {props.musicSrc ? (
        <Audio src={resolveSrc(props.musicSrc)!} volume={musicVolume} loop loopVolumeCurveBehavior="extend" />
      ) : null}
      <span style={{ display: "none" }}>{frame}</span>
    </AbsoluteFill>
  );
};

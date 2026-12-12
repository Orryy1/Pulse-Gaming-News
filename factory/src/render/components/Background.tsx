import { safeScale } from "../safetransform.ts";
import { DepthCam } from "./DepthCam.tsx";
import { depthCamPlan } from "../depthcam.ts";
import React from "react";
import {
  AbsoluteFill,
  Img,
  OffthreadVideo,
  Sequence,
  interpolate,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import type { ShortImage, ShortClip } from "../props.ts";
import type { RenderPlan } from "../plan.ts";
import { shotAt } from "../plan.ts";
import { COLOUR } from "../brand.ts";
import {
  creditFade,
  cutPunch,
  moveTransform,
  turnSweep,
  type MovePreset,
} from "../motion.ts";
import { BANDS, CREDIT_TOP, SAFE, WIDTH } from "../layout.ts";
import { BODY } from "./fonts.ts";
import { FILL_LABEL } from "../../gpuvis/label.ts";
import { CrtLook, VhsLook } from "./Retro.tsx";
import { ShotCamera } from "./CameraMoves.tsx";
import { VPhotoShot } from "./vertical/craft.tsx";
import type { CutMove, ShotMove } from "../camera.ts";
import type { PhotoTreatment } from "../photoplan.ts";
import { CLIP_ZOOM, cropAt, cropPosition } from "../smartcrop.ts";
import { SHORT_DEPTH_LAYERS, shortDepthTransform } from "../shortdepth.ts";

/** The new-look dressing of a Short's shots (src/render/Short.tsx): punch-ins and an old game's period looks. */
export interface ShotDressing {
  /** Per shot index: the absolute frame its picture jumps a tenth closer, on a key word. */
  punches: Map<number, number>;
  /** Per shot index: the tape or tube look of an old game. */
  looks: Map<number, "vhs" | "crt">;
  /** Per shot index: a real photo's treatment (src/render/shortcraft.ts), drawn in place of the plain still. */
  photos?: Map<number, { treatment: PhotoTreatment; seed: number }>;
  /** Per shot index: the craft camera's push through the cut into or out of it, or its freeze-frame. */
  camera?: Map<number, { into?: CutMove; out?: CutMove; move?: ShotMove }>;
}

/** Ink field with the game title and an amber rule: shown only when a shot has no media. */
export const BrandPlate: React.FC<{ accent: string; title: string }> = ({
  accent,
  title,
}) => {
  const frame = useCurrentFrame();
  const rule = interpolate(frame, [0, 12], [0, 1], {
    extrapolateRight: "clamp",
  });
  const gridShift = (frame * 0.8) % 120;
  return (
    <AbsoluteFill
      style={{
        background: `radial-gradient(120% 70% at 50% 0%, #16161c 0%, ${COLOUR.ink} 55%, #050507 100%)`,
        overflow: "hidden",
      }}
    >
      <div
        style={{
          position: "absolute",
          inset: -240,
          top: "48%",
          backgroundImage:
            "linear-gradient(rgba(255,255,255,0.04) 2px, transparent 2px), linear-gradient(90deg, rgba(255,255,255,0.04) 2px, transparent 2px)",
          backgroundSize: "120px 120px",
          transform: `perspective(900px) rotateX(58deg) translateY(${gridShift}px)`,
          transformOrigin: "50% 100%",
        }}
      />
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: 0,
          height: 6,
          background: `linear-gradient(90deg, ${accent}, transparent)`,
          opacity: 0.9,
        }}
      />
      <div
        style={{
          position: "absolute",
          left: SAFE.left,
          top: 1040,
          width: 952 * rule,
          height: 4,
          background: accent,
        }}
      />
      <div
        style={{
          position: "absolute",
          left: SAFE.left,
          top: 1064,
          fontFamily: BODY,
          fontWeight: 800,
          fontSize: 32,
          letterSpacing: 2,
          color: COLOUR.muted,
          textTransform: "uppercase",
          opacity: rule,
        }}
      >
        {title}
      </div>
    </AbsoluteFill>
  );
};

const footageFilter = "contrast(1.08) saturate(1.16) brightness(1.02)";
// Trailer clips are zoomed so the strip where burned-in subtitles and letterbox
// bars live (the bottom tenth) never shows; the picture keeps its centre.
const SUBTITLE_CROP = CLIP_ZOOM;

/** Where a wide still sits in the vertical crop: the crop centred on its subject where one was found. */
export function focusPosition(image: ShortImage): string | undefined {
  const fx = image.focusX;
  if (fx === undefined || !(image.aspect > 0.5625)) return undefined;
  const w = 0.5625 / image.aspect; // the share of the picture's width a 9:16 crop shows
  const left = Math.min(1 - w, Math.max(0, fx - w / 2));
  return `${((left / (1 - w)) * 100).toFixed(1)}% 50%`;
}

/** Full-bleed cover crop with one ambient move. */
export const Still: React.FC<{
  image: ShortImage;
  durationFrames: number;
  move: MovePreset;
  /** The shot's place in the Short: PARALLAX_DEEP's path, direction and lens vary by it. */
  index?: number;
}> = ({ image, durationFrames, move, index = 0 }) => {
  const frame = useCurrentFrame();
  const p = Math.min(1, frame / Math.max(1, durationFrames));
  const m = moveTransform(move, p);
  const punch = cutPunch(frame);
  // PARALLAX_DEEP: the still filmed as a 3D photo, cropped round its subject (components/DepthCam.tsx).
  if (image.layers?.mesh) {
    return (
      <AbsoluteFill style={{ transform: `scale(${punch})` }}>
        <DepthCam
          src={image.src}
          mesh={image.layers.mesh}
          aspect={image.aspect}
          len={durationFrames}
          plan={depthCamPlan(index, durationFrames)}
          focusX={image.focusX ?? 0.5}
        />
      </AbsoluteFill>
    );
  }
  // SHORT_PARALLAX: the still's depth layers drift at their own speeds, nearer faster, so it moves like footage.
  if (image.layers) {
    const layers = image.layers;
    const dir = image.src.length % 2 ? 1 : -1;
    return (
      <AbsoluteFill style={{ overflow: "hidden" }}>
        {SHORT_DEPTH_LAYERS.map(({ key, k }) => {
          const t = shortDepthTransform(k, p, dir, m, WIDTH);
          return (
            <Img
              key={key}
              src={layers[key]}
              style={{
                position: "absolute",
                inset: 0,
                width: "100%",
                height: "100%",
                objectFit: "cover",
                objectPosition: focusPosition(image),
                filter: footageFilter,
                transform: `scale(${t.scale * punch}) translate(${t.x}px, ${t.y}px)`,
              }}
            />
          );
        })}
      </AbsoluteFill>
    );
  }
  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      <Img
        src={image.src}
        style={{
          width: "100%",
          height: "100%",
          objectFit: "cover",
          objectPosition: focusPosition(image),
          filter: footageFilter,
          transform: `scale(${m.scale * punch}) translate(${m.x}px, ${m.y}px)`,
        }}
      />
    </AbsoluteFill>
  );
};

/** Pre-blurred plate behind framed footage; a dark field when none was generated. */
const Plate: React.FC<{ blurSrc?: string | null }> = ({ blurSrc }) =>
  blurSrc ? (
    <Img
      src={blurSrc}
      style={{
        position: "absolute",
        inset: 0,
        width: "100%",
        height: "100%",
        objectFit: "cover",
      }}
    />
  ) : (
    <AbsoluteFill
      style={{
        background: `radial-gradient(120% 70% at 50% 30%, #1a1a22 0%, ${COLOUR.ink} 70%)`,
      }}
    />
  );

/**
 * Footage in a 1016x572 panel over its own blurred plate. Wide store art and
 * calm shots under number cards read as a credited, framed picture instead
 * of a cropped strip.
 */
const FramedFootage: React.FC<{
  children: React.ReactNode;
  blurSrc?: string | null;
  durationFrames: number;
  move: MovePreset;
}> = ({ children, blurSrc, durationFrames, move }) => {
  const frame = useCurrentFrame();
  const p = Math.min(1, frame / Math.max(1, durationFrames));
  const m = moveTransform(move === "settle" ? "settle" : "pushIn", p);
  const rise = interpolate(frame, [0, 12], [24, 0], {
    extrapolateRight: "clamp",
  });
  const pop = interpolate(frame, [0, 12], [0.96, 1], {
    extrapolateRight: "clamp",
  });
  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      <Plate blurSrc={blurSrc} />
      <div
        style={{
          position: "absolute",
          left: 16,
          top: BANDS.hero[0],
          width: WIDTH - 32,
          height: 740,
          borderRadius: 16,
          overflow: "hidden",
          boxShadow:
            "0 48px 140px rgba(0,0,0,0.72), inset 0 0 0 2px rgba(255,255,255,0.18)",
          transform: `translateY(${rise}px) scale(${safeScale(pop)})`,
        }}
      >
        <div
          style={{
            width: "100%",
            height: "100%",
            transform: `scale(${m.scale - 0.04}) translate(${m.x}px, ${m.y}px)`,
            filter: footageFilter,
          }}
        >
          {children}
        </div>
      </div>
    </AbsoluteFill>
  );
};

const Clip: React.FC<{
  clip: ShortClip;
  trimFrom: number;
  framed: boolean;
}> = ({ clip, trimFrom, framed }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const punch = framed ? 1 : cutPunch(frame);
  // APPLE_SMART_CROP: full bleed, the crop follows the subject Vision found (src/render/smartcrop.ts).
  const crop = !framed && clip.crop?.path.length ? clip.crop : undefined;
  return (
    <OffthreadVideo
      src={clip.src}
      muted
      startFrom={trimFrom}
      style={{
        width: "100%",
        height: "100%",
        objectFit: "cover",
        objectPosition: crop
          ? cropPosition(crop.aspect, cropAt(crop.path, (trimFrom + frame) / fps))
          : "center 46%",
        // FACE_TOP_CROP: a wide clip has no spare height under cover, so the zoom's origin moves the window.
        transformOrigin: crop?.y === undefined ? undefined : `50% ${crop.y}%`,
        filter: framed ? undefined : footageFilter,
        transform: `scale(${punch * SUBTITLE_CROP})`,
      }}
    />
  );
};

/** "FOOTAGE: PUBLISHER · OFFICIAL TRAILER" tag in the soft margin during clip shots. */
/**
 * FILL_FRAME's label in a Short (pure): just under the original, which spans the width from y 360 (src/gpuvis/fill.ts
 * "hero"), so the label sits on the made margin; never lower than the usual credit line.
 */
export const fillLabelTop = (aspect: number): number =>
  Math.min(CREDIT_TOP, 360 + Math.round(1080 / Math.max(aspect, 0.5)) + 22);

const FootageCredit: React.FC<{ credit: string; durationFrames: number; small?: boolean; top?: number }> = ({
  credit,
  durationFrames,
  small = false,
  top = CREDIT_TOP,
}) => {
  const frame = useCurrentFrame();
  // Fades in and out over 8 frames, shorter on a short shot: overlapping fades gave Remotion a
  // non-increasing range ([0, 8, 4, 12]) and failed the whole render. The range must be strictly
  // increasing, so each fade is under half the shot; a shot under 3 frames shows no credit.
  const fade = creditFade(durationFrames);
  const o =
    fade < 1
      ? 0
      : interpolate(
          frame,
          [0, fade, durationFrames - fade, durationFrames],
          [0, 1, 1, 0],
          { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
        );
  return (
    <div
      style={{
        position: "absolute",
        left: SAFE.left,
        top,
        fontFamily: BODY,
        // Bolder and on a darker plate: the visual check kept calling the credit "very low contrast".
        fontWeight: 800,
        fontSize: small ? 21 : 27,
        letterSpacing: 2,
        color: COLOUR.paper,
        background: "rgba(11,11,14,0.88)",
        padding: "6px 12px",
        borderRadius: 6,
        textShadow: "0 2px 10px rgba(0,0,0,0.9)",
        opacity: o,
        textTransform: "uppercase",
      }}
    >
      {credit}
    </div>
  );
};

/** Executes plan.shots: the picture or clip under the current frame, framed or full-bleed. */
export const ArtTrack: React.FC<{
  plan: RenderPlan;
  images: ShortImage[];
  clips: ShortClip[];
  accent: string;
  gameTitle: string;
  footageCredit: string;
  dress?: ShotDressing;
  /** The clean frame (src/render/cleanframe.ts): every shot full-bleed, only licence-required credits on screen. */
  clean?: boolean;
}> = ({ plan, images, clips, accent, gameTitle, footageCredit, dress, clean = false }) => {
  const frame = useCurrentFrame();
  const { shot: planned, index } = shotAt(plan, frame);
  const shot = clean && planned.framed ? { ...planned, framed: false } : planned;
  const len = shot.end - shot.start;
  const media = shot.media;
  const image = media.type === "image" ? images[media.index] : undefined;
  const clip = media.type === "clip" ? clips[media.index] : undefined;
  let body: React.ReactNode;
  if (clip) {
    body = shot.framed ? (
      <FramedFootage
        blurSrc={clip.blurSrc}
        durationFrames={len}
        move={shot.move}
      >
        <Clip clip={clip} trimFrom={media.trimFrom ?? 0} framed />
      </FramedFootage>
    ) : (
      <AbsoluteFill style={{ overflow: "hidden" }}>
        <Clip clip={clip} trimFrom={media.trimFrom ?? 0} framed={false} />
      </AbsoluteFill>
    );
  } else if (image) {
    // FILL_FRAME: a wide still the plan framed over its blurred plate fills the frame instead, extended by the PC's
    // image model (src/gpuvis/fill.ts); the original sits untouched in the hero band and the margins are labelled.
    const filled = shot.framed && image.fillSrc;
    body = filled ? (
      <Still
        image={{ ...image, src: image.fillSrc!, aspect: 9 / 16, focusX: undefined, layers: undefined }}
        durationFrames={len}
        move={shot.move}
      />
    ) : shot.framed ? (
      <FramedFootage
        blurSrc={image.blurSrc}
        durationFrames={len}
        move={shot.move}
      >
        <Img
          src={image.src}
          style={{ width: "100%", height: "100%", objectFit: "cover" }}
        />
      </FramedFootage>
    ) : (
      <Still image={image} durationFrames={len} move={shot.move} index={index} />
    );
  } else {
    body = <BrandPlate accent={accent} title={gameTitle} />;
  }
  const punchAt = dress?.punches.get(index);
  if (punchAt !== undefined) {
    const p = interpolate(frame, [punchAt, punchAt + 2], [1, 1.1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });
    body = <AbsoluteFill style={{ transform: `scale(${safeScale(p)})` }}>{body}</AbsoluteFill>;
  }
  const photo = dress?.photos?.get(index);
  const photoShot = Boolean(photo && image && (image.kind === "photo" || image.kind === "portrait"));
  // The AI label only while the filled picture is what shows (a photo treatment below puts the original back).
  const fillShown = Boolean(image && shot.framed && image.fillSrc) && !photoShot;
  if (photo && image && (image.kind === "photo" || image.kind === "portrait"))
    body = (
      <VPhotoShot
        src={image.src}
        blurSrc={image.blurSrc}
        aspect={image.aspect}
        kind={image.kind}
        treatment={photo.treatment}
        seed={photo.seed}
        len={len}
        move={shot.move}
      />
    );
  const cam = dress?.camera?.get(index);
  if (cam)
    body = (
      <ShotCamera len={len} from={shot.start} fps={plan.fps} into={cam.into} out={cam.out} move={cam.move}>
        {body}
      </ShotCamera>
    );
  const look = dress?.looks.get(index);
  if (look === "vhs")
    body = (
      <VhsLook osd={false} seed={index}>
        {body}
      </VhsLook>
    );
  else if (look === "crt") body = <CrtLook>{body}</CrtLook>;
  return (
    <AbsoluteFill key={index}>
      <Sequence from={shot.start} layout="none">
        {body}
        {clip?.stock ? (
          <FootageCredit
            credit="ILLUSTRATIVE · STOCK FOOTAGE"
            durationFrames={len}
          />
        ) : fillShown ? (
          // Just under the original picture, in the AI-made margin itself: the usual credit line sits under the
          // captions' dark shade, where the 21 Nov 2026 proof render showed the label all but unreadable.
          <FootageCredit
            credit={image?.credit ? `${FILL_LABEL} · ${image.credit}` : FILL_LABEL}
            durationFrames={len}
            small={clean}
            top={fillLabelTop(image?.aspect ?? 16 / 9)}
          />
        ) : clean ? (
          (clip?.credit ?? image?.credit) ? (
            <FootageCredit credit={(clip?.credit ?? image?.credit)!} durationFrames={len} small />
          ) : null
        ) : clip && (clip.credit || footageCredit) ? (
          <FootageCredit credit={clip.credit || footageCredit} durationFrames={len} />
        ) : null}
      </Sequence>
    </AbsoluteFill>
  );
};

/** Legibility bands: dark behind the brand rows and the captions, nearly clear through the hero and the shelf. */
export const Scrim: React.FC<{
  profile?: "footage" | "card" | "plate" | "vivid";
  /** SHORT_BRIGHT: only what the small mark and the caption need; the captions carry their own heavy outline. */
  bright?: boolean;
}> = ({ profile = "footage", bright = false }) => {
  const mid = profile === "card" ? 0.22 : profile === "plate" ? 0 : 0.08;
  if (bright)
    return (
      <AbsoluteFill
        style={{
          background:
            "linear-gradient(180deg, rgba(5,5,7,0.42) 0%, rgba(5,5,7,0) 11%, rgba(5,5,7,0) 56%, rgba(5,5,7,0.45) 63%, rgba(5,5,7,0.45) 76%, rgba(5,5,7,0) 88%)",
        }}
      />
    );
  if (profile === "vivid")
    return (
      <AbsoluteFill
        style={{
          background:
            "linear-gradient(180deg, rgba(5,5,7,0.5) 0%, rgba(5,5,7,0) 16%, rgba(5,5,7,0) 62%, rgba(5,5,7,0.45) 76%, rgba(5,5,7,0.7) 100%)",
        }}
      />
    );
  return (
    <AbsoluteFill
      style={{
        background: `linear-gradient(180deg, rgba(5,5,7,0.80) 0%, rgba(5,5,7,0.10) 15.6%, rgba(5,5,7,${mid}) 18%, rgba(5,5,7,${mid}) 60%, rgba(5,5,7,0.10) 62%, rgba(5,5,7,0.70) 78%, rgba(5,5,7,0.75) 78.2%, rgba(5,5,7,0.92) 100%)`,
      }}
    />
  );
};

/** Film grain and a soft vignette under the type. */
export const Finish: React.FC<{ grainSrc: string; vignette?: number; bright?: boolean }> = ({
  grainSrc,
  vignette = 0.55,
  bright = false,
}) => {
  const frame = useCurrentFrame();
  const x = (frame * 37) % 256;
  const y = (frame * 91) % 256;
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      <AbsoluteFill
        style={{
          background:
            bright
              ? "radial-gradient(ellipse 90% 80% at 50% 45%, transparent 70%, rgba(0,0,0,0.2) 100%)"
              : `radial-gradient(ellipse 85% 70% at 50% 45%, transparent 55%, rgba(0,0,0,${vignette}) 100%)`,
        }}
      />
      <AbsoluteFill
        style={{
          backgroundImage: `url(${grainSrc})`,
          backgroundPosition: `${x}px ${y}px`,
          opacity: 0.06,
          mixBlendMode: "overlay",
        }}
      />
    </AbsoluteFill>
  );
};

/** A short rake across the picture at the hook and verdict cuts, behind all text. */
export const TurnWipe: React.FC<{ turns: number[]; accent: string }> = ({
  turns,
  accent,
}) => {
  const frame = useCurrentFrame();
  const p = turnSweep(turns, frame);
  if (p === undefined) return null;
  const x = interpolate(p, [0, 1], [-240, WIDTH + 240]);
  return (
    <AbsoluteFill style={{ overflow: "hidden", pointerEvents: "none" }}>
      <div style={{
        position: "absolute", insetBlock: 0, width: 194, left: x - 97,
        transform: "skewX(-7deg)", opacity: Math.sin(p * Math.PI) * 0.9,
        background: `linear-gradient(90deg, transparent, ${COLOUR.ink}AB 40%, transparent 40%)`,
      }}>
        <div style={{ position: "absolute", insetBlock: 0, left: 78, width: 12, background: COLOUR.paper }} />
        <div style={{ position: "absolute", insetBlock: 0, left: 98, width: 64, background: accent }} />
        <div style={{ position: "absolute", insetBlock: 0, left: 170, width: 6, background: accent }} />
      </div>
    </AbsoluteFill>
  );
};

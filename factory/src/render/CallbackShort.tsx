// The callback chain Short (CALLBACK_SHORTS, src/callbacks.ts): gameplay full screen for the whole Short, one game a
// line, captions one or two words at a time, small and centred low, a small Pulse mark and a creator's handle while
// their clip plays. No cards, no headline, no stamps: the picture carries it. The edit itself (which clip plays when,
// the heard moments with their own sound, the loop back to the opening shot) is cut beforehand into one file
// (src/callbackstep.ts); this draws the voice, the music bed and the words over it.

import React, { useMemo } from "react";
import {
  AbsoluteFill,
  Audio,
  Img,
  OffthreadVideo,
  interpolate,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { COLOUR } from "./brand.ts";
import { BODY } from "./components/fonts.ts";
import { CREDIT_TOP, SAFE, WIDTH } from "./layout.ts";
import { displayWords } from "./timeline.ts";
import { callbackCaptions } from "./callbackcaptions.ts";
import type { Word } from "../voice/elevenlabs.ts";

export type CallbackShortProps = {
  /** The cut: 1080x1920, silent except the heard moments. */
  videoSrc: string;
  voiceSrc: string | null;
  musicSrc: string | null;
  words: Word[];
  durationSeconds: number;
  /** The heard moments: the clip's own sound plays and its words are captioned in quotes. */
  heard: Array<{ start: number; end: number; words: string }>;
  /** A creator's handle while their clip is on screen. */
  credits: Array<{ start: number; end: number; text: string }>;
  accent: string;
};

export const SAMPLE_CALLBACK_SHORT: CallbackShortProps = {
  videoSrc: "",
  voiceSrc: null,
  musicSrc: null,
  words: [
    { text: "Rockstar", start: 0.1, end: 0.5 },
    { text: "kept", start: 0.55, end: 0.8 },
    { text: "one", start: 0.85, end: 1.0 },
    { text: "joke", start: 1.05, end: 1.4 },
    { text: "going.", start: 1.45, end: 1.9 },
  ],
  durationSeconds: 6,
  heard: [{ start: 2.5, end: 4, words: "Scooter brothers!" }],
  credits: [{ start: 2, end: 5, text: "@handle" }],
  accent: COLOUR.amber,
};

/** Where the caption line sits: low in the frame, above the Shorts channel row. */
export const CALLBACK_CAPTION_Y = 1390;
/** Smaller than the house caption (80 px): the reel the owner sent keeps the words out of the picture's way. */
export const CALLBACK_CAPTION_SIZE = 62;

const resolveSrc = (src: string) =>
  /^(https?:|data:|blob:)/.test(src) ? src : staticFile(src);

/** The music bed's level at a time (pure): low under the voice, silent while a clip is heard. */
export function bedVolume(
  t: number,
  heard: CallbackShortProps["heard"],
  level = 0.09,
  ramp = 0.2,
): number {
  let volume = level;
  for (const h of heard) {
    if (t >= h.start && t <= h.end) return 0;
    if (t < h.start && h.start - t < ramp)
      volume = Math.min(volume, level * (h.start - t) / ramp);
    if (t > h.end && t - h.end < ramp) volume = Math.min(volume, level * (t - h.end) / ramp);
  }
  return volume;
}

const strip = (t: string) =>
  t.replace(/^["“”]+/, "").replace(/["“”.,;:!?]+$/, "");

export const CallbackShort: React.FC<CallbackShortProps> = (props) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  const chunks = useMemo(
    () => callbackCaptions(displayWords(props.words)),
    [props.words],
  );
  const heardNow = props.heard.find((h) => t >= h.start && t < h.end);
  const chunk = heardNow
    ? undefined
    : chunks.find((c) => t >= c.start - 0.04 && t < c.end + 0.04);
  const current = chunk?.words.findLast(w => t >= w.start - .03 && t < w.end + .08);
  const credit = props.credits.find((c) => t >= c.start && t < c.end);
  const captionStyle: React.CSSProperties = {
    position: "absolute",
    left: SAFE.left,
    width: WIDTH - 2 * SAFE.left,
    top: CALLBACK_CAPTION_Y - CALLBACK_CAPTION_SIZE,
    height: CALLBACK_CAPTION_SIZE * 2,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    gap: "0 22px",
    fontFamily: BODY,
    fontWeight: 900,
    fontSize: CALLBACK_CAPTION_SIZE,
    lineHeight: 1.1,
    textTransform: "uppercase",
    WebkitTextStroke: "3px rgba(0,0,0,0.92)",
    paintOrder: "stroke fill",
    textShadow: "0 4px 18px rgba(0,0,0,0.85)",
  };
  return (
    <AbsoluteFill style={{ backgroundColor: COLOUR.ink }}>
      {props.videoSrc ? (
        <OffthreadVideo
          src={resolveSrc(props.videoSrc)}
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            objectFit: "cover",
          }}
        />
      ) : null}
      {props.voiceSrc ? <Audio src={resolveSrc(props.voiceSrc)} /> : null}
      {props.musicSrc ? (
        <Audio
          src={resolveSrc(props.musicSrc)}
          loop
          loopVolumeCurveBehavior="extend"
          volume={(f) => bedVolume(f / fps, props.heard)}
        />
      ) : null}
      {/* The Pulse mark, small, top left inside the safe band: the only brand on screen. */}
      <Img
        src={staticFile("logo.png")}
        style={{
          position: "absolute",
          left: SAFE.left,
          top: SAFE.top + 18,
          height: 64,
          opacity: 0.92,
        }}
      />
      {heardNow ? (
        <div style={captionStyle}>
          <span
            style={{ color: COLOUR.gold }}
          >{`“${strip(heardNow.words)}”`}</span>
        </div>
      ) : chunk ? (
        <div style={captionStyle}>
          {chunk.words.map((w, i) => {
            const active = w === current;
            return (
              <span
                key={i}
                style={{ position: "relative", color: active ? COLOUR.ink : COLOUR.paper,
                  WebkitTextStroke: "0", textShadow: "none", isolation: "isolate" }}
              >
                <span aria-hidden style={{position:"absolute", inset:"-2px -10px",
                  background: active ? props.accent : "rgba(11,11,14,.88)",
                  transform:"skewX(-6deg)", zIndex:-1}} />
                {strip(w.text)}
              </span>
            );
          })}
        </div>
      ) : null}
      {credit ? (
        <div
          style={{
            position: "absolute",
            left: SAFE.left,
            top: CREDIT_TOP,
            fontFamily: BODY,
            fontWeight: 800,
            fontSize: 26,
            letterSpacing: 1,
            color: COLOUR.paper,
            background: "rgba(11,11,14,0.82)",
            padding: "6px 14px",
            borderRadius: 6,
            opacity: interpolate(
              t,
              [credit.start, credit.start + 0.2],
              [0, 1],
              {
                extrapolateLeft: "clamp",
                extrapolateRight: "clamp",
              },
            ),
          }}
        >
          {credit.text}
        </div>
      ) : null}
    </AbsoluteFill>
  );
};

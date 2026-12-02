// Vox / Johnny Harris-style animated newspaper & press-clipping B-roll card for Pulse Gaming.
// Pure frame-driven Remotion component (100% deterministic, zero CSS transitions) supporting both
// 9:16 Shorts and 16:9 Long documentary layouts with an animated Pulse-orange highlighter sweep.

import React from "react";
import { AbsoluteFill, Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { BODY, DISPLAY } from "./fonts.ts";
import { safeScale } from "../safetransform.ts";

export interface PressCollageProps {
  /** Publication / outlet masthead (e.g. "BLOOMBERG", "ROCKSTAR NEWSWIRE", "EUROGAMER"). */
  outlet: string;
  /** Main editorial headline shown on the clipping. */
  headline: string;
  /** Exact substring inside `headline` to sweep with the animated highlighter bar. */
  highlight?: string;
  /** Optional dateline / kicker (e.g. "NOV 2026 · EXCLUSIVE"). */
  dateline?: string;
  /** Optional short lead copy beneath the headline for documentary texture. */
  excerpt?: string;
  /** Highlighter colour (defaults to Pulse orange #ff6b1a). */
  accent?: string;
  /** Layout aspect mode: 9:16 vertical Short or 16:9 Long documentary. */
  layout?: "short" | "long";
  /** Total frame duration of the sequence (used for clean exit motion). */
  frames?: number;
  /** Optional subtle rotation angle in degrees (default -1.6). */
  tiltDeg?: number;
}

export interface HighlightSplit {
  before: string;
  match: string;
  after: string;
}

/**
 * Pure helper: locate `highlight` case-insensitively inside `headline` so the animated
 * highlighter sweeps over the exact words (or falls back to the final 2–3 words if omitted).
 */
export function splitHighlightPhrase(headline: string, highlight?: string): HighlightSplit {
  const clean = headline.trim();
  if (!clean) return { before: "", match: "", after: "" };

  const target = (highlight ?? "").trim();
  if (target) {
    const idx = clean.toLowerCase().indexOf(target.toLowerCase());
    if (idx >= 0) {
      return {
        before: clean.slice(0, idx),
        match: clean.slice(idx, idx + target.length),
        after: clean.slice(idx + target.length),
      };
    }
  }

  const words = clean.split(/\s+/);
  if (words.length <= 2) {
    return { before: "", match: clean, after: "" };
  }
  const splitAt = Math.max(1, words.length - Math.min(3, Math.ceil(words.length / 2)));
  return {
    before: `${words.slice(0, splitAt).join(" ")} `,
    match: words.slice(splitAt).join(" "),
    after: "",
  };
}

/** Pure frame-driven highlight sweep progress (0..1) starting after the card settles. */
export function highlightSweepProgress(frame: number, startFrame = 10, sweepFrames = 14): number {
  if (sweepFrames <= 0) return frame >= startFrame ? 1 : 0;
  return interpolate(frame, [startFrame, startFrame + sweepFrames], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.cubic),
  });
}

export const PressCollage: React.FC<PressCollageProps> = ({
  outlet,
  headline,
  highlight,
  dateline = "PRESS ARCHIVE",
  excerpt,
  accent = "#ff6b1a",
  layout = "long",
  frames = 90,
  tiltDeg = -1.6,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const isShort = layout === "short";

  const enter = spring({
    frame,
    fps,
    config: { damping: 16, stiffness: 180, mass: 0.7 },
  });
  const exitStart = Math.max(16, frames - 10);
  const out = interpolate(frame, [exitStart, Math.max(exitStart + 1, frames)], [1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const sweep = highlightSweepProgress(frame, 10, 14);
  const driftY = interpolate(frame, [0, Math.max(1, frames)], [6, -6], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const rot = interpolate(enter, [0, 1], [tiltDeg - 2.2, tiltDeg]);
  const scale = interpolate(enter, [0, 1], [0.92, 1]);
  const { before, match, after } = splitHighlightPhrase(headline, highlight);

  const cardWidth = isShort ? 880 : 1220;

  return (
    <AbsoluteFill
      data-press-collage=""
      style={{
        alignItems: "center",
        justifyContent: "center",
        pointerEvents: "none",
        background:
          "radial-gradient(ellipse at center, rgba(14,16,22,0.52) 0%, rgba(5,6,10,0.82) 100%)",
        opacity: Math.min(1, enter * 1.4) * out,
      }}
    >
      <div
        style={{
          width: cardWidth,
          padding: isShort ? "44px 48px 46px" : "52px 66px 56px",
          background:
            "linear-gradient(155deg, #f7f1e3 0%, #efe6d2 56%, #e7dcc4 100%)",
          color: "#141418",
          borderRadius: 6,
          border: "1px solid rgba(20, 20, 24, 0.22)",
          boxShadow:
            "0 34px 90px rgba(0, 0, 0, 0.72), 0 8px 24px rgba(0, 0, 0, 0.45), inset 0 0 60px rgba(120, 96, 62, 0.14)",
          transform: `translateY(${(1 - enter) * 42 + driftY}px) rotate(${rot}deg) scale(${safeScale(scale)})`,
          position: "relative",
          overflow: "hidden",
        }}
      >
        {/* Subtle newsprint halftone grain lines */}
        <div
          style={{
            position: "absolute",
            inset: 0,
            backgroundImage:
              "repeating-linear-gradient(0deg, rgba(20,20,24,0.025) 0px, rgba(20,20,24,0.025) 1px, transparent 1px, transparent 4px)",
            pointerEvents: "none",
          }}
        />

        {/* Editorial masthead row */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "baseline",
            borderBottom: "3px solid #141418",
            paddingBottom: 14,
            marginBottom: 8,
            position: "relative",
          }}
        >
          <span
            style={{
              fontFamily: DISPLAY,
              fontSize: isShort ? 34 : 38,
              letterSpacing: 3,
              textTransform: "uppercase",
              color: "#141418",
            }}
          >
            {outlet}
          </span>
          <span
            style={{
              fontFamily: BODY,
              fontWeight: 800,
              fontSize: isShort ? 20 : 22,
              letterSpacing: 2.2,
              textTransform: "uppercase",
              color: "rgba(20, 20, 24, 0.62)",
            }}
          >
            {dateline}
          </span>
        </div>
        <div
          style={{
            height: 1.5,
            background: "rgba(20,20,24,0.55)",
            marginBottom: isShort ? 28 : 32,
          }}
        />

        {/* Headline with animated marker sweep */}
        <div
          style={{
            fontFamily: "Georgia, 'Times New Roman', serif",
            fontWeight: 800,
            fontSize: isShort ? 54 : 66,
            lineHeight: 1.14,
            letterSpacing: -0.6,
            color: "#121216",
            position: "relative",
          }}
        >
          <span>{before}</span>
          {match ? (
            <span
              style={{
                position: "relative",
                display: "inline",
                padding: "2px 8px",
                boxDecorationBreak: "clone",
                WebkitBoxDecorationBreak: "clone",
                backgroundImage: `linear-gradient(90deg, ${accent} 0%, ${accent} 100%)`,
                backgroundRepeat: "no-repeat",
                backgroundSize: `${Math.round(sweep * 100)}% 92%`,
                backgroundPosition: "0 72%",
                color: sweep > 0.55 ? "#0c0c10" : "#121216",
                borderRadius: 4,
              }}
            >
              {match}
            </span>
          ) : null}
          <span>{after}</span>
        </div>

        {/* Optional press excerpt */}
        {excerpt ? (
          <div
            style={{
              marginTop: 22,
              paddingTop: 18,
              borderTop: "1px solid rgba(20, 20, 24, 0.22)",
              fontFamily: BODY,
              fontWeight: 600,
              fontSize: isShort ? 24 : 26,
              lineHeight: 1.38,
              color: "rgba(20, 20, 24, 0.74)",
            }}
          >
            {excerpt}
          </div>
        ) : null}
      </div>
    </AbsoluteFill>
  );
};

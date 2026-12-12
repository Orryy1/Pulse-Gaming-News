/** Local review edit. Keep the upper centre clear for in-game counters and scores.
 * These are editorial callouts, kept distinct from spoken captions. */
import React from "react";
import { interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import {
  REVIEW_HANDLE,
  reviewBeat,
  reviewTypography,
  type ReviewCut,
  type EditTiming,
} from "./gameplay-review.ts";
import { COLOUR } from "./brand.ts";
import { BODY, DISPLAY } from "./components/fonts.ts";
import { LOW_WIDTH, SAFE } from "./layout.ts";

const shadow = "0 4px 4px rgba(0,0,0,.9), 0 5px 18px rgba(0,0,0,.85)";

export function ReviewOverlay({
  review,
  timing,
  accent,
}: {
  review: ReviewCut;
  timing: EditTiming;
  accent: string;
}) {
  const frame = useCurrentFrame(),
    { fps } = useVideoConfig();
  const t = frame / fps;
  const { hook, hookEnd, payoffAt, resultLine } = timing;
  const cue = reviewBeat(review.cues, t);
  const type = React.useMemo(() => reviewTypography(review, {hook, resultLine}), [review, hook, resultLine]);
  const note = cue ? type.cues[review.cues.indexOf(cue)] : undefined;
  const pop = interpolate(frame - payoffAt * fps, [0, 3, 7], [0.95, 1.03, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const label = {
    fontFamily: BODY,
    fontWeight: 900,
    letterSpacing: 1.1,
    fontSize: 31,
    lineHeight: 1,
    padding: "12px 17px",
  } as const;
  const base = {
    position: "absolute",
    left: SAFE.left,
    width: LOW_WIDTH,
    fontFamily: DISPLAY,
    lineHeight: 1.08,
    textTransform: "uppercase",
    color: COLOUR.paper,
  } as const;
  const hookLines = hook.split("\n");
  return (
    <>
      <div
        style={{
          position: "absolute",
          left: SAFE.left,
          top: 174,
          display: "flex",
          alignItems: "stretch",
          boxShadow: "0 4px 10px #0003",
          transform: "skewX(-5deg)",
        }}
      >
        <div style={{ ...label, fontSize: type.gameSize, display: "flex", alignItems: "center", background: accent, color: COLOUR.ink }}>
          {review.game}
        </div>
        <div style={{ ...label, background: COLOUR.ink, color: COLOUR.paper }}>
          {REVIEW_HANDLE}
        </div>
      </div>
      {t < hookEnd && (
        <div
          style={{
            ...base,
            ...(review.hookPosition === "upper" ? { top: 300 } : { bottom: 428 }),
            fontSize: type.hookSize,
            whiteSpace: "nowrap",
            textShadow: shadow,
            WebkitTextStroke: "8px #0b0b0e",
            paintOrder: "stroke fill",
            fontWeight: 400,
          }}
        >
          {hookLines.map((line, i) => (
            <div
              key={i}
              style={{
                color: i === 0 ? COLOUR.paper : accent,
                transform:
                  "translateX(" +
                  interpolate(frame, [0, 6], [i * 12, 0], {
                    extrapolateRight: "clamp",
                  }) +
                  "px)",
              }}
            >
              {line}
            </div>
          ))}
        </div>
      )}
      {note && (
        <div
          style={{
            ...base,
            bottom: 444,
            display: "flex",
            alignItems: "flex-end",
          }}
        >
          <div
            style={{
              backgroundColor: "rgba(11,11,14,.88)",
              borderLeft: "10px solid " + accent,
              color: COLOUR.paper,
              padding: "13px 22px 15px",
              fontFamily: BODY,
              fontWeight: 800,
              fontSize: note.size,
              lineHeight: 1.12,
              textTransform: "none",
              whiteSpace: "pre",
            }}
          >
            {note.lines.join("\n")}
          </div>
        </div>
      )}
      {t >= payoffAt && (
        <div
          style={{
            ...base,
            bottom: 420,
            display: "flex",
            transformOrigin: "left center",
            transform: "scale(" + pop + ") rotate(-2deg)",
          }}
        >
          <div
            style={{
              backgroundColor: accent,
              color: COLOUR.ink,
              padding: "15px 26px",
              fontSize: type.result.size,
              whiteSpace: "pre",
              boxShadow: "0 9px 0 #0B0B0E",
            }}
          >
            {type.result.lines.join("\n")}
          </div>
        </div>
      )}
    </>
  );
}

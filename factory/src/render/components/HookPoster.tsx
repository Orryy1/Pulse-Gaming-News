// A Short's opening as a thumbnail (owner, 27 Oct 2026: "we could almost by proxy set custom Shorts
// thumbnails by making the first frame ultra appealing"). Frame 0 is what YouTube most often shows for a
// Short and what a viewer meets first, so on the new-look Shorts it is built like a thumbnail: the hero art
// graded for contrast, with a separate foreground subject where available. The opening and the
// return to the same picture share the footage headline and its type geometry.

import React from "react";
import { AbsoluteFill, Img, interpolate, useCurrentFrame } from "remotion";
import { HookHeadline } from "./Overlays.tsx";
import { CONTENT_WIDTH, SAFE } from "../layout.ts";
import { ease, exitProgress } from "../motion.ts";
import { SeriesStrip } from "./SeriesStrip.tsx";
import { STRIP_HEIGHT, STRIP_TOP, type SeriesCover } from "../seriesstrip.ts";

export const HookPoster: React.FC<{
  headline: string;
  accent: string;
  gameTitle: string;
  heroSrc: string;
  cutSrc?: string;
  /** Where the subject stands across the art (0-1): the vertical crop is centred on them. */
  cutX?: number;
  durationInFrames: number;
  /** SHORT_VIVID: the art stays bright under the headline. */
  vivid?: boolean;
  heroPosition?: string;
  /** A series Short's cover strip (SERIES_COVER_STYLE=strip): the series name, its part and a verdict's price. */
  series?: SeriesCover;
}> = ({ headline, accent, gameTitle, heroSrc, cutSrc, cutX, durationInFrames, vivid, heroPosition, series }) => {
  const frame = useCurrentFrame();
  const out = exitProgress(frame, durationInFrames);
  // A slow push so the opening is never a still poster; frame 0 is the thumbnail, fully drawn. The art sits
  // lower so faces land under the headline.
  const push = interpolate(frame, [0, 90], [1.0, 1.05], {
    extrapolateRight: "clamp",
    easing: ease.out,
  });
  const crop = `${Math.round((cutX ?? 0.5) * 100)}% 40%`;
  return (
    <AbsoluteFill style={{ overflow: "hidden", opacity: out }}>
      <AbsoluteFill style={{ transform: `translateY(11%) scale(${push * 1.25})` }}>
        <Img
          src={heroSrc}
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
            // The same crop as the cut-out above it: centred under a cut-out cropped elsewhere, a close-up's face showed twice.
            objectPosition: cutSrc ? crop : heroPosition,
            filter: `brightness(${vivid ? 0.86 : 0.62}) saturate(1.3) contrast(1.15)`,
          }}
        />
        <AbsoluteFill
          style={{
            background: `linear-gradient(160deg, ${accent}66 0%, rgba(0,0,0,0) 45%, rgba(20,60,110,0.5) 100%)`,
            mixBlendMode: "overlay",
          }}
        />
        <AbsoluteFill
          style={{
            background: `radial-gradient(70% 45% at 50% 42%, ${accent}40 0%, rgba(0,0,0,0) 70%)`,
          }}
        />
        {cutSrc ? (
          // The subject lifted off the art: a touch larger and lower, a soft shadow behind (no rim, the cut-out
          // is a depth layer, not a clean outline).
          <Img
            src={cutSrc}
            style={{
              position: "absolute",
              inset: 0,
              width: "100%",
              height: "100%",
              objectFit: "cover",
              objectPosition: crop,
              transform: "translateY(4%) scale(1.07)",
              transformOrigin: "50% 100%",
              filter: "drop-shadow(0 30px 40px rgba(0,0,0,0.75)) saturate(1.15) contrast(1.08)",
            }}
          />
        ) : null}
      </AbsoluteFill>
      <AbsoluteFill
        style={{
          background:
            "linear-gradient(180deg, rgba(5,5,7,0.7) 0%, rgba(5,5,7,0.35) 30%, rgba(5,5,7,0) 50%, rgba(5,5,7,0.82) 80%, rgba(5,5,7,0.92) 100%)",
        }}
      />
      <HookHeadline
        headline={headline}
        gameTitle={gameTitle}
        accent={accent}
        durationInFrames={Number.POSITIVE_INFINITY}
      />
      {series ? (
        <SeriesStrip
          cover={series}
          left={SAFE.left}
          width={CONTENT_WIDTH}
          top={STRIP_TOP}
          height={STRIP_HEIGHT}
        />
      ) : null}
    </AbsoluteFill>
  );
};

// The main programme titles and the lower third used by every long format.
// All sizes are in the 1920 × 1080 composition's pixels.
import React, { useMemo } from "react";
import { AbsoluteFill, Img, interpolate, useCurrentFrame } from "remotion";
import { COLOUR } from "../brand.ts";
import { displayText } from "../timeline.ts";
import { entryExposure, entryFoldEnd, entryLayout, wideTitle, type WideRole } from "../widegraphics.ts";
import { Box3D } from "./Box3D.tsx";
import { BODY, DISPLAY } from "./fonts.ts";
import { LEGIBLE_SHADOW } from "./packs/fit.ts";

const { amber, ink, paper } = COLOUR;
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const arrive = (frame: number, length = 12) =>
  1 - (1 - interpolate(frame, [0, length], [0, 1], clamp)) ** 3;
const edge = "polygon(0 0,100% 0,calc(100% - 18px) 100%,0 100%)";
const label: React.CSSProperties = {
  fontFamily: BODY, fontWeight: 800, lineHeight: 1.1, textTransform: "uppercase",
};

// A cut in the leading edge of the card. Its two strokes also introduce the
// programme title and carry the motion into the compact chapter tag.
export const CutMark: React.FC<{ frame: number }> = ({ frame }) => (
  <div style={{ display: "flex", gap: 6, height: 26, margin: "0 5px", transform: "skewX(-17deg)" }}>
    {[amber, paper].map((colour, i) => (
      <div key={colour} style={{
        width: i ? 6 : 17, height: 26 * arrive(frame - i * 2, 7),
        background: colour, alignSelf: "flex-end",
      }} />
    ))}
  </div>
);

export const WideTitle: React.FC<{
  title: string;
  role: WideRole;
  frame: number;
  layout?: ReturnType<typeof wideTitle>;
}> = ({ title, role, frame, layout }) => {
  const { lines, size, width, leading } = useMemo(
    () => layout ?? wideTitle(displayText(title), role), [layout, title, role],
  );
  const hero = role === "intro" || role === "winner";
  return (
    <div style={{
      fontFamily: DISPLAY, fontSize: size, lineHeight: leading,
      maxWidth: width, textShadow: role === "tag" ? undefined : LEGIBLE_SHADOW,
    }}>
      {lines.map((line, i) => {
        const p = arrive(frame - i * 3, hero ? 16 : 10);
        return (
          <div key={i} style={{
            color: hero && i === 1 ? amber : paper, whiteSpace: "nowrap",
            opacity: p,
            translate: "0 " + ((1 - p) * 0.52) + "em",
            clipPath: p === 1 ? undefined : "inset(-20% -10% " + ((1 - p) * 100 - 15) + "% -10%)",
          }}>{line}</div>
        );
      })}
    </div>
  );
};

// The cold-open drop and the immediate hook share typography and geometry.
// Only the drop darkens the picture before the downbeat.
export const IntroTitle: React.FC<{
  title: string;
  kicker: string;
  criterion?: string;
  durationFrames: number;
  spoilers?: boolean;
  landAt?: number;
}> = ({ title, kicker, criterion, durationFrames, spoilers, landAt }) => {
  const frame = useCurrentFrame();
  const drop = landAt !== undefined;
  const t = frame - (landAt ?? 0);
  const out = interpolate(frame, [durationFrames - 15, durationFrames - 1], [1, 0], clamp);
  const rule = arrive(t, 17);
  const header = arrive(t - 4);
  const sub = arrive(t - 12);
  const sink = drop ? arrive(frame, Math.max(1, landAt)) : 1;
  return (
    <AbsoluteFill style={{ pointerEvents: "none", opacity: out }}>
      <AbsoluteFill style={{
        opacity: sink,
        background: drop
          ? "linear-gradient(102deg,rgba(9,10,14,.94),rgba(9,10,14,.75) 43%,rgba(9,10,14,.04) 95%)"
          : "linear-gradient(32deg,rgba(9,10,14,.95),rgba(9,10,14,.53) 39%,transparent 69%)",
      }} />
      <div style={{
        position: "absolute", left: 96, bottom: drop ? 284 : 150, width: 1320,
        color: paper, translate: "0 " + ((1 - out) * -18) + "px",
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: 20, marginBottom: 20 }}>
          <CutMark frame={t} />
          {spoilers ? (
            <div style={{ ...label, opacity: header, padding: "7px 24px 7px 14px",
              background: COLOUR.alert, clipPath: edge, color: ink, fontSize: 26, letterSpacing: 2 }}>
              SPOILERS AHEAD
            </div>
          ) : null}
          <div style={{ width: 154 * rule, background: amber, height: 4 }} />
        </div>
        <WideTitle title={title} role="intro" frame={t + (drop ? 0 : 3)} />
        {kicker ? (
          <div style={{
            marginTop: 26, opacity: header, fontFamily: BODY, fontWeight: 800,
            fontSize: 38, lineHeight: 1.16, textShadow: LEGIBLE_SHADOW, textWrap: "balance",
            translate: ((1 - header) * -22) + "px 0",
          }}>{displayText(kicker)}</div>
        ) : null}
        {criterion ? (
          <div style={{
            ...label, marginTop: 14, fontSize: 25, letterSpacing: 1.5, opacity: sub,
            textShadow: LEGIBLE_SHADOW, textWrap: "balance",
          }}><span style={{ color: amber }}>Criterion · </span>{displayText(criterion)}</div>
        ) : null}
      </div>
    </AbsoluteFill>
  );
};

export const EntryCard: React.FC<{
  rank: number;
  total: number;
  title: string;
  verdict: string;
  year?: string;
  platforms?: string;
  capsuleSrc: string | null;
  durationFrames: number;
  chapter?: string;
  box?: { src: string; portrait: boolean } | null;
}> = ({ rank, total, title, verdict, year, platforms, capsuleSrc, durationFrames, chapter, box }) => {
  const f = useCurrentFrame();
  const { full, tag } = entryExposure(f, durationFrames);
  const fold = 1 - (full + 1 - tag) / 2;
  const chapterCard = chapter !== undefined;
  const top = rank === 1 && !chapterCard;
  const meta = [chapter, year, platforms].filter(Boolean).join(" · ").toUpperCase();
  const layout = useMemo(
    () => entryLayout(displayText(title), meta, displayText(verdict)), [title, meta, verdict],
  );
  const badge = arrive(f, 10);
  const art = arrive(f - 4);
  const details = arrive(f - 10);
  const verdictIn = arrive(f - 15);
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      {full > 0 ? (
        <div style={{
          position: "absolute", left: 0, bottom: 0, width: 1530, height: 520,
          background: "radial-gradient(ellipse 100% 100% at 14% 96%,rgba(9,10,14,.97) 8%,rgba(9,10,14,.7) 49%,transparent 91%)",
          opacity: badge * full,
        }} />
      ) : null}
      <div style={{
        position: "absolute", left: 96, bottom: 72, height: 72 + 144 * (1 - fold),
        width: 108 + 46 * (1 - fold), clipPath: edge,
        background: top ? amber : ink, opacity: badge,
        translate: ((1 - badge) * -48) + "px 0",
      }}>
        {!top ? <div style={{ position: "absolute", inset: "0 auto 0 0", width: 7, background: amber }} /> : null}
        <div style={{
          position: "absolute", inset: "0 12px 0 0", display: "flex", alignItems: "center",
          justifyContent: "center", flexDirection: "column", gap: 13, color: top ? ink : paper,
        }}>
          {full > 0 ? (
            <>
              <div style={{
                fontFamily: DISPLAY, fontSize: rank >= 100 ? 74 : rank >= 10 ? 112 : 132,
                lineHeight: 1, opacity: full, translate: "0 " + ((1 - badge) * 42) + "px",
              }}>{rank}</div>
              <div style={{
                ...label, color: top ? ink : amber, fontSize: 18, letterSpacing: 1.4, opacity: full * art,
              }}>{chapterCard ? "CHAPTER" : "OF " + total}</div>
            </>
          ) : tag > 0 ? (
            <div style={{
              fontFamily: DISPLAY, fontSize: chapterCard ? 31 : 38,
              lineHeight: 1, whiteSpace: "nowrap", opacity: tag,
            }}>{chapterCard ? "CH " + rank : "#" + rank}</div>
          ) : null}
        </div>
      </div>
      {full > 0 ? (
        <div style={{
          position: "absolute", left: 268, bottom: 72, display: "flex", alignItems: "flex-end",
          gap: 24, opacity: full, translate: "0 " + ((1 - full) * 18) + "px",
        }}>
          {box ? (
            <Box3D src={box.src} portrait={box.portrait} title={chapter ?? title}
              year={year} platforms={platforms} height={216} len={durationFrames} startAt={5} />
          ) : capsuleSrc ? (
            <Img src={capsuleSrc} style={{
              width: 144, height: 216, objectFit: "cover", opacity: art,
              boxShadow: "0 12px 30px rgba(0,0,0,.45)", translate: "0 " + ((1 - art) * 16) + "px",
            }} />
          ) : null}
          <div style={{ width: 864 }}>
            {meta ? (
              <div style={{
                ...label, fontSize: layout.meta.size, color: paper, letterSpacing: 1,
                marginBottom: 12, opacity: details, textShadow: LEGIBLE_SHADOW,
                overflowWrap: "anywhere", textWrap: "balance",
              }}>{layout.meta.lines.map((line, i) => <div key={i}>{line}</div>)}</div>
            ) : null}
            <WideTitle title={title} role="entry" frame={f - 4} layout={layout.title} />
            {verdict ? (
              <div style={{
                ...label, display: "inline-block", boxSizing: "border-box", maxWidth: 854,
                fontSize: layout.verdict.size, letterSpacing: 1, background: top ? paper : amber,
                color: ink, padding: "8px 34px 8px 16px", marginTop: 12, clipPath: edge,
                overflowWrap: "anywhere", textWrap: "balance",
                translate: ((1 - verdictIn) * -22) + "px 0", opacity: verdictIn,
              }}>{layout.verdict.lines.map((line, i) => <div key={i}>{line}</div>)}</div>
            ) : null}
          </div>
        </div>
      ) : null}
      {tag > 0 ? (
        <div style={{
          position: "absolute", left: 188, bottom: 72, height: 72,
          display: "flex", alignItems: "center", padding: "0 34px 0 25px",
          background: "rgba(11,11,14,.86)", opacity: tag, clipPath: "polygon(18px 0,100% 0,calc(100% - 18px) 100%,0 100%)",
          translate: ((1 - tag) * 20) + "px 0",
        }}>
          <WideTitle title={title} role="tag" frame={f - entryFoldEnd(durationFrames) + 7} />
        </div>
      ) : null}
    </AbsoluteFill>
  );
};

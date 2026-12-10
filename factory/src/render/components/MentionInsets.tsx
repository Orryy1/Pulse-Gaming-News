// Mention insets (src/render/mentions.ts): a small picture of the exact thing the narration names, popping in on its
// word. One block per inset, top right (the people insets' place in a Short; under the credit line, larger, in a long
// video). No sound: an inset arriving is silent (the sparse sound plan keeps its effects for the edit's own moments).

import React from "react";
import {
  Img,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { COLOUR } from "../brand.ts";
import { BODY, DISPLAY } from "./fonts.ts";
import { SPRING } from "../motion.ts";
import { platformColour } from "./cards/helpers.ts";
import {
  insetFrame,
  PIP_GAP,
  PIP_ROW,
  pipWidths,
  SHORT_PIP_EDGE,
  SHORT_PIP_TOP,
  shortPipScale,
  type MentionInset,
  type MentionLayout,
  type MentionPicture,
} from "../mentions.ts";

import { COMPANION, companionBox } from "../companion.ts";

// The group geometry lives with the schedule (pure, so the pipeline's face check measures the same box).
export { PIP_ROW, pipWidths };

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const PANEL = "rgba(11,11,14,0.88)";
const SHADOW = "0 22px 50px rgba(0,0,0,0.6)";

/** The name strip under a picture: the name (shrunk to fit), a second line, and the credit when one is owed. */
const NameStrip: React.FC<{ p: MentionPicture; width: number }> = ({
  p,
  width,
}) => {
  const size = Math.max(
    24,
    Math.min(40, Math.floor(width / (Math.max(7, p.label.length) * 0.5))),
  );
  return (
    <div
      style={{
        marginTop: 10,
        padding: "8px 12px 7px",
        borderRadius: 14,
        background: PANEL,
        textAlign: "center",
        width,
        boxSizing: "border-box",
      }}
    >
      <div
        style={{
          fontFamily: DISPLAY,
          fontSize: size,
          lineHeight: 1.05,
          color: COLOUR.paper,
          textTransform: "uppercase",
          display: "-webkit-box",
          WebkitLineClamp: 2,
          WebkitBoxOrient: "vertical",
          overflow: "hidden",
        }}
      >
        {p.label}
      </div>
      {p.sub ? (
        <div
          style={{
            marginTop: 3,
            fontFamily: BODY,
            fontWeight: 800,
            fontSize: 17,
            letterSpacing: 2,
            color: COLOUR.muted,
          }}
        >
          {p.sub}
        </div>
      ) : null}
      {p.credit ? (
        <div
          style={{
            marginTop: 3,
            fontFamily: BODY,
            fontWeight: 600,
            fontSize: 14,
            lineHeight: 1.15,
            color: "rgba(245,245,242,0.7)",
            maxHeight: 34,
            overflow: "hidden",
          }}
        >
          {p.credit}
        </div>
      ) : null}
    </div>
  );
};

/** A framed picture: a game's capsule (tall), a character's art or a place (square). */
const Framed: React.FC<{
  src: string;
  width: number;
  height: number;
  accent: string;
  contain?: boolean;
}> = ({ src, width, height, accent, contain }) => (
  <div
    style={{
      width,
      height,
      borderRadius: 24,
      overflow: "hidden",
      border: `5px solid ${accent}`,
      boxShadow: SHADOW,
      background: COLOUR.ink,
      boxSizing: "border-box",
    }}
  >
    <Img
      src={src}
      style={{
        width: "100%",
        height: "100%",
        objectFit: contain ? "contain" : "cover",
      }}
    />
  </div>
);

/**
 * A picture-in-picture group (LONG_PIP, SHORT_PIP): the thing itself (a cutout, or whole on a clean light card), its
 * logo on a light card and a game's box art in the accent frame, popping in one after another, one name strip under
 * the row.
 */
const PipGroup: React.FC<{
  m: MentionInset;
  accent: string;
  pop: (k: number) => number;
}> = ({ m, accent, pop }) => {
  const pics = m.pictures.slice(0, 3);
  const widths = pipWidths(pics);
  const gap = PIP_GAP;
  const rowWidth = widths.reduce((a, b) => a + b, 0) + gap * Math.max(0, pics.length - 1);
  const credit = pics.find((p) => p.credit)?.credit;
  const enter = (k: number) => ({
    opacity: Math.min(1, pop(k * 1.2) * 1.4),
    transform: `translateY(${(1 - pop(k * 1.2)) * 26}px) scale(${0.92 + 0.08 * pop(k * 1.2)})`,
  });
  const card = (k: number, p: MentionPicture, w: number) => {
    if (p.role === "box")
      return (
        <div key={k} style={enter(k)}>
          <Framed src={p.src} width={w} height={PIP_ROW} accent={accent} />
        </div>
      );
    if (p.cutout)
      return (
        <div key={k} style={{ ...enter(k), width: w, height: PIP_ROW }}>
          <Img
            src={p.src}
            style={{ width: "100%", height: "100%", objectFit: "contain", filter: "drop-shadow(0 18px 30px rgba(0,0,0,0.65))" }}
          />
        </div>
      );
    const pad = p.role === "logo" ? 18 : 10;
    return (
      <div
        key={k}
        style={{
          ...enter(k),
          width: w,
          height: PIP_ROW,
          padding: pad,
          boxSizing: "border-box",
          borderRadius: 22,
          background: "rgba(245,245,242,0.97)",
          border: `5px solid ${p.role === "logo" ? accent : "rgba(245,245,242,0.97)"}`,
          boxShadow: SHADOW,
        }}
      >
        <Img src={p.src} style={{ width: "100%", height: "100%", objectFit: "contain" }} />
      </div>
    );
  };
  return (
    <div style={{ width: rowWidth }}>
      <div style={{ display: "flex", gap, alignItems: "flex-end" }}>
        {pics.map((p, k) => card(k, p, widths[k]!))}
      </div>
      <div style={enter(pics.length)}>
        <NameStrip p={{ src: "", label: m.label ?? pics[0]?.label ?? "", ...(credit ? { credit } : {}) }} width={rowWidth} />
      </div>
    </div>
  );
};

/** What one inset draws, at the Short's sizes (the long video scales the whole block). */
const Body: React.FC<{
  m: MentionInset;
  accent: string;
  frame: number;
  fps: number;
}> = ({ m, accent, frame, fps }) => {
  const pop = (k: number) =>
    spring({ frame: frame - k * 5, fps, config: SPRING.POP });
  if (m.kind === "game") {
    const two = m.pictures.length > 1;
    const w = two ? 270 : 300;
    return (
      <div style={{ display: "flex", gap: 20, alignItems: "flex-start" }}>
        {m.pictures.map((p, k) => (
          <div
            key={k}
            style={{
              width: w,
              opacity: Math.min(1, pop(k) * 1.4),
              transform: `translateY(${(1 - pop(k)) * 30}px)`,
            }}
          >
            <Framed
              src={p.src}
              width={w}
              height={Math.round(w * 1.5)}
              accent={accent}
            />
            <NameStrip p={p} width={w} />
          </div>
        ))}
      </div>
    );
  }
  if (m.kind === "hardware") return <PipGroup m={m} accent={accent} pop={pop} />;
  if (m.kind === "inworld") {
    // The in-game thing itself: its logo or sign on a light card, or the frame that shows it, named and credited.
    const p = m.pictures[0]!;
    if (p.logo) {
      const aspect = Math.min(3, Math.max(0.8, p.aspect ?? 1.6));
      const w = 340;
      const h = Math.round(Math.min(260, Math.max(140, (w - 40) / aspect + 40)));
      return (
        <div style={{ width: w, opacity: Math.min(1, pop(0) * 1.4), transform: `translateY(${(1 - pop(0)) * 30}px)` }}>
          <div
            style={{
              width: w,
              height: h,
              padding: 20,
              boxSizing: "border-box",
              borderRadius: 26,
              background: "rgba(245,245,242,0.96)",
              border: `5px solid ${accent}`,
              boxShadow: SHADOW,
            }}
          >
            <Img src={p.src} style={{ width: "100%", height: "100%", objectFit: "contain" }} />
          </div>
          <NameStrip p={p} width={w} />
        </div>
      );
    }
    const w = 400;
    const aspect = Math.min(1.8, Math.max(1, p.aspect ?? 16 / 9));
    return (
      <div style={{ width: w, opacity: Math.min(1, pop(0) * 1.4), transform: `translateY(${(1 - pop(0)) * 30}px)` }}>
        <Framed src={p.src} width={w} height={Math.round(w / aspect)} accent={accent} />
        <NameStrip p={p} width={w} />
      </div>
    );
  }
  if (m.kind === "logo" || m.kind === "outlet") {
    const p = m.pictures[0]!;
    const aspect = Math.min(4, Math.max(1, p.aspect ?? 2.4));
    const h = 150;
    const w = Math.min(460, Math.max(240, Math.round(h * aspect) + 60));
    return (
      <div
        style={{
          width: w,
          height: h + 40,
          padding: 20,
          boxSizing: "border-box",
          borderRadius: 26,
          background: "rgba(245,245,242,0.96)",
          border: `5px solid ${accent}`,
          boxShadow: SHADOW,
        }}
      >
        <Img
          src={p.src}
          style={{ width: "100%", height: "100%", objectFit: "contain" }}
        />
      </div>
    );
  }
  if (m.kind === "character") {
    // One character, or two named in one breath side by side, each popping in on its turn.
    const w = m.pictures.length > 1 ? 280 : 300;
    return (
      <div style={{ display: "flex", gap: 16, alignItems: "flex-start" }}>
        {m.pictures.slice(0, 2).map((p, k) => (
          <div
            key={k}
            style={{
              width: w,
              opacity: Math.min(1, pop(k) * 1.4),
              transform: `translateY(${(1 - pop(k)) * 30}px)`,
            }}
          >
            <Framed src={p.src} width={w} height={w} accent={accent} />
            <NameStrip p={p} width={w} />
          </div>
        ))}
      </div>
    );
  }
  if (m.kind === "realplace") {
    const w = 280;
    return (
      <div style={{ display: "flex", gap: 16, alignItems: "flex-start" }}>
        {m.pictures.slice(0, 2).map((p, k) => (
          <div
            key={k}
            style={{
              width: w,
              opacity: Math.min(1, pop(k) * 1.4),
              transform: `translateY(${(1 - pop(k)) * 30}px)`,
            }}
          >
            <Framed
              src={p.src}
              width={w}
              height={w}
              accent={k ? accent : COLOUR.paper}
            />
            <NameStrip p={p} width={w} />
          </div>
        ))}
      </div>
    );
  }
  if (m.kind === "platform") {
    return (
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "flex-end",
          gap: 14,
          maxWidth: 760,
        }}
      >
        {(m.platforms ?? []).map((p, k) => (
          <div
            key={p}
            style={{
              padding: "12px 22px 10px",
              borderRadius: 14,
              background: platformColour(/^PS\d/.test(p) ? "playstation" : p),
              border: "3px solid rgba(255,255,255,0.85)",
              boxShadow: SHADOW,
              fontFamily: DISPLAY,
              fontSize: 46,
              lineHeight: 1,
              color: "#fff",
              letterSpacing: 1,
              opacity: Math.min(1, pop(k) * 1.4),
              transform: `scale(${0.85 + 0.15 * pop(k)})`,
            }}
          >
            {p}
          </div>
        ))}
      </div>
    );
  }
  // The receipt: who said it and when, from the story's own sources.
  return (
    <div
      style={{
        width: 540,
        padding: "20px 26px 22px",
        boxSizing: "border-box",
        borderRadius: 22,
        background: PANEL,
        borderLeft: `10px solid ${accent}`,
        boxShadow: SHADOW,
      }}
    >
      <div
        style={{
          fontFamily: BODY,
          fontWeight: 900,
          fontSize: 22,
          letterSpacing: 5,
          color: accent,
        }}
      >
        SOURCE
      </div>
      <div
        style={{
          fontFamily: DISPLAY,
          fontSize: Math.max(
            44,
            Math.min(
              72,
              Math.floor(480 / (Math.max(6, (m.label ?? "").length) * 0.52)),
            ),
          ),
          lineHeight: 1.04,
          color: COLOUR.paper,
          textTransform: "uppercase",
          marginTop: 4,
          whiteSpace: "nowrap",
          overflow: "hidden",
          textOverflow: "ellipsis",
        }}
      >
        {m.label}
      </div>
      {m.sub ? (
        <div
          style={{
            fontFamily: BODY,
            fontWeight: 800,
            fontSize: 26,
            letterSpacing: 2,
            color: COLOUR.paper,
            marginTop: 6,
          }}
        >
          {m.sub}
        </div>
      ) : null}
      {m.note ? (
        <div
          style={{
            fontFamily: BODY,
            fontWeight: 700,
            fontSize: 22,
            color: COLOUR.muted,
            marginTop: 4,
          }}
        >
          {m.note}
        </div>
      ) : null}
    </div>
  );
};

/**
 * LOGO_ON_WORD (src/render/companion.ts): a company's or an outlet's mark riding beside the hook's headline or a word
 * moment, drawn inside a Sequence of `len` frames: a small light chip in the top corner opposite the PULSE logo, dropping
 * in on its word and fading over its last 8 frames.
 */
export const MentionCompanionView: React.FC<{ m: MentionInset; len: number; accent: string }> = ({ m, len, accent }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = m.pictures[0];
  if (!p?.src) return null;
  const box = companionBox(p.aspect);
  const s = spring({ frame, fps, config: SPRING.ENTER });
  const out = interpolate(frame, [len - 8, len], [1, 0], clamp);
  return (
    <div
      style={{
        position: "absolute",
        left: box.left,
        top: box.top,
        width: box.width,
        height: box.height,
        padding: COMPANION.pad,
        boxSizing: "border-box",
        borderRadius: 22,
        background: "rgba(245,245,242,0.96)",
        border: `${COMPANION.border}px solid ${accent}`,
        boxShadow: SHADOW,
        opacity: out * Math.min(1, s * 1.4),
        transform: `translateY(${(1 - s) * -24}px) scale(${0.9 + 0.1 * s})`,
        transformOrigin: "100% 0%",
      }}
    >
      <Img src={p.src} style={{ width: "100%", height: "100%", objectFit: "contain" }} />
    </div>
  );
};

/** One inset, drawn inside a Sequence of `len` frames: slides in on its word, leaves over its last 8 frames. */
export const MentionInsetView: React.FC<{
  m: MentionInset;
  len: number;
  accent: string;
  layout: MentionLayout;
  /** SHORT_PIP: the side a Short's group sits on (src/assets/pipfaces.ts keeps it clear of faces). */
  anchor?: "left" | "right";
}> = ({ m, len, accent, layout, anchor }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const at = insetFrame(layout);
  const s = spring({ frame, fps, config: SPRING.ENTER });
  const out = interpolate(frame, [len - 8, len], [1, 0], clamp);
  // A Short's picture-in-picture group: larger (read on a phone), at the top on its side (src/render/mentions.ts
  // shortPipRect, the box the face check measured).
  if (layout === "short" && m.kind === "hardware") {
    const scale = shortPipScale(m.pictures);
    const left = anchor === "left";
    return (
      <div
        style={{
          position: "absolute",
          top: SHORT_PIP_TOP,
          ...(left ? { left: SHORT_PIP_EDGE } : { right: SHORT_PIP_EDGE }),
          display: "flex",
          justifyContent: left ? "flex-start" : "flex-end",
          opacity: out * Math.min(1, s * 1.4),
          transform: `translateY(${(1 - s) * 40}px) scale(${scale * (0.9 + 0.1 * s)})`,
          transformOrigin: left ? "0% 0%" : "100% 0%",
        }}
      >
        <Body m={m} accent={accent} frame={frame} fps={fps} />
      </div>
    );
  }
  return (
    <div
      style={{
        position: "absolute",
        right: (layout === "short" ? 1080 : 1920) - at.right,
        top: at.top,
        display: "flex",
        justifyContent: "flex-end",
        opacity: out * Math.min(1, s * 1.4),
        transform: `translateY(${(1 - s) * 40}px) scale(${at.scale * (0.9 + 0.1 * s)})`,
        transformOrigin: "100% 0%",
      }}
    >
      <Body m={m} accent={accent} frame={frame} fps={fps} />
    </div>
  );
};

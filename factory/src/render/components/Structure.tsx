// The documentary's structure devices as drawn (planning in src/render/structure.ts):
//  - TitleDrop: the title lands as a designed card on the cold open's last beat, LEMMiNO style: the picture
//    sinks under ink, the title tracks in, an amber rule draws out under it, the kicker follows.
//  - ChapterIndex: a slim row of chapter numbers under the mark, done ones in white, the current one lit
//    amber, upcoming ones dim. No title beside it: the chapter's name is already in the lower third.
//  - YearCounter: the chapter's year in the corner, rolling like an odometer when the chapter changes.
//  - CallbackCue: when the narrator answers a question raised minutes earlier, a small framed recall of the
//    shot that was on screen then, with the question under it.
// Every word on screen comes from the props (the episode's own title, chapters, years and questions).

import React from "react";
import {
  AbsoluteFill,
  Freeze,
  Img,
  OffthreadVideo,
  interpolate,
  useCurrentFrame,
} from "remotion";
import { COLOUR } from "../brand.ts";
import { BODY, DISPLAY } from "./fonts.ts";
import { IntroTitle } from "./WideGraphics.tsx";
import { displayText } from "../timeline.ts";
import {
  indexAt,
  odometerDigits,
  yearAt,
  type ChapterMark,
} from "../structure.ts";

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const SAFE_X = 96;

/** The title card, rendered inside a Sequence of the drop's length. */
export const TitleDrop: React.FC<{
  title: string;
  kicker: string;
  len: number;
  landAt: number;
}> = ({ title, kicker, len, landAt }) => (
  <IntroTitle title={title} kicker={kicker} durationFrames={len} landAt={landAt} />
);

/** The persistent chapter index, drawn for the whole video (it hides itself where indexAt says). */
export const ChapterIndex: React.FC<{
  marks: ChapterMark[];
  endFrom?: number;
}> = ({ marks, endFrom }) => {
  const frame = useCurrentFrame();
  const { current, opacity } = indexAt(marks, frame, endFrom);
  if (current < 0 || opacity <= 0 || marks.length < 2) return null;
  // On very long countdowns, keep the current entry and its neighbours in
  // the left column. The thin programme bar still shows the entire running time.
  const first = Math.max(0, Math.min(current - 4, marks.length - 9));
  return (
    <div
      style={{
        position: "absolute",
        left: SAFE_X,
        top: 112,
        display: "flex",
        alignItems: "center",
        gap: 8,
        opacity,
        pointerEvents: "none",
        fontFamily: BODY,
        fontWeight: 800,
        fontSize: 17,
        letterSpacing: 1.5,
        textShadow: "0 2px 10px rgba(0,0,0,0.8)",
      }}
    >
      {marks.slice(first, first + 9).map((m, i) => (
        <div
          key={first + i}
          style={{
            minWidth: 34,
            padding: "4px 6px",
            textAlign: "center",
            clipPath: "polygon(5px 0,100% 0,calc(100% - 5px) 100%,0 100%)",
            color:
              first + i === current
                ? COLOUR.ink
                : first + i < current
                  ? "rgba(245,245,242,0.82)"
                  : "rgba(245,245,242,0.34)",
            background: first + i === current ? COLOUR.amber : "rgba(11,11,14,0.66)",
            textShadow: first + i === current ? "none" : undefined,
          }}
        >
          {String(m.number).padStart(2, "0")}
        </div>
      ))}
    </div>
  );
};

/** The year in the corner, rolling digit by digit when the chapter's year changes. */
export const YearCounter: React.FC<{
  marks: ChapterMark[];
  endFrom?: number;
}> = ({ marks, endFrom }) => {
  const frame = useCurrentFrame();
  const y = yearAt(marks, frame, endFrom);
  if (!y) return null;
  // A ranking entry with no year shows its rank: "#07", two columns.
  const digits = odometerDigits(y.from, y.year, y.roll, y.prefix ? 2 : 4);
  return (
    <div
      style={{
        position: "absolute",
        right: SAFE_X,
        top: 100,
        display: "flex",
        alignItems: "center",
        gap: 10,
        padding: "6px 14px 6px 12px",
        background: "rgba(11,11,14,0.76)",
        paddingRight: 24,
        clipPath: "polygon(0 0,100% 0,calc(100% - 12px) 100%,0 100%)",
        borderLeft: `5px solid ${COLOUR.amber}`,
        opacity: y.opacity,
        pointerEvents: "none",
      }}
    >
      <div style={{ display: "flex" }}>
        {y.prefix ? (
          <div
            style={{
              fontFamily: DISPLAY,
              fontSize: 40,
              lineHeight: "56px",
              color: COLOUR.amber,
              marginRight: 4,
            }}
          >
            {y.prefix}
          </div>
        ) : null}
        {digits.map((d, i) => (
          <div
            key={i}
            style={{
              position: "relative",
              width: 30,
              height: 56,
              overflow: "hidden",
              fontFamily: DISPLAY,
              fontSize: 52,
              lineHeight: "56px",
              textAlign: "center",
              color: COLOUR.paper,
            }}
          >
            <div
              style={{
                position: "absolute",
                inset: 0,
                transform: `translateY(${-d.t * 100}%)`,
              }}
            >
              {d.out}
            </div>
            <div
              style={{
                position: "absolute",
                inset: 0,
                transform: `translateY(${(1 - d.t) * 100}%)`,
              }}
            >
              {d.in}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

/** The recall card, rendered inside a Sequence of the cue's length. */
export const CallbackCue: React.FC<{
  text: string;
  len: number;
  /** The picture on screen when the question was raised; a clip is held on that frame. */
  media?: { src: string; clip: boolean; offset: number };
  /** The left side while a corner card holds the right (src/render/structure.ts cueSide). */
  side?: "left" | "right";
}> = ({ text, len, media, side = "right" }) => {
  const frame = useCurrentFrame();
  const inP = interpolate(frame, [0, 10], [0, 1], clamp);
  const out = interpolate(frame, [len - 10, len - 1], [1, 0], clamp);
  const ease = 1 - (1 - inP) ** 3;
  return (
    <div
      style={{
        position: "absolute",
        ...(side === "left" ? { left: SAFE_X } : { right: SAFE_X }),
        top: 180,
        width: 380,
        opacity: ease * out,
        transform: `translateX(${(1 - ease) * (side === "left" ? -40 : 40)}px)`,
        pointerEvents: "none",
      }}
    >
      <div
        style={{
          display: "inline-block",
          marginBottom: 8,
          padding: "4px 10px",
          background: COLOUR.amber,
          color: COLOUR.ink,
          fontFamily: BODY,
          fontWeight: 900,
          fontSize: 16,
          letterSpacing: 3,
          borderRadius: 4,
        }}
      >
        EARLIER
      </div>
      {media ? (
        <div
          style={{
            width: 380,
            height: 214,
            overflow: "hidden",
            borderRadius: 6,
            border: "3px solid rgba(245,245,242,0.88)",
            boxShadow: "0 14px 40px rgba(0,0,0,0.6)",
            background: COLOUR.ink,
            filter: "saturate(0.55) brightness(0.92) sepia(0.15)",
          }}
        >
          {media.clip ? (
            <Freeze frame={media.offset}>
              <OffthreadVideo
                src={media.src}
                muted
                style={{ width: "100%", height: "100%", objectFit: "cover" }}
              />
            </Freeze>
          ) : (
            <Img
              src={media.src}
              style={{ width: "100%", height: "100%", objectFit: "cover" }}
            />
          )}
        </div>
      ) : null}
      <div
        style={{
          marginTop: 10,
          padding: "8px 12px",
          background: "rgba(11,11,14,0.62)",
          borderRadius: 6,
          fontFamily: BODY,
          fontWeight: 700,
          fontSize: 22,
          lineHeight: 1.3,
          color: COLOUR.paper,
        }}
      >
        {displayText(text)}
      </div>
    </div>
  );
};

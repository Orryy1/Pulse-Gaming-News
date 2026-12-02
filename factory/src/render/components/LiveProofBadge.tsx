// Broadcast-grade "TESTED LIVE · TINOTV" human-proof pill for Remotion Shorts & Longs.
// Instantly signals real live gameplay proof within 0.2s in the Shorts/Browse feed,
// separating Pulse Gaming visually from generic faceless AI news channels.

import React from "react";
import { interpolate, useCurrentFrame } from "remotion";
import { SAFE } from "../layout.ts";
import { BODY } from "./fonts.ts";

export interface LiveProofBadgeProps {
  /** Short broadcast tag text (default "TESTED LIVE"). */
  label?: string;
  /** Optional creator handle shown beside the tag (default "TINOTV"). */
  handle?: string;
  /** Layout mode: 9:16 vertical Short or 16:9 Long. */
  format?: "short" | "long";
}

export const LiveProofBadge: React.FC<LiveProofBadgeProps> = ({
  label = "TESTED LIVE",
  handle = "TINOTV",
  format = "short",
}) => {
  const frame = useCurrentFrame();
  // Smooth broadcast recording dot pulse (1.2s cycle at 30fps)
  const pulse = 0.55 + 0.45 * Math.sin((frame / 36) * Math.PI * 2);
  const fadeIn = interpolate(frame, [0, 8], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const top = format === "short" ? SAFE.top + 8 : 42;
  const right = format === "short" ? 1080 - SAFE.right : 54;

  return (
    <div
      data-live-proof-badge=""
      style={{
        position: "absolute",
        top,
        right,
        opacity: fadeIn,
        display: "inline-flex",
        alignItems: "center",
        gap: 10,
        padding: format === "short" ? "9px 18px" : "9px 20px",
        borderRadius: 999,
        background:
          "linear-gradient(135deg, rgba(16, 20, 30, 0.74) 0%, rgba(10, 12, 18, 0.62) 100%)",
        backdropFilter: "blur(12px)",
        WebkitBackdropFilter: "blur(12px)",
        border: "1.5px solid rgba(255, 59, 92, 0.72)",
        boxShadow:
          "0 6px 24px rgba(0, 0, 0, 0.52), 0 0 18px rgba(255, 59, 92, 0.24), inset 0 1px 0 rgba(255, 255, 255, 0.16)",
        pointerEvents: "none",
      }}
    >
      <span
        style={{
          width: 11,
          height: 11,
          borderRadius: "50%",
          background: "#ff3b5c",
          opacity: pulse,
          boxShadow: "0 0 10px rgba(255, 59, 92, 0.9)",
          display: "inline-block",
        }}
      />
      <span
        style={{
          fontFamily: BODY,
          fontWeight: 900,
          fontSize: format === "short" ? 20 : 18,
          letterSpacing: 1.8,
          color: "#f8fafc",
          lineHeight: 1,
          textTransform: "uppercase",
        }}
      >
        {label}
        {handle ? (
          <span style={{ color: "rgba(248,250,252,0.68)", fontWeight: 700 }}>
            {" "}
            · {handle}
          </span>
        ) : null}
      </span>
    </div>
  );
};

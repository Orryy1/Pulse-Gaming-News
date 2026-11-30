// "Tested Live" Signature Series Engine (Pulse Gaming's uncopyable brand moat).
// Bridges viewer stream asks (STREAM_ASKS) + TinoTV live gameplay VOD clips +
// HUD_READER computer-vision telemetry into falsifiable myth-busting Short & Long briefs.

export type MythVerdict = "CONFIRMED" | "BUSTED" | "PARTIAL";

export interface HudMeasurement {
  /** Human-readable metric name, e.g. "Wanted stars", "Survival time", "Cash spent", "Map distance". */
  metric: string;
  /** Measured numeric or formatted value from HUD_READER / VOD timer. */
  value: string;
  /** Confidence 0-1 from HUD_READER OCR/template matching (must be >= 0.6 to air). */
  confidence: number;
  /** Timestamp in seconds inside the source TinoTV VOD. */
  vodSeconds: number;
}

export interface TestedLiveInput {
  game: string;
  /** The viewer myth or question being tested, e.g. "Can you survive 5 stars on foot in GTA 6 for 10 minutes?" */
  question: string;
  /** Optional public @handle of the viewer who asked. */
  askedBy?: string;
  vodId: string;
  clipStartSeconds: number;
  clipEndSeconds: number;
  verdict: MythVerdict;
  measurements: HudMeasurement[];
  /** Minimum HUD confidence required to state a measured number on air (default 0.6). */
  minConfidence?: number;
}

export interface TestedLiveBrief {
  valid: boolean;
  rejectionReason?: string;
  game: string;
  verdict: MythVerdict;
  titleCandidates: string[];
  thumbText: string;
  openingHook: string;
  /** Grounded telemetry lines verified above confidence threshold. */
  verifiedMetrics: HudMeasurement[];
  clipSpan: { vodId: string; startSeconds: number; endSeconds: number };
  /** Structured beat outline: Hypothesis -> Live Setup -> Measured Proof -> Verdict -> Loop. */
  beats: string[];
}

/**
 * Validates empirical HUD/VOD proof and builds a production-ready "Tested Live" brief (pure).
 * Refuses unverified claims (requires >= 1 confident HUD measurement + valid VOD clip span).
 */
export function buildTestedLiveBrief(input: TestedLiveInput): TestedLiveBrief {
  const minConf = input.minConfidence ?? 0.6;
  const clipDur = input.clipEndSeconds - input.clipStartSeconds;
  const verifiedMetrics = input.measurements.filter(
    (m) =>
      m.metric.trim().length > 0 &&
      m.value.trim().length > 0 &&
      m.confidence >= minConf,
  );

  const fail = (rejectionReason: string): TestedLiveBrief => ({
    valid: false,
    rejectionReason,
    game: input.game,
    verdict: input.verdict,
    titleCandidates: [],
    thumbText: "",
    openingHook: "",
    verifiedMetrics,
    clipSpan: {
      vodId: input.vodId,
      startSeconds: input.clipStartSeconds,
      endSeconds: input.clipEndSeconds,
    },
    beats: [],
  });

  if (!input.question.trim()) return fail("missing myth or viewer question");
  if (!input.vodId.trim() || clipDur < 5) {
    return fail(`invalid VOD clip span (${clipDur}s; requires >= 5s of first-party footage)`);
  }
  if (!verifiedMetrics.length) {
    return fail(`no HUD measurements met confidence >= ${minConf}`);
  }

  const leadMetric = verifiedMetrics[0]!;
  const cleanQ = input.question.trim().replace(/\?*$/, "?");
  const askerPrefix = input.askedBy ? `${input.askedBy} asked: ` : "";

  const thumbText =
    input.verdict === "BUSTED"
      ? "MYTH BUSTED"
      : input.verdict === "CONFIRMED"
        ? "IT WORKS"
        : "ONLY PARTIALLY";

  const titleCandidates = [
    `We Tested It Live: ${cleanQ}`,
    `I Measured This in ${input.game} (${leadMetric.value})`,
    `${input.game} Myth: ${cleanQ}`,
  ];

  const openingHook = `${askerPrefix}${cleanQ} We jumped into ${input.game} live and measured it ourselves.`;

  const beats = [
    `HOOK: ${openingHook}`,
    `SETUP: Show uncut first-party clip (${input.vodId} @ ${Math.round(input.clipStartSeconds)}s) starting straight on the action.`,
    ...verifiedMetrics.map(
      (m) => `MEASURED PROOF (${Math.round(m.confidence * 100)}% HUD confidence @ ${Math.round(m.vodSeconds)}s): ${m.metric} = ${m.value}.`,
    ),
    `VERDICT STAMP: ${input.verdict} — state the exact takeaway without hedging.`,
    `LOOP: Bridge straight back to the opening myth or invite the next live test.`,
  ];

  return {
    valid: true,
    game: input.game,
    verdict: input.verdict,
    titleCandidates,
    thumbText,
    openingHook,
    verifiedMetrics,
    clipSpan: {
      vodId: input.vodId,
      startSeconds: input.clipStartSeconds,
      endSeconds: input.clipEndSeconds,
    },
    beats,
  };
}

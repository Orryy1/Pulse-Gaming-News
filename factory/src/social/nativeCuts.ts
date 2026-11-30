// Platform-Native Viral Cut & Caption Optimizer.
// Addresses Pulse's empirical cross-platform rank divergence (YouTube vs TikTok r = -0.10,
// YouTube vs Instagram r = 0.16) by tailoring hooks, debate prompts, Trial Reel gating,
// and Related Video funnel CTAs per platform instead of blind 1-to-1 reposting.

import type { Script } from "../editorial/schema.ts";
import { STRONG_FANDOMS } from "../discovery/outliers.ts";
import type { Platform } from "./crosspost.ts";

export interface NativeCutSpec {
  platform: Platform;
  /** Platform-tailored caption engineered for that algorithm's primary ranking signal. */
  caption: string;
  /** Recommended opening on-screen text hook (1.5s scroll-stop). */
  openingOverlay: string;
  /** Target maximum duration in seconds for this platform. */
  maxDurationSeconds: number;
  /** Instagram Trial Reel recommendation (test non-fandoms on non-followers first). */
  useTrialReel: boolean;
  /** Whether the Short matches a strong-identity gaming fandom. */
  strongFandom: boolean;
  /** Optional parent YouTube long video ID to bind via Related Video / pinned CTA. */
  relatedLongVideoId?: string;
}

const DEBATE_PROMPTS = [
  "Fair move or total cash grab?",
  "Day-one buy or hard pass?",
  "Did they actually fix it or make it worse?",
  "Would you still play it after this?",
];

function deterministicIndex(seed: string, len: number): number {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) | 0;
  return Math.abs(h) % Math.max(1, len);
}

/** Converts a statement title into a proven Instagram curiosity opener (Why/How/Can) when helpful. */
export function instagramCuriosityOpener(title: string, hook: string): string {
  const t = title.trim();
  if (/^(why|how|can|did|is|are|would)\b/i.test(t)) return t;
  if (/\?$/.test(hook.trim())) return hook.trim();
  return `How did this happen? ${t}`;
}

/**
 * Produces a platform-native cut, caption, overlay and Trial Reel decision for one Short (pure).
 */
export function buildNativeCutSpec(opts: {
  platform: Platform;
  script: Pick<Script, "headline" | "hook" | "loop_line" | "game_title" | "is_rumour"> & {
    youtube?: { title?: string };
  };
  youtubeShortId: string;
  relatedLongVideoId?: string;
  tags?: string[];
}): NativeCutSpec {
  const title = (opts.script.youtube?.title || opts.script.headline).trim();
  const hook = opts.script.hook.trim();
  const loop = (opts.script.loop_line ?? "").trim();
  const game = (opts.script.game_title ?? "").trim();
  const combined = `${game} ${title} ${hook}`;
  const strongFandom = STRONG_FANDOMS.some((f) => f.re.test(combined));
  const tags = (opts.tags ?? []).slice(0, 5);
  const tagLine = tags.join(" ");
  const rumourLine = opts.script.is_rumour ? "\nUnconfirmed report." : "";

  if (opts.platform === "tiktok") {
    // TikTok primary viral lever: shares/1k (r = 0.48) + comments + 1.5s scroll-stop debate.
    const debate = /\?$/.test(loop)
      ? loop
      : DEBATE_PROMPTS[deterministicIndex(title, DEBATE_PROMPTS.length)]!;
    const caption = [
      `${hook} ${debate}`,
      rumourLine.trim(),
      "Narrated with an AI voice.",
      tagLine,
    ]
      .filter(Boolean)
      .join("\n\n");
    return {
      platform: "tiktok",
      caption,
      openingOverlay: title.slice(0, 48),
      maxDurationSeconds: 32,
      useTrialReel: false,
      strongFandom,
    };
  }

  if (opts.platform === "instagram") {
    // Instagram primary lever: Why/How/Can curiosity opener, <=35s, strong-fandom focus;
    // non-fandom Reels go out as Trial Reels to test non-followers without hurting main grid.
    const opener = instagramCuriosityOpener(title, hook);
    const caption = [
      opener,
      hook !== opener ? hook : "",
      rumourLine.trim(),
      "Full story and sources: link in bio.",
      "Narrated with an AI voice.",
      tagLine,
    ]
      .filter(Boolean)
      .join("\n\n");
    return {
      platform: "instagram",
      caption,
      openingOverlay: opener.slice(0, 52),
      maxDurationSeconds: 35,
      useTrialReel: !strongFandom,
      strongFandom,
    };
  }

  // Default (YouTube / Threads / X / Bluesky / Facebook)
  const funnelLine = opts.relatedLongVideoId
    ? `Full deep dive: https://youtu.be/${opts.relatedLongVideoId}`
    : `Full story: https://youtube.com/shorts/${opts.youtubeShortId}`;
  return {
    platform: opts.platform,
    caption: [title, hook, rumourLine.trim(), funnelLine, "Narrated with an AI voice.", tagLine]
      .filter(Boolean)
      .join("\n\n"),
    openingOverlay: title.slice(0, 50),
    maxDurationSeconds: 30,
    useTrialReel: false,
    strongFandom,
    relatedLongVideoId: opts.relatedLongVideoId,
  };
}

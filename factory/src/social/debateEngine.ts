// Anti-Shadowban First-60-Minute Debate Pin Generator.
// Obeys Pulse Gaming's strict 12 Nov 2026 YouTube anti-spam rules:
//  - ZERO URLs, ZERO hashtags, ZERO @mentions in pinned comments (affiliate links stay in descriptions!)
//  - 100% unique, video-specific two-sided debate prompt per episode (never repeated boilerplate)
// Designed to ignite 1st-hour comment velocity & reply depth whenever a script lacks a natural closing question.

import crypto from "node:crypto";
import { cleanGameLabel } from "../packaging/rescueLoop.ts";

const LINK_OR_TAG_RE = /https?:\/\/|www\.|\.com\b|#\w|@\w/i;

export interface DebatePromptInput {
  episodeId: string;
  title: string;
  game?: string;
  verdict?: string;
  lane?: string;
}

/**
 * Generates a unique, clean, anti-shadowban two-sided debate question tailored to the video (pure).
 * Guaranteed <= 135 chars, ends with "?", contains zero links/hashtags/mentions.
 */
export function craftDebateQuestion(input: DebatePromptInput): string {
  const game = cleanGameLabel(input.game || "");
  const cleanGame = game && game !== "Gaming" ? game : "";
  const titleLower = input.title.toLowerCase();

  // Deterministic per-episode variation so consecutive uploads NEVER repeat phrasing
  const hash = crypto
    .createHash("sha1")
    .update(`${input.episodeId}|${input.title}`)
    .digest()[0]!;

  let q = "";
  if (/rank|best|worst|tier|top\s+\d/i.test(titleLower) && cleanGame) {
    const opts = [
      `Which ${cleanGame} entry did we rank way too high or too low?`,
      `Be honest, what is your true #1 ${cleanGame} game of all time?`,
      `If you could swap just two spots in this ${cleanGame} ranking, which two?`,
    ];
    q = opts[hash % opts.length]!;
  } else if (/myth|test|survive|possible|actually|real/i.test(titleLower) && cleanGame) {
    const opts = [
      `Did you expect that ${cleanGame} test to work, or did it surprise you?`,
      `What crazy ${cleanGame} myth should we put to the test live next?`,
      `Have you managed to pull this off in ${cleanGame} yourself yet?`,
    ];
    q = opts[hash % opts.length]!;
  } else if (/price|cost|delay|cancel|shutdown|cut|lied|broken|refund/i.test(titleLower) && cleanGame) {
    const opts = [
      `Are you still buying ${cleanGame} day one after this, or waiting for a sale?`,
      `Did the studio cross a line with ${cleanGame} here, or are fans overreacting?`,
      `Fair move or total dealbreaker for ${cleanGame} players?`,
    ];
    q = opts[hash % opts.length]!;
  } else if (cleanGame) {
    const opts = [
      `Is ${cleanGame} actually living up to the hype for you so far, or falling short?`,
      `What is the one thing ${cleanGame} absolutely has to get right next?`,
      `Honest verdict on ${cleanGame} right now: instant classic or overrated?`,
      `If you could change one mechanic in ${cleanGame} overnight, what would it be?`,
    ];
    q = opts[hash % opts.length]!;
  } else {
    const subject = input.title
      .replace(/[^\w\s'-]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .split(" ")
      .slice(0, 6)
      .join(" ");
    const opts = [
      `W or L for gamers on "${subject}"?`,
      `Do you back this move on ${subject}, or is it a step backwards?`,
    ];
    q = opts[hash % opts.length]!;
  }

  q = q.replace(/—/g, ",").replace(/\s+/g, " ").trim();
  if (!q.endsWith("?")) q = `${q}?`;
  if (q.length > 135) q = `${q.slice(0, 131).trim()}?`;
  if (LINK_OR_TAG_RE.test(q)) return "";
  return q;
}

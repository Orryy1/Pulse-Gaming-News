import { CONTENT_WIDTH, LOW_WIDTH } from "./layout.ts";
import type { CaptionPage } from "./timeline.ts";

// Horizontal advances in the bundled Anton 400 and Inter 900 WOFF2 hmtx tables.
// The title and caption components disable kerning, so a line can be measured
// before fonts load and has the same breaks in each render worker.
const glyphs = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 -?!.,:;()+/$&*%#@'’£€\"_";
const anton = [
  994, 980, 971, 1010, 843, 817, 993, 1022, 464, 955, 967, 814, 1528,
  1020, 996, 967, 1011, 976, 945, 810, 970, 961, 1458, 991, 914, 840,
  1012, 677, 1012, 1012, 1012, 1012, 1012, 1012, 1012, 1012,
  480, 637, 1008, 469, 468, 484, 495, 502, 596, 596, 728, 830, 946,
  1065, 926, 2164, 1119, 1770, 438, 475, 970, 1075, 878, 748,
];
const inter = [
  1628, 1368, 1531, 1480, 1255, 1196, 1545, 1536, 596, 1220, 1555, 1158, 1958,
  1576, 1588, 1344, 1612, 1368, 1364, 1406, 1478, 1628, 2216, 1610, 1588, 1422,
  1456, 926, 1324, 1370, 1438, 1324, 1382, 1218, 1390, 1382,
  408, 972, 1230, 780, 764, 764, 764, 774, 794, 794, 1420, 844, 1364,
  1424, 1246, 2138, 1356, 2168, 762, 723, 1356, 1434, 1279, 1010,
];

function advance(text: string, metrics: number[]): number {
  let width = 0;
  for (const c of text.normalize("NFD").replace(/\p{M}/gu, "")) {
    width += metrics[glyphs.indexOf(c)] ?? 2400;
  }
  return width / 2048;
}

const key = (s: string) => s.replace(/[^\p{L}\d]/gu, "");

/** Reserve a further eight pixels for the skew on the right edge of the plate. */
export function lowerTitleSize(text: string, planned: number, width = 880): number {
  return Math.min(planned, Math.floor((width - 8) / advance(text.toUpperCase(), anton)));
}

/** Balance up to three lines, keeping adjacent title words and qualifiers together where possible. */
export function shortTitle(headline: string, gameTitle: string) {
  const words = headline.trim().toUpperCase().split(/\s+/);
  const game = new Set(gameTitle.toUpperCase().split(/\s+/).map(key).filter(Boolean));
  const widths = words.map((word) => advance(word, anton));
  const space = advance(" ", anton);
  const prefix = [0];
  for (const w of widths) prefix.push(prefix.at(-1)! + w + space);
  const n = words.length;
  const measure = (a: number, b: number) => prefix[b]! - prefix[a]! - space;
  // Leave room for the angled ends, the two offset strokes and the exit travel.
  const trim = 104;
  const maxWidth = CONTENT_WIDTH - trim;
  let best = -Infinity;
  let lines = [words.join(" ")];
  let size = 0;
  let width = 0;
  for (let i = 1; i <= n; i++) {
    for (let j = Math.min(i + 1, n); j <= n; j++) {
      const ends = i === n ? [n] : j === n ? [i, n] : [i, j, n];
      const lengths = ends.map((end, k) => measure(ends[k - 1] ?? 0, end));
      const longest = Math.max(...lengths);
      const font = Math.floor(Math.min(182, 440 / ends.length, maxWidth / longest));
      let score = font - 13 * ends.length + 22 * Math.min(...lengths) / Math.max(0.1, longest);
      for (const end of ends.slice(0, -1)) {
        const last = key(words[end - 1]!);
        if (/^(A|THE|AN|OF|AT|ON|TO|IN|AND|FOR|OR)$/.test(last)) score -= 15;
        if (game.has(last) && game.has(key(words[end]!))) score -= 22;
        if (/^\d+$/.test(key(words[end]!)) && !/\d/.test(last)) score -= 12;
      }
      if (score <= best) continue;
      best = score;
      size = font;
      width = Math.ceil(longest * font) + trim;
      lines = ends.map((end, k) => words.slice(ends[k - 1] ?? 0, end).join(" "));
    }
  }
  // The subject is the strongest line. If no subject appears, favour a number,
  // then the closing line. The entire claim remains visible from frame zero.
  const weights = lines.map((line) => line.split(" ").reduce((sum, word) =>
    sum + (game.has(key(word)) ? 3 : /\d/.test(word) ? 1 : 0), 0));
  const focus = weights.lastIndexOf(Math.max(...weights));
  return { lines, size, width, focus, top: 418, lineHeight: Math.ceil(size * 1.06) };
}

/** Break at a word boundary only when the one-line version would be too small.
 * Include both the slanted backplate ends and the fixed gutter around a lit word. */
export function shortCaption(words: CaptionPage["words"]) {
  const cleaned = words.map((w) => ({
    ...w,
    text: w.text.replace(/^["“”]+/, "").replace(/["“”.,;:!?]+$/, "").toUpperCase(),
  })).filter((w) => w.text);
  const pad = 24;
  const gap = 30;
  let best = -Infinity;
  let rows = [cleaned];
  let size = 0;
  let width = 0;
  for (let i = 1; i <= cleaned.length; i++) {
    const candidate = i === cleaned.length ? [cleaned] : [cleaned.slice(0, i), cleaned.slice(i)];
    const spans = candidate.map((row) => ({
      units: row.reduce((sum, w) => sum + advance(w.text, inter), 0),
      fixed: pad * 2 + gap * (row.length - 1),
    }));
    const font = Math.floor(Math.min(candidate.length === 1 ? 82 : 74,
      ...spans.map((span) => (LOW_WIDTH - span.fixed) / span.units)));
    const lengths = spans.map(({ units, fixed }) => units * font + fixed);
    const longest = Math.max(...lengths);
    const score = font + 8 * Math.min(...lengths) / longest - 7 * candidate.length;
    if (score <= best) continue;
    best = score;
    rows = candidate;
    width = Math.ceil(longest);
    size = font;
  }
  return { rows, width, pad, gap, size, lineHeight: Math.ceil(size * 1.2) };
}

/** Keep a single highlight through overlapping timestamp tails. No opaque timing state. */
export function captionAt(pages: CaptionPage[], t: number) {
  const page = pages.findLast((p) => t >= p.start - 0.03 && t < p.end + 0.05);
  if (!page) return;
  const layout = shortCaption(page.words);
  if (!layout.size) return;
  const active = layout.rows.flat().findLast((w) => t >= w.start - 0.03 && t < w.end + 0.08);
  return { ...layout, active, page };
}

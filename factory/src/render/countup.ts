// The counting figure on a house card (src/render/components/Overlays.tsx).

/**
 * The figure at progress p (0 to 1). A range or a pair ("3-4 million", "2 to 3", "10/10") is shown whole: counting its
 * first number alone put "0-4 million" on screen on the way up (found 2 Dec 2026).
 */
export function countUp(primary: string, p: number): string {
  const m = primary.match(/^([^\d]*)([\d,.]+)(.*)$/);
  if (!m) return primary;
  if (/^\s*(?:[-–—/:]|to\b|or\b|and\b|of\b)\s*[$£€]?\d/i.test(m[3]!))
    return primary;
  const raw = m[2]!.replace(/,/g, "");
  const target = Number(raw);
  if (!Number.isFinite(target) || raw.includes(".")) return primary;
  if (/^(19|20)\d\d$/.test(raw)) return primary; // years don't count up
  const v = Math.round(target * p);
  return `${m[1]}${m[2]!.includes(",") ? v.toLocaleString("en-US") : String(v)}${m[3]}`;
}

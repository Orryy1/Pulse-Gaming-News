/** One parse and scoring contract for admin imports, routine results and stored polls. */
export interface PollResult {
  at: string;
  options: Array<{ name: string; percent: number }>;
}

export function pollOptions(data: string): PollResult["options"] {
  if (data.length > 2000) throw new Error("poll result too long");
  return checkedOptions(JSON.parse(data)?.options);
}

function checkedOptions(raw: unknown): PollResult["options"] {
  if (!Array.isArray(raw) || raw.length < 2 || raw.length > 5)
    throw new Error("a poll has 2 to 5 options");
  const seen = new Set<string>();
  let total = 0;
  const options = raw.map((option) => {
    const label = option?.name;
    if (typeof label !== "string" || /[\p{C}\p{Zl}\p{Zp}]/u.test(label))
      throw new Error("bad option name");
    const name = label.trim().replace(/\s+/g, " ");
    const key = name.normalize("NFKC").toLowerCase();
    if (!name || name.length > 40 || seen.has(key))
      throw new Error("empty, long or duplicate poll option");
    seen.add(key);
    const value = option?.percent;
    const percent = typeof value === "string" && /^\d+(?:\.\d+)?$/.test(value.trim())
      ? Number(value) : value;
    if (typeof percent !== "number" || !Number.isFinite(percent) || percent < 0 || percent > 100)
      throw new Error("bad option percent");
    total += percent;
    return { name, percent };
  });
  // Studio rounds a displayed percentage to a whole point per choice.
  if (Math.abs(total - 100) > options.length / 2 + 1e-9)
    throw new Error("poll percentages do not add up");
  return options;
}

export function checkedPoll(raw: unknown): PollResult {
  const result = raw as Partial<PollResult> | null;
  const at = result?.at;
  if (typeof at !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(at)
      || !Number.isFinite(Date.parse(at))
      || new Date(at).toISOString() !== (at.length === 20 ? at.slice(0, -1) + ".000Z" : at))
    throw new Error("bad poll time");
  return { at, options: checkedOptions(result?.options) };
}

/** Neither an invalid timestamp nor a tied first place proves a winner. */
export function rankedPoll(result: PollResult | undefined, now: Date): PollResult["options"] | undefined {
  if (!result) return;
  try {
    const { at, options } = checkedPoll(result);
    const age = now.getTime() - Date.parse(at);
    if (!Number.isFinite(age) || age < 0 || age > 14 * 86_400_000) return;
    options.sort((a, b) => b.percent - a.percent);
    if (options[0]!.percent > options[1]!.percent) return options;
  } catch {
    return;
  }
}

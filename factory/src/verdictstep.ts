// The two pipeline steps of Buy, Wait or Skip (src/editorial/verdict.ts, format plan item 7), kept out of
// src/pipeline.ts so its edits stay a few lines: choosing the game when the slot's production starts, and writing the
// script. Choosing costs no model call (Steam and CheapShark, free and keyless); writing is one call, one rewrite on
// problems, then the ranking fact check against the data the Short was built from.
import type { Db } from "./db.ts";
import type { Services } from "./pipeline.ts";
import type { Episode } from "./episodes.ts";
import { logEvent, transition } from "./episodes.ts";
import type { StoryCluster } from "./discovery/cluster.ts";
import type { Script } from "./editorial/schema.ts";
import {
  decideVerdict,
  type Verdict,
  type VerdictData,
  validateVerdict,
  verdictBrief,
  verdictTitle,
  verdictToScript,
  writeVerdict,
  type VerdictDraft,
} from "./editorial/verdict.ts";
import { pickVerdict } from "./discovery/verdicts.ts";
import { guardScript } from "./writerguard.ts";
import { applyFixes, type Fix } from "./factvault/check.ts";
import { FatalError, log } from "./lib/util.ts";

/** The verdict episode's own data, carried in factcheck_json from selection to the writer. */
export interface VerdictPick {
  topic: {
    candidate_index: number;
    format: "buy_wait_skip";
    theme: string;
    title_idea: string;
    criterion: string;
    reason: string;
  };
  verdict: { data: VerdictData; verdict: Verdict; reason: string };
  brief: string;
}

/** The games and verdicts of the last two weeks' verdict Shorts, newest first. */
export async function recentVerdicts(
  db: Db,
  now: Date,
): Promise<{ games: string[]; verdicts: Verdict[] }> {
  const rows = await db.query<{ game: string | null; v: string | null }>(
    `SELECT script_json->>'game_title' AS game, script_json->'stamp'->>'text' AS v FROM episodes
      WHERE lane = 'evergreen' AND script_json->>'evergreen_format' = 'buy_wait_skip'
        AND status NOT IN ('failed','rejected') AND created_at > $1 ORDER BY created_at DESC`,
    [new Date(now.getTime() - 14 * 86_400_000)],
  );
  return {
    games: rows.map((r) => r.game ?? "").filter(Boolean),
    verdicts: rows
      .map((r) => (r.v ?? "").split(" ")[0] as Verdict)
      .filter((v) => v === "BUY" || v === "WAIT" || v === "SKIP"),
  };
}

/** The selection (pure once the candidates are in): one game, its verdict and the brief the writer gets. */
export function verdictSelection(
  checked: VerdictData[],
  recent: Verdict[],
): VerdictPick | undefined {
  const pick = pickVerdict(checked, recent);
  if (!pick) return undefined;
  const title = verdictTitle(pick.data);
  return {
    topic: {
      candidate_index: 0,
      format: "buy_wait_skip",
      theme: pick.data.name,
      title_idea: title,
      criterion: "Steam reviews, today's price and the lowest price tracked",
      reason: "Buy, Wait or Skip",
    },
    verdict: pick,
    brief: verdictBrief(pick.data, pick.verdict, pick.reason),
  };
}

/** The story a verdict episode is filed under: one game, Steam's data, no articles. */
export function verdictCluster(
  today: string,
  pick: VerdictPick,
  now: Date,
): StoryCluster {
  return {
    hash: `series:verdict:${today}`,
    headline: pick.topic.title_idea,
    items: [],
    sources: ["Steam", "CheapShark"],
    hasOfficial: true,
    corroborated: true,
    rumourSignals: false,
    newestAt: now.toISOString(),
    score: 0,
    gameHint: pick.verdict.data.name,
  };
}

/**
 * Writes the verdict Short. The verdict is recomputed from the stored data (never the writer's), the draft is checked
 * against the house rules with one rewrite, then fact-checked against the data with one more; it fails rather than
 * ship a figure the data does not hold. The fact-check may mend the draft itself (the Fact Vault's values, FACT_REPAIR's
 * "about" before a rounded figure) through `fix`, and only after a clean re-check of the mended script.
 */
export async function stepScriptVerdict(
  s: Services,
  ep: Episode,
  adjudicate: (
    script: Script,
    attempt: number,
    data: Array<{ title: string; facts: string }>,
    /** Applies fixes to the draft; returns how many places took them (0 means the draft did not hold the line). */
    fix: (fixes: Fix[]) => number,
  ) => Promise<string[]>,
): Promise<void> {
  const pick = ep.factcheck_json as Partial<VerdictPick> | null;
  const data = pick?.verdict?.data;
  if (!data) throw new FatalError("verdict episode has no price data");
  const { verdict, reason } = decideVerdict(data);
  const brief = verdictBrief(data, verdict, reason);
  let draft: VerdictDraft | undefined;
  let feedback: string[] = [];
  for (let attempt = 0; attempt < 2; attempt++) {
    draft = await writeVerdict(s.llm, brief, feedback);
    feedback = validateVerdict(draft, data, verdict);
    if (!feedback.length) break;
    if (attempt === 1)
      await logEvent(s.db, ep.id, "style_warnings", { problems: feedback });
  }
  if (!draft) throw new Error("verdict script produced nothing");
  const dataFacts = [
    {
      title:
        "The data this Short was built from (Steam's store and CheapShark's price history)",
      facts: brief,
    },
  ];
  // 10 Dec 2026: "Hollow Knight at $7.49" was thrown away over "$2.99", which the voice says as "three dollars",
  // because this lane passed no fix and FACT_REPAIR could not add "about". Only FACT_REPAIR's fixes are taken, each
  // after a clean re-check: the Fact Vault's values are refused (its blocker stands), since the vault knows the
  // store's price, not the lowest price this data holds, and its fixes are not checked again.
  let factRepaired = false;
  const fix = (fx: Fix[]): number => {
    if (fx.some((x) => x.why !== "fact repair")) return 0;
    const r = applyFixes(draft!, fx);
    draft = r.value;
    if (r.applied > 0) factRepaired = true;
    return r.applied;
  };
  for (let attempt = 0; attempt < 2; attempt++) {
    const factual = await adjudicate(
      verdictToScript(data, draft, verdict),
      attempt,
      dataFacts,
      fix,
    );
    if (!factual.length) break;
    // The last check's blockers stand: a rewrite here would ship unchecked.
    if (attempt === 1)
      throw new FatalError(`verdict fact-check still failing after a rewrite: ${factual[0]!.slice(0, 300)}`);
    draft = await writeVerdict(s.llm, brief, factual);
  }
  // A figure the data does not hold, or the verdict said wrong, never ships. Nothing rewrites the draft after this
  // point: a draft FACT_REPAIR mended goes out exactly as it was re-checked, or the step fails and runs again.
  const left = validateVerdict(draft, data, verdict).filter((p) =>
    /not a price|not a figure|verdict_line|US price/.test(p),
  );
  if (left.length)
    throw new Error(
      `verdict script not fit to voice${factRepaired ? " after fact repair" : ""}: ${left[0]}`,
    );
  const script = verdictToScript(data, draft, verdict);
  await guardScript(s, ep, script, "after writing");
  log("info", "verdict written", { episode: ep.id, game: data.name, verdict });
  await transition(s.db, ep.id, "selected", "scripted", {
    script_json: script,
    factcheck_json: {
      topic: pick?.topic,
      verdict: { data, verdict, reason },
      brief,
    },
  });
}

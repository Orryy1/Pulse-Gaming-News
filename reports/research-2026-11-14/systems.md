# Self-improving content systems: what the 2025-2026 evidence says, and what Pulse should build next

Research lens: architecture for autonomous, self-improving content systems. Written 14 Nov 2026.
Audience: the scheduled Claude tasks that ship one factory improvement every 4 hours, and the owner (plain-English summary first).

## Plain-English summary

The factory already measures a lot and already learns a little: it runs one A/B test at a time on Shorts, reads retention
curves, writes lessons for the writers and moves slots towards the formats that win subscribers. What it cannot yet do is
tell **whether its own judges and its own improvements are actually helping**. Nine quality judges score every script and
render, but no one checks whether a high clarity score goes with better viewing. A change ships every 4 hours, so when the
numbers move nobody can tell which change did it. The top fixes are therefore about measurement first (calibrate the judges,
keep a small untouched control group, tag every video with the exact prompt and settings that made it), then faster
learning (a bandit that tests several things at once and stops wasting videos on losers), then smarter memory (lessons that
are kept, counted and retired instead of rewritten from scratch every week). Synthetic "AI viewer" panels are not worth
building yet: the best evidence says they rank headlines barely better than chance.

## 1. What already exists (checked in C:\PulseFactory\factory\src, 14 Nov 2026)

| Area        | Module                                                                                                                                              | What it does                                                                                                                                                                                                  | Gap                                                                                                                                                                                                      |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Experiments | `growth.ts`                                                                                                                                         | One test at a time on news Shorts (hook style, then title shape, then cold-open length), alternate assignment, bootstrap over per-Short 3 s hold, needs 6 a side, winner at 90/100 draws, becomes the default | One factor at a time; fixed-horizon; losers keep getting half the traffic until the verdict; no pooling across formats                                                                                   |
| Experiments | `experiments.ts`                                                                                                                                    | Dated verdicts on desk question, narrator, labelled leaks                                                                                                                                                     | Hand-coded per test                                                                                                                                                                                      |
| Experiments | `weeklytest.ts`                                                                                                                                     | Round-up vs explainer weekly long video, 3 or 6 a side, 15% lead on 7-day views                                                                                                                               | Very slow (1 per week)                                                                                                                                                                                   |
| Experiments | `editorial/titles.ts`, `pipeline.ts`                                                                                                                | Generates Test & compare title and thumbnail variants for long videos                                                                                                                                         | Results are never read back into the factory                                                                                                                                                             |
| Learning    | `retentionlearn.ts` (RETENTION_LEARN, off)                                                                                                          | Lines up each retention drop with what was on screen and said; states patterns with MIN_VIDEOS each side                                                                                                      | Off by default; patterns become text, not tracked items                                                                                                                                                  |
| Learning    | `analyticsloop.ts`, `loopfeedback.ts`                                                                                                               | Weekly cross-platform report, Spearman rank correlations, lessons, posting picks, small story multiplier (all behind flags)                                                                                   | Lessons are regenerated weekly; stale after LOOP_STALE_DAYS; no record of which lesson helped                                                                                                            |
| Learning    | `analytics.ts` (`dropLessons`, `hookLessons`, `formatLessons`, `socialLessons`)                                                                     | Builds lesson text for writers from metrics                                                                                                                                                                   | Same: rebuilt each time, no provenance or helpful/harmful counts                                                                                                                                         |
| Learning    | `subslearn/learn.ts`                                                                                                                                | Moves slots between news and Why by subscribers per 1,000 views, with bounds                                                                                                                                  | Good bounded design; a model for the others                                                                                                                                                              |
| Reach       | `reach.ts`, `hits.ts`                                                                                                                               | Impressions CTR from the Reporting API; take-off detector                                                                                                                                                     | CTR not yet joined to judge scores                                                                                                                                                                       |
| Judges      | `editorial/clarity.ts`, `editorial/friendpass.ts`, `qa/rubric.ts`, `qa/releaseGate.ts`, `qa/gfxaudit.ts`, `qa/vision.ts`, spoiler guard, fact check | Score and gate                                                                                                                                                                                                | **No calibration against outcomes and no drift check.** `qa/rubric.ts` says ambers "are stored for correlation with audience data later"; nothing does that correlation yet (no grep hit for calibrat\*) |
| Health      | `doctor.ts`, `outputwatch.ts`, `alertlog.ts`, `alertdigest.ts`, `lib/breaker.ts`, `qa/retry.ts`                                                     | Boot checks, quiet-output alarm, alert ledger and digest, circuit breakers, fault-aware retries                                                                                                               | No per-episode trace with prompt version and cost; no automatic rollback of a bad change                                                                                                                 |
| Versioning  | none                                                                                                                                                |                                                                                                                                                                                                               | No `prompt_version` anywhere; an episode does not record which prompt text or settings produced it                                                                                                       |

## 2. Evidence by topic

### 2.1 LLM judges: agreement with outcomes and drift

- Zheng et al., "Judging LLM-as-a-Judge with MT-Bench and Chatbot Arena", June 2023: strong judges agree with human
  preference about 80% of the time, similar to human-human agreement, but show position, verbosity and self-preference bias.
- Shankar et al., "Who Validates the Validators?" (EvalGen), April 2024: **criteria drift**. People's grading criteria change
  as they see more outputs, so a judge prompt written once goes out of date. The fix is a small, regularly re-graded set.
- Thakur et al., "Judging the Judges", June 2024: even top judges can agree with humans on percentage while ranking items
  differently; use rank correlation (Spearman/Kendall) and Cohen's kappa, not raw agreement.
- Ye, Yoganarasimhan and Zheng, "LOLA: LLM-Assisted Online Learning Algorithm for Content Experiments", arXiv June 2024,
  Marketing Science 2025: on 17,681 Upworthy headline A/B tests, **prompted LLMs could not reliably pick the winning
  headline** (the later version is more pessimistic than v1, which reported at most about 65% on pairs). Embedding-based
  classifiers trained on outcome data did better. This is the most direct evidence that a writing-quality judge is not a
  click predictor.

Implication for Pulse: the clarity, friend-voice and graphics judges measure craft. That is fine as a floor, but nobody knows
whether a 9/10 script holds more viewers than a 7/10. If it does not, the judge is costing Codex calls and rewrites for
nothing, or worse, pushing scripts towards something viewers do not reward.

### 2.2 Prompt and program optimisation from outcome data

- DSPy (Khattab et al., October 2023) and MIPROv2 (Opsahl-Ong et al., June 2024): treat prompts as parameters and search
  instructions and examples against a metric.
- OPRO (Yang et al., September 2023), PromptBreeder (Fernando et al., September 2023): LLM-driven prompt evolution.
- GEPA (Agrawal et al., arXiv 2507.19457, July 2025, ICLR 2026 oral): reflective prompt evolution reads its own traces,
  proposes edits in plain language and keeps a Pareto set of candidates. About 10% average gain over GRPO with up to 35x
  fewer rollouts, and over 10% better than MIPROv2. Caveat: benchmark tasks with clean metrics, not creative work.
- The catch for Pulse: every optimiser needs a metric that is cheap to evaluate many times. Real retention costs a published
  video and 48 hours. So the optimiser must run against a **calibrated proxy** (section 3, items 1 and 5) and its winners
  must then be confirmed live through the bandit, never shipped straight to all Shorts. Optimising an uncalibrated judge is
  Goodhart's law in a loop.

### 2.3 Bandits and Bayesian experiments at small samples

- Russo et al., "A Tutorial on Thompson Sampling", 2018; Russo, "Simple Bayesian Algorithms for Best Arm Identification"
  (top-two Thompson sampling), 2016: Thompson sampling spends fewer trials on losers than fixed A/B splits, and the top-two
  variant is built for "find the best arm" rather than "maximise reward now", which suits format decisions.
- Netflix artwork personalisation (Netflix Tech Blog, December 2017): contextual bandits for thumbnails at scale.
- LOLA (2025, above): the best performer combined an LLM/embedding prior with a UCB bandit, and the gain was largest
  **when traffic was limited**, which is exactly Pulse's position (often 50 to a few thousand views a Short).
- YouTube Test & compare: thumbnails from 2024, titles rolled out to eligible creators by December 2025 (Search Engine
  Journal; Social Media Today). Winner is chosen by **watch time share**, not CTR, over up to about two weeks. Within-video
  randomisation is the cleanest causal data the channel can get, because topic and timing are identical across arms.

Implication: at 50 views a Short, the 3 s hold has a standard error of about 6 to 7 points, so one-factor-at-a-time tests
needing six a side take weeks each. A hierarchical Bayesian model (Shorts nested in format, partial pooling) plus Thompson
sampling over several factors at once can learn several things in the time `growth.ts` learns one.

### 2.4 Synthetic audience panels: for and against

For:

- Argyle et al., "Out of One, Many", Political Analysis 2023: conditioned GPT-3 reproduces subgroup survey patterns.
- Hewitt, Ashokkumar, Ghezae and Willer, "Predicting Results of Social Science Experiments Using LLMs", working paper 2024
  (revised later): GPT-4 simulated samples predicted survey-experiment treatment effects at r of about 0.85, and about 0.90
  on unpublished studies; but effect sizes were systematically overestimated.
- Maier et al. (PyMC Labs with Colgate-Palmolive), arXiv 2510.08338, October 2025: free-text answers mapped to Likert scores
  by embedding similarity ("semantic similarity rating") reached about 90% of human test-retest reliability for purchase
  intent, with realistic distributions. Direct numeric ratings from LLMs gave unrealistic distributions.
- An ACL Findings 2025 paper reports LLMs predicting whether YouTube videos trend at about 82% without fine-tuning, against
  80% for a supervised network (trend yes/no, not CTR or retention).

Against:

- LOLA (2025): prompted LLMs fail to pick the better headline on Upworthy at useful accuracy.
- Wang, Morgenstern and Dickerson, arXiv 2402.01908 (2024-2025): LLM personas misportray and flatten groups; less variance
  than real people.
- Bisbee et al., Political Analysis 2024: synthetic survey answers are too uniform and sensitive to prompt wording and model
  version (a form of judge drift).
- Recent multimodal work on MLLMs as video-study participants reports they struggle to match human engagement ratings
  (preprint; verify before relying on it).
- No study found that validates LLM "viewer" panels against real YouTube CTR or retention.

Verdict: survey-style aggregate effects can be simulated; individual clicks and second-by-second retention on a gaming
Short cannot, on current evidence. Do not build a synthetic panel as a gate. At most, run one in shadow and let the
calibration ledger (item 1) prove or kill it.

### 2.5 Multi-agent writer, editor and critic setups

- Self-Refine (Madaan et al., March 2023): generate, critique, revise loops improve outputs on many tasks.
- Agents' Room (Huot et al., Google DeepMind, October 2024, ICLR 2025): specialised planning and writing agents sharing a
  scratchpad produced long stories expert raters preferred over single-agent baselines.
- Chakrabarty et al., "Art or Artifice?", CHI 2024: LLM stories pass expert creativity tests 3 to 10 times less often than
  professional writing; "Can AI writing be salvaged?" (2024-2025): targeted expert-style editing of LLM idiosyncrasies
  (cliche, purple prose, unneeded exposition) measurably improves quality.
- Doshi and Hauser, Science Advances, July 2024: AI help raises individual creativity but makes outputs more similar to each
  other. For a channel this is the real risk: every Short sounding the same.
- Anthropic, "Building effective agents", December 2024: the evaluator-optimiser loop works when there are clear criteria and
  measurable improvement from feedback.

Implication: Pulse already has a strong chain (writer, fact check, friend pass, clarity judge, rewrite). The proven next
step is not more agents in series, it is **breadth then selection**: several hook and angle candidates from deliberately
different briefs, then a calibrated scorer and a sameness check pick one. Each extra serial rewrite risks flattening voice.

### 2.6 Memory and lesson systems

- Reflexion (Shinn et al., March 2023) and Generative Agents (Park et al., April 2023): agents store verbal reflections and
  retrieve them.
- ExpeL (Zhao et al., August 2023): insights extracted from successes and failures, with upvote/downvote/edit operations on
  an insight list, beat plain reflection.
- Dynamic Cheatsheet (Suzgun et al., April 2025): a persistent, self-curated memory of strategies improves test-time results.
- ACE, "Agentic Context Engineering" (Zhang et al., arXiv 2510.04618, October 2025, ICLR 2026): contexts as evolving
  playbooks with a generator, reflector and curator; **incremental itemised updates** with helpful/harmful counters instead
  of full rewrites. Names two failures: brevity bias (optimisers shrink advice to generic lines) and **context collapse**
  (rewriting the whole memory each step loses detail and drops performance). +10.6% on agent tasks.

Implication: Pulse's lessons are rebuilt from metrics weekly and expire. That avoids stale advice but is a monolithic rewrite:
exactly the ACE failure mode. Lessons should be items with an id, evidence, a first-seen date, helpful/harmful tallies and a
retirement rule.

### 2.7 Observability and self-healing

- OpenTelemetry GenAI semantic conventions (2024-2025) and tools built on them (Langfuse, Arize Phoenix, Braintrust): one
  trace per job with spans per model call, recording model, prompt version, tokens, cost and outcome; evals attached to
  traces.
- Google SRE practice: canary releases with automatic rollback on error budgets.
- Pulse already has the alert ledger, digest, quiet-output alarm, breakers and fault-aware retries, which is more than most
  small automated channels. Missing: a per-episode trace that ties prompt and setting versions to outcomes, and canarying
  of the 4-hourly improvements.

### 2.8 How AI media operations structure this

- Inception Point AI (reported September 2025, The Hollywood Reporter, TheWrap, Hume case study): about 3,000 podcast
  episodes a week at about $1 each, eight staff, profitable at roughly 20 listens. The model is volume plus programmatic ads,
  which is the opposite of Pulse's quality strategy and exactly what YouTube's July 2025 "inauthentic content" rename of the
  repetitious-content policy targets.
- Netflix (artwork bandits), Upworthy and The Washington Post (headline testing tools such as Bandito): the durable pattern
  is many cheap variants, randomised exposure and fast cutting of losers, with editorial humans setting the space.
- Lesson: the winners separate **generation** (cheap, many options), **selection** (calibrated to outcomes) and
  **memory** (what worked, with evidence). Pulse has strong generation and gates; selection and memory are the weak links.

## 3. Proposed upgrades, ranked

Ranking weighs expected effect on views and subscribers, how much later work depends on it, and build cost.

### 1. Judge calibration ledger and drift watch

- Evidence: EvalGen criteria drift (April 2024); Judging the Judges (June 2024); LOLA (2025) showing craft judges do not
  predict clicks.
- Expected effect: tells the factory within 3 to 4 weeks which of its nine judges predict 3 s hold, APV, CTR and subs per
  1,000 views. Judges with no link get their thresholds relaxed (saving Codex calls and rewrites); judges with a link get
  promoted into selection. Likely the single biggest saving of wasted effort.
- Build sketch: new `src/qa/calibration.ts`. Every judge already returns a score; write it to one table
  `judge_scores(episode_id, judge, version, score, created_at)` (clarity steps in `editorial/clarity.ts` clarityLog, rubric
  ambers in `qa/rubric.ts`, release-gate means in `qa/releaseGate.ts`, gfx audit). Weekly job joins to `video_metrics`
  (48h curve, retention row, `ctr` row from `reach.ts`) and reports Spearman and a simple quartile table per judge and
  format, reusing `spearman` from `analyticsloop.ts`. Drift: freeze 30 past scripts with known outcomes as an anchor set;
  re-score weekly; alert through `alertlog.ts` when a judge's mean moves more than 0.5 points or its rank order on the
  anchors changes (Kendall tau under 0.8). Codex model changes are the likely trigger.
- Risks: small samples give noisy correlations (state them only past 40 videos a format); gates filter the low end, so
  scores are range-restricted (log the pre-rewrite score too, not just the final one).

### 2. Version stamps on every episode, a frozen holdout and a change ledger

- Evidence: SRE canary practice; standard experimentation guidance (Kohavi et al., "Trustworthy Online Controlled
  Experiments", 2020) on holdouts for measuring cumulative change.
- Expected effect: today an improvement ships every 4 hours, so about 40 changes land between two weekly reports and none
  can be credited or blamed. A 10% holdout of news Shorts on a pinned baseline config shows whether the last month of
  changes added up to a real gain. Prompt hashes make items 4 and 5 possible.
- Build sketch: in `pipeline.ts`, at script and render time, write `assets_json.provenance = { prompt_hashes, settings_hash,
code_commit, models }` (hash each system prompt string in `editorial/*.ts`). New `src/changeledger.ts`: each scheduled
  improvement appends `{date, commit, setting, intent, metric}`; the weekly `analyticsloop.ts` report groups outcomes by
  change windows. Holdout: a `HOLDOUT_SHARE` setting; `growth.ts` already does alternate assignment, extend it so 1 in 10
  news Shorts uses a pinned settings snapshot, refreshed monthly.
- Risks: holdout Shorts may be slightly worse (that is the cost of knowing); pinning code paths is harder than pinning
  settings, so pin settings and prompts only.

### 3. Thompson sampling across hooks, title shapes and cold opens, with pooling

- Evidence: Russo 2016 and 2018; Netflix 2017; LOLA (2025) gains largest at low traffic.
- Expected effect: learns 3 to 4 factors in parallel instead of one, and moves traffic away from a losing variant after a
  handful of Shorts instead of after the verdict. Roughly halves the videos spent on losers.
- Build sketch: extend `growth.ts` (keep its bootstrap as the final verdict so the owner's plain-English posts still work).
  Each factor gets arms; each Short draws one arm per factor (factorial, so effects can be estimated separately). Model: per
  arm, a normal posterior on 3 s hold with partial pooling across formats (a two-level model: arm effect plus format
  baseline), updated from `captureCurves`. Use top-two Thompson sampling for "pick the best and move on", floor each arm at
  15% share so no arm starves, and retire an arm when P(best) is under 5% after 8 Shorts. Optional prior from item 5.
- Risks: interactions between factors (keep to 2 to 3 arms each); topic mix confounds (stratify by story type, which
  `script_json.story_type` already holds); YouTube's distribution can shift week to week (use a discounted posterior, half
  life about 21 days).

### 4. ACE-style lesson playbook with provenance and retirement

- Evidence: ACE (October 2025, ICLR 2026); ExpeL (2023); Dynamic Cheatsheet (2025).
- Expected effect: writers get a stable, growing playbook of proven advice instead of a weekly rewritten list, which avoids
  losing good lessons when a week's data is thin and stops contradictory advice. ACE reports about 10% gains on agent tasks;
  for Pulse the gain shows up as fewer repeated mistakes.
- Build sketch: new table `lessons(id, text, scope, evidence_json, first_seen, last_confirmed, helpful, harmful, status)`.
  `retentionlearn.ts`, `analytics.ts` (`dropLessons`, `hookLessons`, `formatLessons`) and `analyticsloop.ts` stop emitting
  free text and instead propose deltas (add, confirm, weaken, retire) to a curator in `loopfeedback.ts`. Every episode stores
  which lesson ids its writer saw (item 2 provenance). Weekly: a lesson's helpful/harmful tallies come from outcomes of
  Shorts that saw it versus the holdout. Lessons cap at about 25 active per writer; retire after 4 weeks unconfirmed.
- Risks: correlated lessons credited for each other's effects; a curator model might reword items (store text as immutable,
  allow only status changes and new items).

### 5. Outcome-trained hook and title scorer (embeddings plus regression)

- Evidence: LOLA (2025): embedding plus a trained head beat prompted LLMs on headline winners; ACL Findings 2025 trend
  prediction.
- Expected effect: a cheap prior for which hook and title will hold viewers, trained on Pulse's own 130+ Shorts a month.
  Used to pick among writer candidates (item 7) and as the bandit prior (item 3). Expect modest accuracy (maybe 60% on pairs)
  rising with data; even that beats a coin flip at zero view cost.
- Build sketch: embed hook text, title and first 10 s of narration with a local embedding model on the PC's Ollama (no paid
  API, per the vision-relay rule); ridge or logistic regression in TypeScript predicting 3 s hold and CTR, stratified by
  format. New `src/editorial/hookscore.ts`; retrain weekly from `video_metrics`; report its out-of-sample accuracy in the
  calibration ledger (item 1) and switch it off automatically if it does not beat 55%.
- Risks: learns topic popularity (GTA) rather than wording; control by including game and story type as features. Overfit
  on small data; keep the model linear.

### 6. Breadth then selection, with a sameness guard

- Evidence: Agents' Room (ICLR 2025); Chakrabarty et al. (CHI 2024, 2025); Doshi and Hauser (Science Advances, July 2024) on
  homogenisation.
- Expected effect: better hooks by choosing from 4 to 6 genuinely different candidates instead of polishing one; fewer
  "every Short sounds the same" failures that sap returning viewers.
- Build sketch: in the news writer (`editorial/editorial.ts`, `editorial/rehooks.ts`, `editorial/openloops.ts`), ask Codex
  for hook candidates from distinct angle briefs (the titleshape angles in `editorial/titleshape.ts` are a ready list). Pick
  with item 5's scorer plus the clarity judge; reject any candidate whose embedding is above 0.9 cosine to the last 30
  published hooks (store embeddings beside item 5's). Hooks only: the body still goes through the existing chain.
- Risks: more Codex calls per Short (cap at one extra call by asking for all candidates in one response); the scorer can
  push towards one shape, which the sameness guard counters.

### 7. GEPA-style offline prompt evolution, confirmed live

- Evidence: GEPA (July 2025, ICLR 2026); MIPROv2 (2024); DSPy (2023).
- Expected effect: steadier improvement of the writer prompts than hand edits every 4 hours, with every change traceable.
  Only worth it once items 1 and 5 give a trustworthy reward.
- Build sketch: a weekly Codex job (`src/tools/promptevolve.ts`) takes a writer prompt, replays it on the last 40 stories,
  scores outputs with the calibrated reward (item 5 score plus passing every existing gate, including the fact-check guard),
  reflects on the worst traces and proposes edits; keeps a Pareto set. The best candidate enters item 3's bandit as a new
  arm at 15% share; it becomes the default only on a live win. Respect the Codex boundary: proposals are written to a branch
  and the scheduled task merges.
- Risks: Goodhart (optimising the proxy, not viewers), which is why live confirmation is mandatory; brevity bias (ACE)
  where prompts shrink to generic advice; forbid removing the factual-safety rules.

### 8. Per-episode traces and automatic rollback of bad changes

- Evidence: OpenTelemetry GenAI conventions (2024-2025); SRE canaries.
- Expected effect: when a change breaks something subtle (like the 6 Nov wrong pause, or the 4 Nov writer notes narrated
  in a published video), it is caught on the first few episodes and reverted without the owner.
- Build sketch: in `pipeline.ts`, wrap each stage in a span written to an `episode_trace` table (stage, model, prompt hash,
  tokens, cost, duration, gate verdict). The change ledger (item 2) marks each new setting as canary for its first 6
  episodes; `alertdigest.ts` compares canary gate-failure and render-failure rates with the previous 30 episodes and, past a
  threshold, flips the setting back through the same settings overrides `experiments.ts` uses, with one Discord post.
- Risks: false rollbacks on noisy small counts (require 3 failures in the first 6 and a rate at least double baseline);
  only settings changes can be auto-reverted, code changes get an alert instead.

### Not recommended now: synthetic viewer panel

- Evidence for and against in 2.4. Survey-style aggregate effects simulate well; headline clicks and retention do not.
- If built at all: shadow mode only, using semantic-similarity elicitation (PyMC Labs, October 2025) rather than numeric
  ratings, scored in the calibration ledger; promote only if it beats item 5's scorer out of sample.

### Also cheap and worth doing

- Read Test & compare results back. Titles and thumbnails are tested on every long video, but the winners never reach the
  factory. A Brave browser task (as the X posting already uses) can record the winner and watch-time shares into a
  `title_tests` table monthly; these are the channel's cleanest causal results and should feed the lessons playbook and
  the title writer in `editorial/titles.ts`.
- Turn on `RETENTION_LEARN` once item 4's table exists, so its lessons land as tracked items from day one.

## 4. Sequencing

1. Week 1: items 2 (provenance stamps and change ledger first, holdout second) and 1 (start logging judge scores now;
   correlations become readable after about 3 weeks).
2. Week 2: item 8 canary and rollback; item 3 bandit replacing the one-at-a-time loop.
3. Weeks 3-4: item 4 playbook; item 5 scorer once 3 weeks of logged data exist; item 6 breadth then selection.
4. From week 5: item 7, only if the scorer beats 55% out of sample.

## Sources

- Zheng et al. 2023, MT-Bench: https://arxiv.org/abs/2306.05685
- Shankar et al. 2024, Who Validates the Validators: https://arxiv.org/abs/2404.12272
- Thakur et al. 2024, Judging the Judges: https://arxiv.org/abs/2406.12624
- Ye, Yoganarasimhan, Zheng, LOLA: https://arxiv.org/abs/2406.02611v3 ; Marketing Science 2025: https://ideas.repec.org/a/inm/ormksc/v44y2025i5p995-1016.html
- Khattab et al. 2023, DSPy: https://arxiv.org/abs/2310.03714
- Opsahl-Ong et al. 2024, MIPROv2: https://arxiv.org/abs/2406.11695
- Agrawal et al. 2025, GEPA: https://arxiv.org/abs/2507.19457
- Zhang et al. 2025, ACE: https://arxiv.org/abs/2510.04618 ; ICLR 2026: https://iclr.cc/virtual/2026/poster/10008343
- Zhao et al. 2023, ExpeL: https://arxiv.org/abs/2308.10144
- Suzgun et al. 2025, Dynamic Cheatsheet: https://arxiv.org/abs/2504.07952
- Russo et al. 2018, Thompson sampling tutorial: https://arxiv.org/abs/1707.02038
- Russo 2016, top-two Thompson sampling: https://arxiv.org/abs/1602.08448
- Netflix Tech Blog 2017, artwork personalisation: https://netflixtechblog.com/artwork-personalization-c589f074ad76
- YouTube title Test & compare rollout: https://www.searchenginejournal.com/youtube-title-a-b-testing-rolls-out-globally-to-creators/562571/ ; https://www.socialmediatoday.com/news/youtube-adds-title-testing-youtube-studio/753015/
- Hewitt, Ashokkumar, Ghezae, Willer 2024: https://ai4pb.stanford.edu/projects/predicting-results-of-social-science-experiments-using-large-language-models
- Maier et al. 2025, semantic similarity rating: https://arxiv.org/abs/2510.08338
- Wang, Morgenstern, Dickerson: https://arxiv.org/abs/2402.01908
- Argyle et al. 2023, Out of One, Many: https://arxiv.org/abs/2209.06899
- LLM YouTube popularity prediction, ACL Findings 2025: https://preview.aclanthology.org/landing_page/2025.findings-acl.597.pdf
- Huot et al. 2024, Agents' Room: https://arxiv.org/abs/2410.02603v2
- Chakrabarty et al. 2024, Art or Artifice: https://arxiv.org/abs/2309.14556
- Madaan et al. 2023, Self-Refine: https://arxiv.org/abs/2303.17651
- Doshi and Hauser 2024, Science Advances: https://www.science.org/doi/10.1126/sciadv.adn5290
- Anthropic 2024, Building effective agents: https://www.anthropic.com/research/building-effective-agents
- Inception Point AI coverage: https://www.thewrap.com/ai-podcasts-hosts-inception-point-ai ; https://www.implicator.ai/the-dollar-episode-how-inception-point-ai-turned-podcasting-into-arbitrage/

Notes on confidence: the LOLA accuracy figures changed between paper versions; the Hewitt numbers differ between the working
paper and the revision; the multimodal "synthetic video participants" preprint was seen only in a summary and is not relied on.

# Pulse experiments

The ledger for the weekly growth cycle (Thursdays, task pulse-weekly-improvement). Every change being tested has a hypothesis, the setting, how it is compared, a pass mark and an end date, written before it starts. The cycle judges each one: keep, revert or extend once.

Baseline, 14 Oct to 11 Nov 2026 (28 days): YouTube Shorts 41,042 views over 113 (16 subscribers gained, about 0.4 per 1,000 Shorts views); TikTok 46,850 over 54 posts (typical post 727); Instagram 26,771 over 117 Reels; long videos 1,770 views over 7; 49 subscribers in total.

## Running

| #   | Change (started)                                                             | Setting                                                           | Compared how                                                                         | Pass mark                                                                                    | Judge on                                   |
| --- | ---------------------------------------------------------------------------- | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------- | ------------------------------------------ |
| 1   | Friend voice from the 11 Nov voice study, friend pass (11 Nov 18:50). NOTE 18 Nov: Claude refused every call from 12 Nov (API spend cap), so every pass and script since was written by Codex, and 8 to 11 Nov was mostly Codex too (trial). Read the verdict as friend voice + new narrator + Codex writer together, never as an Opus result | FRIEND_PASS, FRIEND_PASS_TIER=top                                 | Shorts from 12 Nov against 14 Oct to 11 Nov                                          | Average viewed up 3 points or more, and subscribers per 1,000 Shorts views up, on 40+ Shorts | 3 Dec                                      |
| 2   | Expressive narration, voice C with the creator mic (11 Nov 14:31)            | VOICE_STABILITY=0.5, VOICE_TAGS, VOICE_MIC_CHAIN, SHORT_SPEED=1.1 | Same before and after window as 1 (both started the same day, so read them together) | 3-second hold not worse; average viewed up                                                   | 3 Dec                                      |
| 3   | DECIDED 26 Nov (see Decided). TikTok 4 a day, 3 hours apart, best pick (11 Nov)                            | TIKTOK_DAILY=4, TIKTOK_GAP_MINUTES=180                            | Middle-post views against the 7 to 8 Nov runs                                        | No run of 3+ posts under a tenth of usual views; median post views at or above 727           | 2 Dec                                      |
| 4   | Instagram best 3 a day, 2 hours apart (11 Nov)                               | INSTAGRAM_DAILY=3, INSTAGRAM_GAP_MINUTES=120                      | Median Reel views against the baseline                                               | Median up                                                                                    | 2 Dec                                      |
| 5   | Fandom and "why" stories favoured in picks and posting (11 Nov)              | ANALYTICS_LOOP_POSTING, ANALYTICS_LOOP_SCORING                    | Breakout share and subscribers per 1,000 views                                       | 0.8 subscribers per 1,000 Shorts views over the 28 days to 9 Dec                             | 10 Dec                                     |
| 6   | Facebook paused (11 Nov)                                                     | CROSSPOST_FACEBOOK=false                                          | n/a                                                                                  | Revisit only if a reason appears                                                             | 10 Dec                                     |
| 7   | CLOSED 26 Nov, not measurable (see Decided). GTA Part 1 retitled for search (11 Nov)                                      | YouTube title                                                     | Views in the 48 hours before and after                                               | Views per day up                                                                             | 14 Nov                                     |
| 8   | The launch-day documentary as the long-video test (21 Nov)                   | n/a                                                               | Its own views                                                                        | 1,000+ views in its first 14 days, else pause long videos                                    | 5 Dec (task pulse-long-video-verdict-5dec) |

## Ready to start after 22 Nov (pre-built, off)

- The GTA VI strand and Shorts length lanes (branch claude/strand-lengths).
- Short structure rotation, the argues check and same-day angles (branch claude/skeletons).
- "The Story of Every GTA Game" (branch claude/everygame).
- Apple Vision framing (branch claude/appletools).
- Writer lessons from the analytics loop (ANALYTICS_LOOP_LESSONS) once its fit test reports on 25 Nov.

## Decided

### 26 Nov 2026 (weekly cycle)

- **3. TikTok 4 a day, 3 hours apart: passed, then superseded by the owner.** 11 to 20 Nov: 25 posts, median 730 views (pass mark 727), longest run under a tenth of usual 2 posts (pass: no run of 3+). On 20 Nov 12:40 the owner moved TikTok to every Short, 45 minutes apart (TIKTOK_DAILY=0, TIKTOK_GAP_MINUTES=45). First 12 posts since: median 160 and one dead run of 3 on 20 to 21 Nov (young posts, not judged). Owner's setting kept; result sent to Martin for information.
- **7. GTA Part 1 retitle: closed, not measurable.** No daily view history is stored for the 48 hours either side of 11 Nov. Title kept.
- **Pip (was e4) moved back to the backlog.** It never started: MASCOT_SHARE is unset on the Mac. First to start when the Instagram test ends on 2 Dec, if the guardrail is clear.

Interim readings (not verdicts):

- **1 and 2. Friend voice and voice:** 56 Shorts from 12 to 23 Nov against 117 from 14 Oct to 11 Nov: average viewed 56.7% against 62.1% views-weighted (median per Short 54.6% against 50.8%), subscribers per 1,000 0.30 against 0.37 (4 against 18). Failing so far; judge 3 Dec. If it fails, only FRIEND_PASS is ours to revert: the narrator and the friend tone are the owner's choices.
- **4. Instagram 3 a day:** 36 Reels with readings, median 133 (11 to 20 Nov) and 366 (20 to 23 Nov, 9 young Reels) against 143.5. Under 40; judge 2 Dec.
- **5. Fandom and why:** 0.36 subscribers per 1,000 Shorts views (19 to 26 Nov) against the 0.8 pass mark. The series report's "kill" for The Why rests on 3 subscribers against 3; the series verdict stays on 5 Dec as planned.

**Guardrail:** core numbers fell more than 20% week on week (Shorts views 5,596 against 9,399; watch hours 19 against 54). The cause is output (28 Shorts against 37 after the 24 to 25 Nov writing outage; median views per Short held, 168 against 149), so nothing new started this week. The newest change (story premise gate, 26 Nov 10:55) came after the drop, so it was not reverted.

- **1 and 2, decided 3 Dec (friend pass, expressive narration): failed.** Average viewed 56.6% (12 to 23 Nov) and 58.1% (24 Nov to 2 Dec) against 62.1%; subscribers per 1,000 about 0.29 against 0.37. FRIEND_PASS=documentary (off for Shorts). Narrator and tone kept, owner's choice.
- **Started 3 Dec: no GTA search Shorts** (SEARCH_PER_DAY=0, SEARCH_PER_DAY_LAUNCH=0). Pass: median views a Short, 7-day readings, above 100 over 20 Shorts; judge 17 Dec.

### 10 Dec 2026 (weekly cycle)

- **5. Fandom and why weighting (e3): failed its pass mark.** 0.25 subscribers per 1,000 Shorts views over 9 Nov to 7 Dec (11 on 44,372) and 0.28 in 3 to 10 Dec, against 0.8 (baseline 0.39). Not reverted: the 10 Dec daily review kept it on separate breakout evidence, and a switch-off now would be a second change during a guardrail trip. No subscriber effect is claimed; conversion becomes its own test.
- **Story premise gate (e6, STORY_PREMISE_GATE_SHARE=0.5, started 26 Nov): extended once to 24 Dec.** News lane, arms rebuilt from slot times: gate 7 Shorts, median 86, engaged 49.9%; open 9, median 179, engaged 46.7%. The gate dropped stories only twice in 14 days, so the arms barely differ and the gap is noise. Pass mark unchanged (engaged +5 points, median no lower, 20 a side).
- **No GTA search Shorts (e5): interim.** 13 public Shorts since 3 Dec, median 384 so far against 115; under 20 Shorts. Judge 17 Dec.
- **Guardrail tripped again, nothing started.** Shorts views 3,540 against 10,017 and watch hours 12.7 against 29.5, caused by output (13 Shorts against 22) while the median per Short rose. The newest change, REPEAT_GUARD (9 Dec 23:00, deploy pending), came after the drop, so it was not reverted.
- **Fixed live:** the cut-down jBfV2GeOlRs carried the ranking template title "1 Half-Life: Alyx Games Ranked Worst to Best"; retitled to its own title, confirmed on YouTube.

### 3 Dec 2026 (weekly cycle)

- **1 and 2. Friend pass and expressive narration: failed, reverted** by this morning's daily review (numbers above). Checked on the Mac: FRIEND_PASS=documentary.
- **4. Instagram 3 a day: passed, kept.** 47 Reels from 11 to 27 Nov, 72-hour median 152 against 143.5. Marginal: the 2 to 10 Nov 72-hour median was 148.
- **5. Fandom and why (interim):** 0.21 subscribers per 1,000 Shorts views (5 on 24,356, published 12 to 30 Nov) against 0.8. Judge 10 Dec.
- **Guardrail tripped, nothing started.** Median per Short 86 (26 Nov to 3 Dec, 23 Shorts) against 152 (19 to 25 Nov, 22); 72-hour medians on 30 Nov 100 against 210. GTA 6 Shorts read 39 (9) against 97 (13); the rest 392.5 (14) against 256 (9). Total views level (7,274 against 7,288 on public counts; the older week has had longer). The friend pass is the revert. GAME_DAY_CAP and the search stop are newer but cut the Shorts that cause the fall, so they stay on.
- **Pip and the OPEN_MOTION split wait** for the guardrail to clear. OPEN_MOTION also needs a new reason: the 30 Nov retention model (154 Shorts) reads opening on moving footage as 16 points worse, against the still-picture finding of 18 points worse. The two must be reconciled before it is built.

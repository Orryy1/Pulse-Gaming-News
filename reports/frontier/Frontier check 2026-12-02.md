# Frontier check 2 Dec 2026

Weekly check, run on the PC. It covers the 22 Shorts and 2 long videos Pulse published from 25 Nov 11:00 to 1 Dec (today's 11:39 Short was not yet in the export). Three blind script judges, a retention rerun on 89 Shorts and a blind packaging test. The ranking was done on Opus; this session could not use Fable.

**Caveats this week**

- **No transcripts.** The Mac mini's signed YouTube lane was blocked until 13:55 UTC (bot check, from its guard file), so nothing was fetched. New breakouts come from the Data API (titles, views, lengths). The "frontier" script column is the 10 breakouts of 19 Nov, marked again.
- **Small outliers not marked, and the finder was not run.** The task fired at 11:43, after the finder's 11:30 cut-off. The outlier titles below come from the 54 studied channels only (128 API units), so they are not comparable with 25 Nov's search.
- **Output was thin.** 22 Shorts against 31 last week, none on 30 Nov and one on 1 Dec. The logs show 10 rendered Shorts given up on 1 Dec with connection errors (ECONNRESET or EPIPE); the fault ledger (2 Dec) has the cause and a queued fix.

## Pulse against the frontier and small outliers, craft by craft

| Craft                 | Pulse this week                                                                                                                       | Frontier                                       | Small outliers (titles only)                                                                              |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Script                | editor 3.1, audience 3.4, human 3.3                                                                                                   | editor 4.5, audience 4.1, human 6.0            | Not measured                                                                                              |
| Story choice          | 10 of 22 on GTA 6: median 29 views. The other 11 with readings: 630                                                                   | Argument or one incident                       | PatchedOut: one odd incident, median 739,000 on 15,300 subscribers                                        |
| Visuals               | QA footage share median 0.66 (0 to 1.0). Frame sheets: see below                                                                      | 75 to 96% moving footage (19 Nov figures)      | Not measured                                                                                              |
| Edit and pace         | 17 to 25 cuts a minute, median 19.5 (3.3 per 10 s); median length 36 s                                                                | 1.8 to 2.1 per 10 s (19 Nov figures)           | PatchedOut 19 to 28 s; others 48 to 70 s, up to 179 s                                                     |
| Sound                 | 5 cues on 19 Shorts, 6 on 3                                                                                                           | 0 to 5, one bed, no sting (19 Nov figures)     | Not measured                                                                                              |
| Packaging             | Metal Gear ranking 5th of 6, GTA guide 6th of 6 in the blind click test                                                               | GameSight: one action or a number, logo, arrow | Incident titles with a person or studio named                                                             |
| Branding and sameness | "I'd" in 16 of 22 (was 24 of 31); "My verdict" 2 (was 14 of 31); "Grand Theft Auto 6" spoken in full on 6 | Each Short its own shape                       | GameSight's 14 uploads since 18 Nov: the beginner guide 98,000, the rest 14,000 or less, most under 1,000 |

Breakouts worth reading, all since 18 Nov at 3 times the channel's median or more: "How Rockstar's plan failed" (Legendary Drops, 1.97M), "Why Call of Duty Removed Health Bars" (Jaewoo, 494,000, 33 s), "Ocarina of Time is Getting Review Bombed" (Joeshi 2, 900,000, 3.1 comments per 1,000) and "GTA 6 Fans Are WRONG About 30fps" (Reforge, 247,000, 2,112 comments). GTA 6 in-game moments still lead, with channels showing their own play.

Premise shapes that repeat from 25 Nov: "the game doesn't tell you" lists, hidden places and a stated stance. New this week: one-incident stories (PatchedOut) and "why X removed Y" (Jaewoo). Head-to-heads and "I ranked" lists did not show in these channels.

## Script marks, drift-corrected, with last week

Drift this sitting: editor +0.57 overall (clarity 0.82, hook 0.63, payoff 0.70, voice 0.58, human 0.48), audience +0.23.

| Dimension           | Pulse 2 Dec | Pulse 25 Nov | Frontier set 2 Dec | Frontier set 25 Nov |
| ------------------- | ----------- | ------------ | ------------------ | ------------------- |
| Clarity             | 4.2         | 4.7          | 5.2                | 5.1                 |
| Hook                | 4.4         | 4.1          | 5.2                | 5.3                 |
| Payoff              | 3.0         | 2.7          | 4.2                | 4.0                 |
| Voice               | 3.6         | 3.2          | 6.2                | 6.1                 |
| Sounds human        | 3.3         | 2.9          | 6.0                | 6.6                 |
| Editor's overall    | 3.1         | 3.2          | 4.5                | 4.3                 |
| Audience's overall  | 3.4         | 4.1          | 4.1                | 4.3                 |
| Predicted to finish | 2 of 22     | 10 of 24     | 3 of 10            | 4 of 10             |

- 0 of 22 at 7.5, 0 at 8. Best: "Bungie's Halo Exit Took Two More Games" 6.4, then three at 4.4.
- Anchors: room final 7.4, room edited 6.5, editor's loop 6.0, human hits 4.9, early November Pulse 3.1. The unchanged frontier set moved +0.26 overall, so a difference under about 0.3 is noise; Pulse is flat on the editor's mark. The audience fall (0.7) is larger than that.

| Arm this week                  | Shorts | Editor | Human | Finish |
| ------------------------------ | ------ | ------ | ----- | ------ |
| Room wrote                     | 5      | 4.3    | 4.6   | 2      |
| Room control                   | 7      | 2.7    | 2.9   | 0      |
| Codex fallback writer          | 10     | 2.2    | 2.5   | 0      |
| Claude writer                  | 5      | 3.7    | 3.9   | 0      |
| Ending forms (no "My verdict") | 5      | 2.7    | 2.9   | 0      |
| GTA                            | 10     | 2.4    | 2.7   | 1      |
| Not GTA                        | 12     | 3.7    | 3.8   | 1      |

Arms overlap: 7 of the 10 Codex Shorts are GTA and none of the room's are. ENDING_FORMS has 5 against 1, so it cannot be judged. Judges' usual notes: muddled logic and non sequiturs ("Lucia"), repeated advice endings, feature lists and news-desk tone.

## Do the marks still track real viewers

89 Shorts with 100 or more views, at least 4 days old (72 last week):

| Feature               | Average viewed | Last week | Stayed   |
| --------------------- | -------------- | --------- | -------- |
| One point all the way | 0.27           | 0.33      | 0.22     |
| Surprise              | 0.23           | -         | 0.10     |
| Conflict              | 0.22           | 0.18      | 0.13     |
| Sounds human          | 0.13           | 0.25      | 0.27     |
| Payoff                | 0.11           | 0.11      | 0.14     |
| Specific              | 0.10           | 0.18      | 0.20     |
| Clarity               | 0.09           | 0.15      | 0.19     |
| Editor's overall      | 0.16           | 0.17      | **0.27** |

The overall mark against stayed-versus-swiped is 0.27, up from 0.20. It is not under 0.2, so no re-weighting. All links are weak; length has the strongest link to average viewed (minus 0.48). A stated stance has none (minus 0.14). This is a rerun on a growing set, so the weeks overlap.

## Frame sheets

See the last section, added when the orchestrator job finishes.

## The three biggest gaps (queue items 68 to 70)

1. **Story choice: GTA 6 news instead of one-incident stories.** 29 against 630 median views this week; 86 (27 Shorts) against 422 (20) since 18 Nov. `STORY_INCIDENT_SHARE`, off by default, 50/50 by news slot, after STORY_PREMISE_GATE is judged. Pass: median 7-day views twice arm A, engaged rate no lower, 20 a side. Evidence: strong on views, untested as a cause.
2. **A writer floor.** 10 of 22 Shorts were Codex fallback scripts: 2.2 against 4.3 for the room. The room is off on the Mac mini. `WRITER_FLOOR_SHARE`, off by default, 50/50 by episode, breaking exempt. Pass: blind overall +1.0, average viewed no lower, output down no more than 10%, 20 a side.
3. **Long-video packaging says nothing.** 5th and 6th of 6. `LONG_THUMB_CLAIM`, off by default, 50/50 by long video. Pass: blind top 3 on 70% and 7-day views 1.5 times, 8 a side.

Still open from 25 Nov: item 48 (moving opening, phrase captions) is not marked as built in the queue. Not repeated here.

## What could not be measured

- Transcripts, watch analyses and downloads for new breakouts and small outliers (YouTube guard).
- The small-outlier finder (11:30 cut-off).
- Sound order. Only the QA cue count is available.
- Sheets of most published Shorts: the Mac mini keeps the video files for the newest only, and Pulse's own YouTube copies were off limits.

# Frontier check 9 Dec 2026

Weekly check, run on the PC. It covers the 12 Shorts and 2 long videos Pulse published from 2 Dec 11:39 to 8 Dec. It used three blind script judges, a retention rerun on 101 Shorts and a blind packaging test. The ranking was done on Opus.

**Caveats this week**

- **No new transcripts.** The PC's first caption fetch (13:26) got HTTP 429 (too many requests) from YouTube, so the job stopped there as the rules say. The Mac mini's guard was clear. New breakouts come from the Data API (titles, views, lengths). The "frontier" script column is the 10 breakouts of 19 Nov, marked again.
- **Small outliers not marked, and the finder was not run.** The task fired at 11:54, after the finder's 11:30 cut-off, for the second week running. The task should fire before 11:30, or the cut-off should move. The outlier titles below come from the 54 studied channels only (125 API units, plus about 200 for one search).
- **Output collapsed.** 12 Shorts against 22 last week and 31 the week before. Only one Short has gone out since 5 Dec, and none on 6, 7 or 9 Dec. Three Shorts rendered on 5 Dec were never published. Claude's week was spent from 6 Dec. The yield work (3 Dec) and the 6 Dec pause list own this, so it is not ranked here.
- **The factory's quality measures are empty** in the admin export (rubric null on every episode). The QA readings below come from each episode's own QA record (11 of 12 Shorts).

## Pulse against the frontier and small outliers, craft by craft

| Craft                 | Pulse this week                                                                                       | Frontier                                       | Small outliers (titles only)                                                                |
| --------------------- | ----------------------------------------------------------------------------------------------------- | ---------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Script                | editor 4.2, audience 4.0, human 3.9                                                                   | editor 4.1, audience 3.8, human 6.1            | Not measured                                                                                |
| Story choice          | 3 of 12 on GTA 6 (editor 3.4). Best: Half-Life 2 why Short, 1,043 views at 67%. Median 207 views, 49% | Single-game strands; a person or studio acting | StraightTalk Gaming 2.9M on 6,400 subscribers; L-LAB 3.5M on 13,000; Joeshi 2 1.5M on 5,810 |
| Visuals               | QA footage share median 0.57 (0 to 0.83); one picture used up to 5 times in one Short                 | 75 to 96% moving footage (19 Nov figures)      | Not measured                                                                                |
| Edit and pace         | 20 to 27 cuts a minute, median 22 (3.7 per 10 s); median length 38 s                                  | 1.8 to 2.1 per 10 s (19 Nov figures)           | PatchedOut 19 to 28 s                                                                       |
| Sound                 | 5 cues on most Shorts, 6 at most                                                                      | 0 to 5, one bed, no sting (19 Nov figures)     | Not measured                                                                                |
| Packaging             | Monster Hunter ranking 3rd of 6 in the blind click test (last week 5th and 6th)                       | GameSight: one action or a number, logo, arrow | Question titles on one game: "Can you...", "Is X ACTUALLY...", "Nintendo CHANGED..."        |
| Branding and sameness | "I'd" in 7 of 12 (16 of 22 last week); "My verdict" 3; "Grand Theft Auto" spoken in full on 1         | Each Short its own shape                       | GameSight's 7 uploads since 25 Nov: 267 to 1,074 views, against a channel median of 1,400   |

Breakouts worth reading, all since 25 Nov at 3 times the channel's median or more: "Just Deleted GTA 6's First-Person Mode" (PatchedOut, 6.1M on 16,000 subscribers), "Never interrupt this mermaid in GTA 6" (L-LAB, 3.5M), "I went back where Lucia hid the gun" (StraightTalk Gaming, 2.9M on 6,400), "How Rockstar's plan failed" (Legendary Drops, 3.1M), "GTA VI has one major flaw" (Luke Stephens, 987,000) and Epix Gaming's "I Tried GTA 5 / RDR2 / Cyberpunk After GTA 6" series (216,000 to 498,000 each). Long videos: "I Played Resident Evil 1996 Without Nostalgia" (Nerd Dumb, 106,000 on 4,200, 135 times its median) and "Crimson Desert Didn't Even Get A GOTY Nomination" (Mr. Liam, 164,000 on 9,700).

Premise shapes that repeat: the player's own GTA 6 discoveries ("I went back", "Never X in GTA 6"), "I tried X after GTA 6" head-to-heads, a stated stance and one incident. New this week: daily single-game question strands on a hot release. KnightPohtaytoe (210,000 subscribers) put 24 of its last 30 Shorts on the Ocarina of Time remake, one a day, median 442,000. Same story, different angle: on the Kirby game-key card, Joeshi 2 drew 232,000 with "Nintendo Explained Kirby's Game Key Card"; Pulse drew 128.

## Script marks, drift-corrected, with last week

Drift this sitting: editor +0.32 overall (clarity 0.47, hook 0.68, payoff 0.50, voice 0.37, human 0.33), audience +0.37.

| Dimension           | Pulse 9 Dec | Pulse 2 Dec | Frontier set 9 Dec | Frontier set 2 Dec |
| ------------------- | ----------- | ----------- | ------------------ | ------------------ |
| Clarity             | 5.4         | 4.2         | 4.9                | 5.2                |
| Hook                | 5.0         | 4.4         | 4.8                | 5.2                |
| Payoff              | 3.8         | 3.0         | 3.8                | 4.2                |
| Voice               | 4.4         | 3.6         | 5.9                | 6.2                |
| Sounds human        | 3.9         | 3.3         | 6.1                | 6.0                |
| Editor's overall    | 4.2         | 3.1         | 4.1                | 4.5                |
| Audience's overall  | 4.0         | 3.4         | 3.8                | 4.1                |
| Predicted to finish | 10 of 12    | 2 of 22     | 3 of 10            | 3 of 10            |

- 0 of 12 at 7.5, 0 at 8. Best: "Kirby's $79.99 Box Is a Game-Key Card" 5.7, then three at 5.2 (Halo, Half-Life 2, Satisfactory).
- Anchors: room final 7.2, room edited 6.7, editor's loop 6.1, human hits 4.8, early November Pulse 3.2. The unchanged frontier set moved minus 0.37, so differences under about 0.4 are noise. Pulse's rise of 1.1 is larger than that. The likeliest cause: no Codex fallback script was published this week (2.2 last week), and only 3 GTA Shorts (2.4 last week).
- Pulse now matches the human breakouts on clarity, hook and payoff. It still trails on voice (1.5) and sounds human (2.2).

| Arm this week       | Shorts | Editor | Human | Finish |
| ------------------- | ------ | ------ | ----- | ------ |
| Claude writer       | 9      | 4.1    | 3.6   | 8      |
| No writer record    | 2      | 4.9    | 4.7   | 1      |
| Room wrote          | 1      | 3.7    | 5.2   | 1      |
| Room control        | 3      | 4.5    | 4.0   | 3      |
| Ending forms        | 4      | 4.4    | 3.8   | 4      |
| "My verdict" ending | 3      | 3.5    | 3.2   | 2      |
| GTA                 | 3      | 3.4    | 3.7   | 2      |
| Not GTA             | 9      | 4.5    | 4.0   | 8      |

The arms are too small to judge (the room wrote one Short). Judges' usual notes: the whole story is given in the first line, repeated words and lines, stock endings ("most influential", the price said again), and a hedged take that flips both ways.

## Do the marks still track real viewers

101 Shorts with 100 or more views, at least 4 days old (89 last week):

| Feature               | Average viewed | Last week | Stayed   |
| --------------------- | -------------- | --------- | -------- |
| One point all the way | 0.19           | 0.27      | 0.27     |
| Conflict              | 0.20           | 0.22      | 0.13     |
| Surprise              | 0.16           | 0.23      | 0.08     |
| Sounds human          | 0.06           | 0.13      | **0.31** |
| Specific              | 0.04           | 0.10      | 0.21     |
| Clarity               | 0.04           | 0.09      | 0.26     |
| Payoff                | 0.02           | 0.11      | 0.12     |
| Stated stance         | -0.17          | -0.14     | 0.09     |
| Editor's overall      | 0.09           | 0.16      | **0.27** |

The overall mark against stayed-versus-swiped is 0.27, the same as last week, so it is not under 0.2 and nothing is re-weighted. All links are weak. Length still has the strongest link to average viewed (minus 0.47). "Sounds human" now has the strongest link to staying. This is a rerun on a growing set, so the weeks overlap.

## Frames

Five Pulse renders from the Mac mini were sheeted on the PC: two published (Satisfactory, Blue Shift cutdown) and three rendered on 5 Dec and never published (RE5 split-screen, Village, GTA 6 music). No frontier downloads (429). A blind opus judge marked the sheets against the fixed list.

| Short | First frame readable in under a second | Picture matches the line | Repeats | Faults |
|---|---|---|---|---|
| RE5 split-screen (unpublished) | Yes | Partial: fire and explosions for 14 frames, no split-screen play | About 6 | Cropped, unreadable "16:9" graphic; two washed-out white frames |
| Village (unpublished) | Yes, the best of the five | Partial to mismatch: the lady never appears; "4 LORDS" over real-world men | About 5 | First 12 frames look frozen; a store card covers a face |
| Satisfactory (published) | Partly: frame 1 is a blur | Match | About 8 | Review ring 95% against 97% in the caption; price shown as $27.99 and $28; "30% off" against a "WAIT" verdict |
| GTA 6 music (unpublished) | Title yes, background blown out | Partial: generic night driving under 12 of 16 frames | About 3 | Five text layers at once; a subtitle cut off at the bottom |
| Blue Shift cutdown (published 8 Dec) | No: near-black fade-in | Mismatch: one 3D "9" shot for all 56 seconds, 0 cuts | One shot | Header template shown twice; large flat dark bands |

Sameness: every Short opens on a static three-line white title over one shot held 3 seconds or more; the same logo badge, centred caption with one orange word, orange bars and mock store card; the same dark grade. No ending card on four of five (they stop mid-sentence) and none loops back to the open. Cut rate by sheet: 1.9 to 6.6 cuts per 10 seconds, first cut at 2.7 to 9.8 seconds.

Biggest visual fix: rebuild the first 3 seconds with two or three quick cuts that show the subject and shrink the title after about 1.5 seconds. This feeds item 125 (REPEAT_GUARD) and is a candidate for next week's ranked gaps. Two faults go to the Pulse chat: the published Blue Shift cutdown is a single shot, and the Satisfactory Short contradicts its own numbers.

Seen in the QA records: one Short reuses one picture 5 times; footage share runs from 0 to 0.83.

## The three biggest gaps (queue items 123 to 125)

1. **Angle on the same story.** Pulse's best-marked Short this week (Kirby, 5.7) drew 128 views; Joeshi 2 drew 232,000 on the same story by naming who acted and posing the question. Conflict has the strongest link to average viewed. `RIVAL_ANGLE_CHECK`, off by default, 50/50 by news Short: the writer reads the top 3 rival titles first and picks an unused angle. Pass: median 7-day views 1.5 times, average viewed no lower, 20 a side.
2. **No strand on the hottest non-GTA release.** Ocarina remake question Shorts: median 442,000 on one channel, and Pulse made none. `HOT_GAME_STRAND`, off by default, alternate days: "can you", "did they change" or "is it actually" checks with the answer held late. Pass: median 7-day views 2 times the same day's other Shorts, 20 strand Shorts against 20.
3. **Repetition makes the scripts sound machine-made.** Sounds human 3.9 against 6.1, and it has the strongest link to staying (0.31). The notes are mostly countable repeats. `REPEAT_GUARD`, off by default, 50/50 by episode, extending the name check in desk.ts; a sentence said twice is fixed on both arms. Pass: blind human +1.0 and stayed rate no lower, 20 a side.

Last week's items 68 to 70 stand. Item 69 (writer floor) has fresh support: with no Codex scripts published, the mark rose by 1.1. Item 70: the long ranking moved to 3rd of 6.

## Faults for the Pulse chat (not ranked)

- **The Halo story went out twice**, an hour apart on 4 Dec (yi0zA_cojM0 at 07:00, KbnoTgQzPbs at 08:00), with titles that differ. Item 116 says SAME_STORY_GUARD stops this. Check whether the guard was live then or missed the pair.
- **The Blue Shift Short (M5nQkibsd_s) opens with the same line twice.** Its title is in item 122.
- The Half-Life and Portal long ranking (Ha5JqyG2S4o) has been private since 5 Dec with 1 view. It was left alone.

## What could not be measured

- Transcripts, watch analyses and downloads for new breakouts and small outliers (429 on the PC).
- The small-outlier finder (11:30 cut-off, second week).
- Frames and first 3 seconds: queued on the PC, to be added.
- Sound order. Only the QA cue count is available.

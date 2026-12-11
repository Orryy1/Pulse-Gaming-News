# YouTube download block, 13 to 14 Nov 2026

YouTube started answering yt-dlp with "Sign in to confirm you're not a bot". The PC and the Mac mini share one home IP, so the block hits both. Nothing was built to get around the check: no cookies, tokens, spoofed clients or proxies. The fix makes the factory a polite, low-volume client and lets it cope while a block lasts.

## Impact (Mac mini logs, 13 Nov 13:00 to 14 Nov 22:35 UTC)

- **When it started:** the first bot answer came on 13 Nov at 13:28 UTC. It came and went until about 03:30 on 14 Nov; cutscene downloads still worked in between. From 14 Nov 10:58 UTC every YouTube download failed.
- **How many failed:** 122 YouTube calls got the bot answer (12 on 13 Nov, 110 on 14 Nov):
  - 52 cutscene detail look-ups
  - 41 cutscene scene searches
  - 12 cutscene section downloads
  - 12 official trailer downloads
  - 2 caption fetches
  - 3 more Call of Duty trailer downloads failed at 18:16 to 18:22. The log cuts off their error text, so I can't say whether the bot check caused them.
- **What the factory used instead:** after 10:58 on 14 Nov, every news Short had 0% of its own game footage. The same GTA VI trailer (rz1B4B2yBZY) was asked for 8 times and refused every time. The Shorts were built from Steam and article stills, beat-matched clips already on disk, stock libraries and graphics. Media coverage fell to 42 to 81% against the 85% target. Rainbow Six Vegas went out at 54% after all 6 of its cutscene sections were refused. The owner's own footage and IGDB don't show up in these logs as fallbacks.
- **Were videos hurt?** 4 Shorts went live on 14 Nov:
  - GTA 6 $99.99 edition
  - Rainbow Six Vegas
  - GTA 6 Ultimate
  - the Civilization ranking

  7 Shorts with no trailer footage failed QA two or three times; at least 4 were dropped after the third failure. They failed mostly on stills: cropped logo lettering, wrong-game art (Doom and Halo pictures for Wolfenstein 3, remake art for RE3 Nemesis), suggestive crops, and the wordmark lost on white stills. With no trailer footage those stills filled more of each video, so the block very likely added to the failures. Similar QA failures also happened on 13 Nov, before the hard block, so the block is not the only cause. No slot is on record as missed because of YouTube. The 5-hour pause on the morning of 14 Nov came from a fact-check, not from the block.

## Volume (which jobs ask YouTube the most)

The factory logs only failures, so these numbers are estimates from the code paths and how often each job ran.

| Job                                                   | YouTube calls                                                                                                                                                                  | How often                                                                                |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------- |
| Cutscene gather per Short (`src/assets/cutscenes.ts`) | 4 searches, up to 6 detail look-ups, captions, up to 8 scene searches per target (each with details and captions), 12 to 18 section downloads with 403 retries: about 30 to 70 | every Short; QA retries ask again                                                        |
| Official trailer per video                            | 1 download plus 1 more call just to read its length                                                                                                                            | every attempt, retries included                                                          |
| Scene index (GAME_FETCH queue)                        | searches, details, proxy and section downloads                                                                                                                                 | a turn about every 10 minutes all day (Ocarina, San Andreas, GTA V, Warhammer Survivors) |
| Archive light index                                   | searches, details, captions (plus storyboard image fetches)                                                                                                                    | about 25 turns overnight, every 10 to 40 minutes                                         |
| Demand checks and channel listings                    | search-page listings                                                                                                                                                           | a few per slot                                                                           |

Rough totals: about 400 to 800 calls a day from Shorts, 10 to 20 an hour from the background index jobs, and peaks of roughly 80 to 150 an hour. Helper sandbox tests on the PC added more on top on 14 Nov from the same IP. The PC factory itself has not run since 5 Nov.

## What was built (branch `claude/ytblock`, not deployed)

**`src/lib/ytguard.ts`.** Every yt-dlp call to YouTube goes through it. It covers `runCapped` (so the trailer, cutscene, section, game audio, quote clip, gameplay and demand calls), the scene-index build and light index, and the channel listing in routines. Twitch calls, updates and version checks pass through unchanged.

- **One hourly budget** shared by the factory and its scene-index and archive children, through a state file in `DATA_DIR/ytguard`. `YT_HOURLY_BUDGET` defaults to 60. Background work (children started with `YT_CLASS=background`) gets at most a quarter of it.
- **Spacing with jitter between calls:**
  - a video's own fetches: 6 to 12 s apart, refused if they would wait more than 3 minutes
  - background work: 45 to 90 s apart
- **What happens on a "not a bot" answer (or a 429):**
  - Every YouTube call stops for `YT_BLOCK_COOLDOWN_HOURS` (default 6). The pause doubles for each new strike within a day, up to 48 hours.
  - Refused calls fail at once, so the next slot's video falls straight to Steam, IGDB, press kits, own footage and saved clips. Nothing waits.
  - After the pause, one call tries YouTube. If it works, the block lifts.
- **Cached first:**
  - search and detail answers are reused for 3 to 12 hours
  - downloaded trailers and sections go on a shelf (`YT_CACHE_MAX_GB`, default 5), so a retry or the next video about the same game asks YouTube nothing
  - a trailer's length is now read from the file instead of asking YouTube again
- **Discord:** one plain-English line when a block starts and one when it lifts, sent by the factory process, never repeated.
- **Switching it off:** `YT_GUARD=false` turns it off; 0 turns off the budget or the pause.

Tests: `tests/ytguard.test.ts` (20 tests), plus the existing tests for child processes, trailers, cutscenes, the scene index, the archive, routines and footage. Typecheck is clean.

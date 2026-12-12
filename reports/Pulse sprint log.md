# Pulse sprint log

Daily record of the 30-day growth sprint (21 Nov to 20 Dec 2026), written by the pulse-growth-sprint task. Plan: Pulse growth war plan.md.

## 20 Nov (set-up)

- Long-video fixes deployed (a041faa10): a documentary drops a refused chapter instead of dying, poll winner goes on the ranking shortlist, daily OUTPUT_AUDIT.
- FACT_REPAIR live on long rankings (328cfaaec).
- Five long videos a week: LONGFORM_DAYS=mon,thu,sat and DOC_DAYS=wed weekly; calendar topics to 27 Jan.
- Five LIVE stubs set private with the owner's yes.
- YouTube's new bar from 1 Feb 2027 (8,000 hours or 20M Shorts views) confirmed on the YouTube Blog post of 10 Aug 2026.

## 20 Nov 06:00 (owner: take everything into new long videos and documentaries)

- Live on the Mac for long videos and documentaries (.env.bak-20261120b): PARALLAX_DEEP, DEPTH_ORBIT, SUBJECT_POP, BOX_3D, CHAPTER_WALL, DEPTH_TYPE, COMPARE_WIPE, BLENDER_SCENES (share 1, cap 180 min, wait 150), MENTION_GAMES/LOGOS/CHARACTERS, GAME_SPEECH_DIALOGUE, TRAILER_QUOTES.
- Blender renders on the Mac itself via the new com.pulse.blender service (mac/blender.sh, port 8797); about 6-12 minutes a clip.
- Still off: ACE_BEDS (music not generated yet, queued on the PC), GAME_SFX_STEMS (Content ID risk until a private test upload passes), UPSCALE (no weights on the Mac), ILLUSTRATE (FLUX licence).
- First real ones: Sat 21 Nov 17:00 long ranking and the launch documentary.
- 07:50 Concept sketches: FLUX.2 klein 4B (Apache 2.0) on the Mac, com.pulse.sketch service (port 8798, about 87 s a sketch, about 10 GB peak); ILLUSTRATE_ENABLED=true (.env.bak-20261120c). Waits for one owner step: Full Disk Access for Homebrew Python on the Mac mini, because the weights are on /Volumes/Storage. Until then every video skips sketches safely.

## 20 Nov (pulse-growth-sprint scheduled run)

- Sprint starts Sat 21 Nov; the plan has no Part 3 section for 20 Nov and no earlier Me items exist, so nothing was built or deployed in this run. No new faults.

- 20 Nov ~10:30 Started three more helpers (owner: do all): claude/semantic (meaning-based picture matching MATCH_SEMANTIC plus VOD_TAGS on the owner's streams), claude/sources (press kits, achievement art incl. TrueAchievements/TrueTrophies terms check, wiki leads), claude/maplook (MAP_PINS and GAME_LOOK). Also running: claude/footage-fix, claude/wikiart, claude/gpu-visuals.
- 12:25 Deployed 65928a508: footage fix, semantic matching, press kits/achievement cards/wiki leads, 3D map pins and game look (new deps @remotion/three etc. installed on PC and Mac; bundle builds on both). 12:30 switched on MAP_PINS, GAME_LOOK, MATCH_SEMANTIC (.env.bak-20261120e). Found and stashed leftover staged changes in C:\PulseFactory that would have reverted 13 files (patch D:/pulse-data/scratch/pulsefactory-staged-20261120.patch, stash@{0}).
- 12:40 Owner: post ALL Shorts to TikTok via Buffer. TIKTOK_DAILY 4->0 (every Short), TIKTOK_GAP_MINUTES 180->45 (.env.bak-20261120f); TIKTOK_FROM_HOUR 16 unchanged; INSTAGRAM_DAILY=3 left as is. SHORT_PARALLAX_SHARE 0.5->1 (ends the 29 Nov 50/50 test by owner's wish). Helper claude/shorts-upgrades bringing map pins, game look, Blender, depth moves, sketches to Shorts; explainers helper told to cover Shorts.
- 12:50 Wiki art library merged (5ab68d5a6), PC game library server restarted with /wikiart routes (now started by hand from C:\PulseFactory\factory; no auto-restart task exists for it), Mac WIKIART_LOOKUP_URL=http://10.77.0.1:8793/wikiart/lookup (.env.bak-20261120g), crawl tasks 04:10/15:10 re-pointed to the main checkout. Fandom image host blocks automated clients with a Cloudflare challenge, so GTA Wiki brand art (Scooter Bros etc.) is unavailable within the rules.
- 13:10 Explainers merged (2bbdb51bb) and on: EXPLAINERS=all (.env.bak-20261120h). Steps board in Shorts a little small, note for tuning.
- 13:50 Shorts upgrades merged and live (5620a4c37): SHORT_MAP_PINS, SHORT_GAME_LOOK, SHORT_BOX_3D, SHORT_DEPTH_TYPE, SHORT_DEPTH_ORBIT, SHORT_COMPARE_WIPE on; SHORT_BLENDER=false until the vertical podium scene is fixed (.env.bak-20261120i); com.pulse.blender restarted on the new code. Vice City, Port Gellhorn, Little Cuba map spots checked by eye. Wiki art drop folder live (D:\pulse-data\wikiart-drop, task every 30 min); PC game library server restarted through its new logon task.
- 15:10 Polish merged and deployed (58f35ad7b): vertical podium fixed, bigger tall explainer boards; SHORT_BLENDER=true again (.env.bak-20261120j); relay leftover-broadcast fix deployed (relay service restart pending until the owner's stream ends).
- 23:56 Waiting to deploy (claude/stage, pushed, all 3121 tests green): narration check sound-alike fix, HDMI/LCD/LED as letters, GTA VI treated as released for documentary gameplay. Not deployed at midnight because the Mac was producing 2 videos (likely the rescued Friday explainer); the next routine deploy at a safe, idle moment carries them. Owner's 20 Nov stream downloaded to the PC: D:\pulse-data\vods\TinoTV VODs (15.7 GB, 6 h 28 min).

## Sat 21 Nov (day 1, run at 09:20 UK)

- Merge the minimum-length relay guard from claude/game-speech: DONE (already). Commit 1fe90adee ("no public broadcast until Twitch and streamlink are steady") is in claude/stage and the deployed branch; the guard code is on the Mac and com.pulse.streamrelay has run it since 20 Nov 22:08. Tuned today: STREAM_RELAY_MIN_LIVE_MINUTES 3 -> 5 so 1-4 minute dropouts never go public (.env.bak-20261121a). Relay restarted while idle; log "relay on ... public" at 09:23:39Z, setting reads 5; tests/streamrelay.test.ts 22/22 pass.
- Check the relay after Xbox's block lifts (~11:00 UK): PARTLY DONE. Relay is on, idle and healthy; Twitch detection works now (detect tinotv: live false, no 401). The owner was not live at 09:40, so the first post-block stream is not yet seen. Carried: the hourly watch checks the first stream goes public after the 5-minute warm-up.
- Make sure archives are public: DONE, with a problem found. 5BiBlfAsi7I (7 h 14 min, 20 Nov) is public but blocked worldwide by 16 blocking music claims (radio); the five 18-19 Nov stubs (5 s to 7 min) stay private with the owner's earlier yes. Erase song is available; not applied without the owner's yes because it edits a published video. Logged in the fault ledger.
- OWNER (Xbox): stream GTA VI 2 h+ today, radio volume at 0. Sent in the final reply.
- Not done by this run (not a sprint item): the waiting claude/stage deploy (narration sound-alike fix, GTA VI gameplay in docs) is left to the routine deploy.

## 22-25 Nov

- No sprint-log entries were written for these days (the pulse-growth-sprint task was replaced by this daily review on 25 Nov). Status of their "Me" items is not verified here; the weekly review on Fri 27 Nov should audit them against the plan.

## Thu 26 Nov (day 6, daily review, run at about 09:20-11:15 UK)

- Judge fact repair: DONE (by the improvement engine at 15:00 on 25 Nov, re-read here). Missed its pass mark: 22 attempts in 7 days, 2 repaired, none saved a video yet. Kept on (it cannot publish anything that failed its recheck); verdict extended to 28 Nov, with tonight's 17:00 Half-Life ranking (a repaired script) as the live test.
- Set Test and compare on the four old long videos: PARTLY DONE. Found why no tests had run since about 12 Nov: the PC's thumbnail copier task is missing. Ran it by hand; 3 old long videos (GTA ranking, GTA 13 years doc, Call of Duty ranking) are now marked ready for the pulse-studio-abtest run at 11:32 today. The other 4 have lost their spare thumbnails on the Mac. Carried: check the 11:32 run's report; title-only tests for the 4 once the route drops missing files.
- OWNER (Reporting API, PC Brave): not opened today; carried to the weekly review, since the plan says only if Google asks.
- OWNER inbox 36: double-click install-routine-files-pull.cmd on the PC (the session could not recreate the task).
- Also shipped (fault fix, not a sprint item): LONG_RESLOT 24748f3e5, so the late Cyberpunk documentary goes out at 19:00 tonight instead of in the night.

## Fri 27 Nov (day 7, daily review, run at about 09:35-11:30 UK)

- Weekly report with the GTA against non-GTA split and subscribers per 1,000 for the strand: DONE. reports\Pulse weekly report 27 Nov 2026.md. Shorts published 20-24 Nov: GTA 139 views a Short (58% viewed, 0 subscribers) against 333 for other games (50%, 0.43 per 1,000); the strand had one Short with data (23 views), too few to judge; the one long video earned as many subscribers as all the week's Shorts.
- Carried from 26 Nov, Test and compare on old long videos: NOT CHECKED this run (the 11:32 abtest report from 26 Nov was not re-read). Carried to 28 Nov.
- Carried, 22-25 Nov Me items unaudited: the weekly review is on Mondays, not Fridays, so this audit is carried to the Mon 30 Nov weekly review.
- Fault work this run: two broken live titles retitled (YouTube API confirms); opening-caption fragments on footage-opening Shorts fixed on claude/opencaption (see the fault ledger); long-video lane traced (deploy restarts and a 2 h 40 min preparation ate the render gap; no further change while the 00:15 and 07:00 fixes are judged).

## 28 Nov to 2 Dec

- No entries: Claude's week stood at 99% from 27 Nov 15:49 to 2 Dec 11:00, so the daily review did not run (1 Dec ended at once). Items of those days (CUTDOWNS_ENABLED, gap writer proof, social cut, trending sound, Trial Reels check) are not done by the sprint and not verified; carried to 4 Dec onwards in that order. The depth-layers verdict was overtaken: SHORT_PARALLAX_SHARE=1 is set by the owner's order.

## Thu 3 Dec (daily review, 09:44 UK)

- Judge friend voice and expressive narration: DONE, failed. 12 to 23 Nov 56.6% viewed (views-weighted) against 62.1% before; 24 Nov to 2 Dec 58.1%; other games only 53.8% and 58.3%. Subscribers per 1,000 about 0.29 against 0.37. As written beforehand, only FRIEND_PASS is ours to turn off: FRIEND_PASS=documentary in the Mac's .env (backup .env.bak-20261203-search), live at the next restart. The narrator and friend tone stay (owner's choice). Caution: Codex wrote most of those scripts, so this is not a verdict on Opus.
- Search-demand picking in the long slots: DONE earlier (DEMAND_GATE_LONG=true); checked live: 04:35 pick had 14 of 20 topics with a figure, 09:52 pick 17 of 20 and one topic dropped for no demand. Still open: old readings of 0 from failed page reads count as real (queue 83).
- GTA 6 search Shorts switched off (SEARCH_PER_DAY=0, SEARCH_PER_DAY_LAUNCH=0): since 24 Nov 11 GTA Shorts drew 510 views (median 38, 0 subscribers) against 10,242 for 13 others (median 650, 3 subscribers). Three of the last six search Shorts were thrown out as having no answer. Judge 17 Dec; bring back only with data.
- Fault work: see the fault ledger, 3 Dec.

## Fri 4 Dec (daily review, run at about 09:45-11:00 UK)

- Ocarina retrospective cleared: DONE as far as the plan allows. retros.json has Ocarina allowed from 4 Dec, but RETRO_ENABLED is off and every game is "on": false. Not switched on: long yield is 6 published of 92 begun in 30 days, and tomorrow's long-video verdict decides the long strands. Carried to 5 Dec.
- Check Studio for auto-dubbing in the PC's Brave: NOT DONE. Brave's Studio tab never finished loading (page stuck past 45 s, twice); the built-in browser is signed in to a different channel, not Pulse. Carried to 5 Dec.
- Carried items checked: Instagram Trial Reels are already on (IG_TRIAL_SHARE=0.5 on the Mac), so that item is closed. CUTDOWNS_ENABLED (still off, default false), gap writer proof, social cut and trending sound: not reached; carried in that order.
- Fault work (not a sprint item): duplicate Halo Short traced and the same-story guard built (see the fault ledger, 4 Dec).

## Sat 5 Dec (daily review, run at about 09:35-11:00 UK)

- Long-video verdict: DONE. Judged by strand on home-page reach and watch hours (pass mark a third of San Andreas, about 20 hours in 14 days). Documentaries on beloved older games: San Andreas 61 h and 1,517 home-page views (pass); the GTA 6 docs 7 h each. Older-series rankings: Metal Gear 12 h and 793 home-page views in 6 days (on course), Mass Effect 4 h, others 0-2 h. GTA 6 guide lists: "Before You Buy" 2 h, "10 GTA 5 Things" 0 h, the location quiz long videos 0 h (fail). Verdict: keep documentaries and rankings of beloved older series; stop the GTA 6 guide lists in the long slots: GTA_GUIDES=false on the Mac (backup .env.bak-20261205a), live at the next restart (the pending deploy restarts it). Re-judge rankings when Metal Gear and Monster Hunter reach 14 days (13 and 18 Dec).
- Ocarina retrospective (carried): NOT switched on. Documentaries passed, but the long lane published 1 video in the last 6 days and the release gate is rejecting rankings; a further long strand would compete for the same Mac render time. Carried until the long yield fix proves out.
- Studio auto-dubbing check (carried): not reached. Carried to Sun 6 Dec with the Facebook step.
- CUTDOWNS_ENABLED, gap writer proof, social cut, trending sound: not reached; carried in that order.
- Fault work: see the fault ledger, 5 Dec (QA misreading our own word stamps as trailer lettering, fixed on claude/qa-stamp-texts).

## Sun 6 Dec (daily review, about 09:45-10:15 UK)

- Claude's week at 100% (resets Wed 9 Dec 11:00 UTC): steps 1 and 2 done as reading only; no builds.
- Facebook step 1 (read the Page recommendation status in Brave): NOT DONE, held for the usage limit. Carried to Mon 7 Dec, so the owner step on 7 Dec moves to 8 Dec if still needed.
- Carried items (Studio auto-dubbing check, Ocarina retrospective, CUTDOWNS_ENABLED, gap writer proof, social cut, trending sound): not reached; carried in that order.
- Main finding: no Short can pass its picture check until Codex comes back Tue 8 Dec 13:00 UTC (see the fault ledger, 6 Dec). Owner told in inbox 47.

## Thu 10 Dec (daily review, about 09:40-11:00 UK)

- No entries for 7-9 Dec from the review (Claude's week was spent until 9 Dec 11:00). Facebook step 1, the 14-day Facebook test, LIVE_CLIPS stream-moment Shorts and the GTA history compilation plan: not done; carried in that order.
- Judge the fandom weighting: DONE, keep. Public Shorts (not LIVE), median views by week, GTA against the rest: w/c 16 Nov 111 v 285 (0/23 v 3/11 past 500 views); 23 Nov 33 v 631 (0/14 v 8/15); 30 Nov 125 v 229 (0/3 v 3/9); 7 Dec so far 1,006 v 885 (2/2 v 2/3). Non-GTA strong-fandom Shorts keep breaking out; weighting stays on (ANALYTICS_LOOP_SCORING=true).
- Re-measure GTA saturation: DONE, no change. With GTA Shorts down to 2-3 a week, the last two (Samsung TV streaming, PC fans) both passed 890 views; saturation came from volume (20+ a week in mid-November). Cap stays at 2 a day; it is not the limit now. The limit is overall output: 5 Shorts public this week. Re-judge 17 Dec with the search Shorts verdict.
- Fault work: watch fix sessions dead since 9 Dec (Claude signed out on the PC); guard built and live (see the fault ledger, 10 Dec). Owner step: inbox 45/45b.

## Fri 11 Dec (daily review, about 09:40-11:00 UK)

- vidIQ outlier pull for TikTok and Instagram: NOT DONE by the review. vidIQ calls belong to pulse-vidiq-weekly only (60-credit cap); its folder's newest file is 19 Nov, so the weekly task has not run since. Carried: the weekly task, then feed the outliers into the social cuts.
- OWNER: Amazon US Associates account written to the inbox (50).
- Carried from earlier days, not reached: Facebook step 1, the 14-day Facebook test, LIVE_CLIPS stream-moment Shorts, the GTA history compilation plan (due to publish Sat 12 Dec; not built).
- Fault work: watch sessions still dead (the 10 Dec guard missed the API-key form); real-call check built and live. Card source notes now go back to the writer. See the fault ledger, 11 Dec.

## Sat 12 Dec (daily review, about 09:40-11:00 UK)

- Factory: publish the GTA history compilation: NOT DONE. Its "Me: plan" step (9 Dec) was never done, and /admin/mega-compilations only lists candidates (GTA 6: 33 Shorts, 54 minutes); nothing builds or uploads a compilation, and a stack of re-posted Shorts risks a reused-content flag. Carried: plan it in tomorrow's mid-sprint review against the lever ranks, or drop it there.
- OWNER, Xbox stream: owner's own step, nothing to write.
- Carried, not reached: Facebook step 1, the 14-day Facebook test, LIVE_CLIPS stream-moment Shorts, the vidIQ weekly task (folder last written 19 Nov).
- Fault work: the watch fix sessions' API-key error traced to the factory .env leaking into Claude; fixed and live (see the fault ledger, 12 Dec). The PC sign-in itself has ended: owner step inbox 51/51b. Game Awards night lost the Hit & Run remake and GTA 6 GOTY Shorts at the final picture check; queued.

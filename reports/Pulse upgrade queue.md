# Pulse upgrade queue

Ranked list the weekly improvement task (Thursdays 11:00) works from. Top item first. Each entry says why, what to build and how we'll know it worked.

## Done 11 Dec 23:30 (engine): face-top crop (FACE_TOP_CROP), merged 76417a15d; judge 25 Dec. Left open: clips with an existing crop are not recomputed; letterboxed clips can pick up the bars.

## Was: next engine pick, 11 Dec 11:15: Short crops land on a chest, 6 picture-check fails in 24 h

From 10 Dec 09:30 to 11 Dec 09:30 the final picture check failed six Shorts on "the crop is dominated by the character's chest, face cut off" (GTA VI Lucia, Cyberpunk Johnny Silverhand and others), each a re-render and some a Short. The vertical crop of 16:9 footage centres on the body, not the face. Build: when the crop's subject box is a person, keep the head in the top third (face box first, then the subject's upper edge), and add a still-render test on one of the failing clips. Measure: chest-crop fails per week back to 0 or 1.

## Done 11 Dec 11:15 (engine): the Shorts graphics check waits for a card to finish (CARD_CHECK_SETTLE)

Merged bcb13462f, default on, deploy after the 12:00 slot. The date card and explainer boards were photographed before their second half landed (proved by Remotion stills, D:/pulse-data/scratch/engine-cardsettle/proof/sheet.jpg). Judge 25 Dec: "half drawn" graphics fails from 6 a week to 0-1. Left open: the Resident Evil 2 static comparison card's fail (ep_20261209_5c354d49) had another cause; a sample moved under the 3D podium can land after its card.

## Was: next engine pick, 10 Dec 23:00: the comparison card caught "half drawn" in Shorts

6 final-check fails in 7 days (3 Dec 19:32 to 10 Dec 19:50), each costing a re-render and some a Short: "the comparison card is half drawn: Switch 2 and VS visible, but the right-hand panel is missing", "Then and Now comparison is incomplete", "date comparison half drawn: crossed-out SEP 2003 and WAS, replacement date missing". InfoCards Versus brings its right side in 0.2 s after the left, inside the 1.2 s entrance guard, so it is probably not that card: find which graphic draws these (explainers/Versus.tsx, BoldIdeas, GtaKit, the date-change card), then check whether its second side waits for a spoken word beyond ENTRANCE_SECONDS (src/qa/graphicscheck.ts clearOfEntrances) or has an empty picture slot. Fix: the QA sampler waits for the whole reveal, or the card refuses to draw with one side empty. Judge by "half drawn" final-check fails (6 a week now). Data: D:/pulse-data/scratch/engine_qafail_20261210.txt.

## Done 10 Dec 23:00 (engine): the description's source line keeps only given sources (DESC_SOURCES_SCRUB)

Merged 66faa8cf1, default on, deploy after the 23:30 slot. Two Why Shorts were dropped (4 and 9 Dec) partly for crediting Take-Two or Rockstar Games in the description. Judge 24 Dec in the improvement log. Same evidence also showed, for later: price rounding fails ("three dollars" for $2.99, twice in 6 weeks; the fix the checker asks for is "about"), the serial comma in fact-check notes, and burned-in title lettering in stills that OCR misses (stylised logos; about 10 fails a week).

## Next engine pick, 5 Dec 22:35: single-game history longs starved of pictures

'The Fall and Return of Cyberpunk 2077' stopped before render: 17% empty slate (limit 8%), chapters short by about 127 to 149 s each, all Cyberpunk 2077. First read that episode's per-chapter media and why it ran out (one game shared across chapters, download blocks, or the picture checks rejecting). Check whether LONG_TOPUP_STEAM (built, off) would add anything: it only helps chapters holding no Steam picture. Not yet diagnosed. 10 Dec: two more stops with LONG_TOPUP_STEAM on: Final Fantasy mainline ranking ep_20261210_bdc08427 23% and documentary ep_20261208_d52b58d1 27% (older numbered games, few Steam trailers). Judge by: long videos stopped for empty slate. DIAGNOSED 10 Dec 11:00 (engine, no change): in Cyberpunk every chapter re-downloaded the same media (16-19 of 18-24 pictures and all clip files are copies of chapter 0's; 7 copies by checksum), and the sources are exhausted (25 of 26 Steam screenshots used, 14 Steam trailers, IGDB top-up returns only the cover). Clips carry no source span, so cross-chapter copies are invisible to the no-repeat logic and the harvest. Final Fantasy is a supply gap for old numbered games (footage for 4 of 14 entries). Build next: (a) a source span on every harvested clip and per-chapter dedupe at gather, (b) more supply for one-game films (DLC/edition apps only where the chapter is about them, the owner's and Spencey96's footage, the YouTube whole-video cache), (c) a footage source for pre-Steam games. LONG_TOPUP_STEAM cannot help these two. Data: D:/pulse-data/scratch/engine-copiesgate/.

## Built, not switched on, 4 Dec (engine): Steam art for thin long-video chapters (LONG_TOPUP_STEAM)

Merged 9fb17cfb1. Switch on only after a before and after render of a thin chapter has been read by frames (ep_20261203_617090fe, Half-Life 2 ranking, entries 2, 3 and 8). If its chapters already hold a Steam picture, or the video is campaign-scoped (hero art only), it adds little: check the plate seconds after.

## Done 4 Dec (engine): Steam refusals and the unlisted Half-Life 2 episodes (STEAM_LOOKUP_RETRY=20,60)

Judge 11 Dec (improvement log). Still open: games with no Steam trailers (Half-Life, Blue Shift) still get stills only; YouTube search 429s and paused signed-in fetching also starve long chapters. Mention insets, game library and web game data still use the lookup without retries.

## Weekly ranking, 10 Dec (weekly cycle)

Nothing started: the guardrail tripped again on output (see Pulse experiments.md). Scout: C:/Claude/analytics/pulse/frontier/weekly-scout-2026-12-10.md (public counts picked by views, so leads only). Ranked by expected effect on subscribers and watch hours, evidence and size:

1. **Output first.** 13 Shorts in 7 days against 22; every core drop this month traced to output. Keep Claude signed in on the PC (owner inbox 45b) and finish the long-video supply fix (top of this queue) so longs stop dying on empty slate. Biggest single lever for watch hours.
2. **Subscriber conversion at the end of the Short** (truthful next-part line, item 9 of the plan; follow-up to our own hit as the "next part"). e3 showed story picks alone do not move subscribers (0.25 per 1,000). Scout: a fast grower made follow-ups to its own hit (1.25M, 639k, 135k). First to start when the guardrail clears; split by episode, pass +0.2 subscribers per 1,000, 20 a side.
3. **Event-night speed for non-GTA reveals** (The Game Awards, 11 Dec 00:30 UK; Witcher 4, Resident Evil, Spyro teased). Not an experiment this week: the breaking lane covers it under current caps. Read the results on 17 Dec against the 28-day non-GTA news median.
4. **Verdict titles on company news** (scout: 320k to 360k on a big channel against 49k to 75k for opinion titles). Split by episode, 12 a side, 72-hour views +30%, hold no more than 3 points lower.
5. Carried from 3 Dec: single-fact long videos (watch hours), one-incident stories off GTA (item 68, after e6 on 24 Dec), the writer floor (item 69), buy/wait/skip on a live price.

## Weekly ranking, 3 Dec (weekly cycle)

Nothing started: the guardrail tripped (see Pulse experiments.md). Scout evidence is public counts picked by views, so treat it as leads.

1. **Fewer GTA 6 Shorts, more of the rest** (running: e5 to 17 Dec; GAME_DAY_CAP judged 4 Dec). Medians 39 against 392.5.
2. **Single-fact long videos, 5 to 11 minutes** ("The [year] game that [fact]"). ChipThoughts, 1,020 subscribers: 887,000, but its follow-up 8,600. Watch hours are the realistic Partner Programme route.
3. **Item 68, one-incident stories off GTA.** PatchedOut's three Gabe Newell Shorts 790,000 to 1.9M. Start after STORY_PREMISE_GATE is judged (10 Dec).
4. **Item 69, the writer floor**, and finishing the SCRIPT_ROOM test.
5. **Event-day search Shorts for non-GTA games** (our Silksong Short: 64% search, 2,700 views).
6. **Buy, wait or skip on a live price** (1,100 and 234 views; thin). Then Pip at 25%, then item 70.

Hold OPEN_MOTION: the retention findings conflict (still pictures -18, moving openings -16). Tools noted, untested: FFmpeg 9.1, Remotion 4.0.546.

Partner Programme: YouTube's blog of 10 Aug 2026 gives 8,000 qualified hours or 20M qualified Shorts views for new applicants from 1 Feb 2027; its text does not state the 1,000 subscribers.

Items 83 and 86: built and reviewed on claude/weekly-3dec (37882f188), merged e0be285aa 3 Dec (3,938 tests pass). 86 is live on the PC. 83 reaches the Mac with the next `--deploy-only` (waits for the 16:30 to 19:00 slots and the long build).

## Part done 2 Dec 22:50 (engine): a writer outage no longer spends a Short's tries (REVIEWER_WAIT_HOURS=3)

Writing steps only (merged 9c2118201). STILL OPEN from the item below: the render step (dropped picture checks, unscored shots). Waiting there re-renders every try and can loop on a fault in the video itself, so it first needs the shot review to say "reviewer unreachable" distinctly from a partial answer, and a check that the reviewer is back before rendering. Also open: the merge gate's default stage folder is gone; set MERGE_GATE_STAGE or move the default off the temp folder.

## Urgent (2 Dec, watch fix session): a reviewer outage must not spend a Short's tries

**Engine check 2026-12-02 15:52 UTC (codex-pulse-engine-20261202-1529):** selected as the next single reliability fix; not built or reserved. Canonical source and claude/stage are d91efb710. The incomplete shot review still throws, and advanceStep unconditionally records a failed attempt. The fresh branch could not be created because .git branch-lock access was denied; Mac SSH failed host-key verification and the pending-deploy check was denied. Proposed SHOT_REVIEW_WAIT remains unbuilt and off. Keep review mandatory: test outage waiting, circuit recovery, genuine low scores, setting-off behaviour and slot expiry before a real reviewer and merge gate. No claim that production has changed. Check current ownership before starting. Evidence: C:/Claude/analytics/pulse/engine_20261202_1529/report.md.

**Why:** ep_20261201_7eb5246c burned all 3 tries in 40 minutes overnight (00:24-01:03) because Codex was over its limit and the PC relay refuses Mac vision during Orryy/p90 GPU jobs (by design). The step failed with transport errors (EPIPE, ECONNRESET, Incomplete ChatGPT shot review) that look like content faults to the retry counter, so a breaking-news Short was given up and sat 10 h.

**Build:** in the Short's QA step (src/pipeline.ts, the unattended shot review near "Incomplete ChatGPT shot review"), when the Codex circuit is open and the local vision call is refused or reset, set next_attempt_at to the earlier of the circuit's end and 30 min and return without recordFailure (no attempt counted), with one log line "shot review waiting for a reviewer". Cap the wait at the Short's slot. Test with a fake reviewer that throws ECONNRESET under an open breaker.

**Done when:** a night with Codex limited shows the Short waiting, not failed, and it passes once Codex or vision returns.

## Done 27 Nov 11:00 (engine): one GTA VI Short a day, enforced in code (GAME_DAY_CAP)

GTA VI Shorts drew a median of 99 views against 315 for other games since launch (19-26 Nov); the old limit was only a prompt line. GAME_DAY_CAP holds news stories, big stories in a news slot, Why picks and search picks naming a game whose day is used up; breaking news and the GTA File part are never held. Judge 4 Dec (see the improvement log). If GTA VI Shorts start beating the channel median, raise the cap to 2.

## Done 27 Nov (engine): titles keep part numbers and last words (TITLE_KEEP_WHOLE)

Shipped 8186cf0d7. Left over: the live GTA File #3 Short (zsMUOYm9d2A) still reads "GTA VI File : GTA 6 Radio Now Keeps Playing When You're on"; a session allowed to edit published titles should set it to "GTA VI File #3: GTA 6 Radio Now Keeps Playing When You're on Foot". Also check older live titles for the same cut (a sweep over the channel's titles ending on a small word).

Public recheck 2026-11-28 10:40 UK: GTA File #3 now reads "GTA VI File #3: GTA 6 Radio Now Keeps Playing on Foot" in the channel RSS (zsMUOYm9d2A). The specific title correction above is complete; no public edit was made in this run. The wider title sweep and 4 Dec pass mark remain open.

## Weekly ranking, 26 Nov (weekly cycle)

Ranked by expected effect on subscribers and watch hours, evidence and size. Nothing started this week (drop guardrail; see Pulse experiments.md).

1. **Opening over moving footage and captions at phrase breaks** (OPEN_MOTION, CAPTION_PHRASES; item 48). Evidence: still pictures cost 18 to 24 points of a Short's audience (retention curves, 142 Shorts); 4 of 6 sheets hold one shot 5 to 8 s. Medium build. Next in line once a slot frees.
2. **Writers' room as a scaled split** (item from the 19 Nov test). Blind marks 4.65 against 2.87, sounds human 4.2 against 2.5, 7 Shorts a side; needs 20 a side.
3. **Pip the mascot, 25% split** (was e4). Built and proven on frames; needs MASCOT_SHARE=0.25. Starts when Instagram's test ends on 2 Dec.
4. **Output reliability before any new format.** Lost slots cost more views this week than any test could add (28 Shorts against 37). Owned by the improvement engine (WHY_SLOT_SEAT, LONG_WEEKLY_AFTER_TARGET).
5. **Truthful next-part line for series** (alternating days). The analytics loop reads 0 and 82 views for its arms: not running yet.
6. **Channel page shows the three series**, then the Mac scouting items (sentence-to-shot search, wrong-game guard, motion score).

## Urgent (15 Nov 14:50, hourly watch): a retry button for failed Shorts

**Why:** four Shorts failed on 15 Nov (ep_20261115_a11bf864, 80f93adf, 75345555, 000b0a99) because a half-swept render bundle lost music beds. The fix (345062b1e) went live at 14:18, but there is no way to re-run a failed Short: `/admin/retry` does not exist in any branch (returns Not found), and `/admin/remake` only takes long videos. The hourly watch task assumes the route is live.

**Build:** `POST /admin/retry?id=` (admin key) that puts a failed Short back to its last good status (e.g. `voiced`), resets attempts and keeps its script, voice and plan, refusing content failures (fact check, QA, clarity, spoiler). Then retry the four above if their stories are still current.

**Done when:** the hourly watch can retry a technical failure with one call and the Short renders.

## 1. "Every [series] game EVER" format (long form plus a 60-second Short)

**Why:** the owner rates @zenkaigoose's editing highly, and his numbers back it up. His biggest videos are all franchise marathons in release order: Every Rockstar Game 8.2M views, Every Spider-Man Game 3M, Every Need for Speed Game 1.7M, Every Game of the Year 1.6M. The 60-second companions also land: Every GTA Game 1.5M, Every Doom Game 1.7M, Every Abandoned Rockstar Game 1.7M. The format works without his face; the face is his garnish, not the engine.

**What we saw (studied 7 Nov, Every GTA Game EVER Short):**

- One game per beat in strict release order, a year stamp at each era change ("1997", "2004", "2008", "2025").
- Every beat shows that game's own era-true footage (top-down GTA 1, PS2-era San Andreas), never modern store art.
- Handheld games are shown on the real handheld (PSP, DS), so the hardware itself tells the era.
- About 33 cuts in 60 seconds, a cut every 1.8 s; one or two words of caption at a time, centre screen.
- Ends on the newest game (GTA VI) as the payoff, so the chronology doubles as a countdown.
- Long version: about 50 minutes, one chapter per game, named chapters that are each searchable ("The controversial Manhunt", "Table Tennis and Rage").

**Build:**

- A new evergreen format in the rankings/docs lane: input a series, list every entry from IGDB with year and platform, one chapter per game for the long version and one beat per game for the Short.
- Era-true footage per entry: IGDB screenshots and videos, Steam where the game is on Steam, archive.org trailers for old titles, the owner's own captures where he has them. Gate: an entry with no era-true picture is shown as its box art on its console from the Pulse universe kit, never a later game's footage.
- Platform hardware frames from the Pulse universe kit (era-true consoles and handhelds) for each entry's platform.
- First run: "Every GTA Game EVER" Short during the GTA VI launch run, then the long version as a GTA documentary follow-up. Then Need for Speed, Mario Kart, Call of Duty, Resident Evil.
- Honest framing: Pulse does not claim to have played them all; titles like "Every GTA Game, Explained" or "The Story of Every GTA Game".

**Measure:** views and subs per video against our rankings and docs average; Short retention against the 83% the "why" stories get.

## 2. True curiosity gaps on giant-franchise small news

**Why:** the Elden Ring Short reached 18,000 TikTok viewers because people hoped it meant Elden Ring 2. The pull was a giant name plus an open question; the framing was wrong. Keep the pull, never the false claim.

**Build:** when a top-tier franchise has small news (an event, a patch, a quest), the writer leads with the real open question the news raises ("Here's what the community quest unlocks", "Is FromSoftware teasing something? Here's what we actually know") and the fact check confirms the question is genuine.

**Measure:** views on small-news Shorts from top franchises against other news Shorts; no "misinformation" comments.

## 3. The channel's first comments are hidden from viewers

**Why:** the factory's first comment under each Short is posted fine, but a signed-out visitor sees it on 0 of 33 videos (alert, 7 Nov). Pinned comments did show on 4 Nov. Links are not the cause: first comments carry none. The token in the Mac .env only has the youtube and youtube.upload scopes, so moderation status can't be read with it; the factory's own stored login has to be used for that.

**Build:** read moderationStatus for a sample through the factory's stored login; if YouTube is holding them as likely spam, stop posting identical-shaped comments (vary the wording, post later after the first viewer comments) or pin through Studio once the Brave cookie fault is fixed.

**Measure:** visible share in the weekly first-comment check.

## 4. Cutscenes from clean YouTube uploads, so the owner only captures gameplay

**Why:** owner, 8 Nov: cutscenes are identical for every player, so hand-capturing them on the Switch 2 is wasted effort. He keeps capturing gameplay moments (30-second clips, Xbox streams to Twitch).

**Build:** for a named game, search YouTube for "no commentary" cutscene or "full movie" uploads, download with yt-dlp, and accept only clean frames: no face cam, no channel logo or watermark, no subtitles burned in by the uploader, no commentary audio (game audio is muted under narration anyway). Short excerpts only, matched to the line like any footage, credited as the game's footage. Keep BROLL_YOUTUBE_FALLBACK's spirit: Content ID claims from the publisher land the same whether the footage was captured or downloaded, so a claim is a signal to cut that clip, not a reason to stop.

**Measure:** share of Ocarina (and later GTA VI) Shorts and docs with real cutscene footage instead of trailers; claims per 100 videos.

## 5. Scene-precise cutscenes and character quotes (built 8 Nov, held for review)

**Status:** Codex built it on branch codex/scenes (pushed, not merged into claude/stage, not deployed). All 1,414 tests pass. It finds a line's moment through the movie's chapters and captions, then scene uploads ("All Ganondorf Scenes"), and a vision check must confirm the moment before it's used; otherwise the spread pick stays. Character quotes: lines are extracted from captions and the writers can use them, but playback with game audio is not built (plan in factory/docs/cutscene-quotes-plan.md). Note: Zelda's characters mostly don't speak, so quotes suit voiced games (GTA, God of War, Final Fantasy).

**Before merging:** the 8 Nov Ocarina trial found the right scene upload, but the vision check accepted no frames, so it fell back. Check why (the check's frames, or the PC run's model access), then do a full Short render with it on and look at the frames on the word. Codex also changed src/render/plan.ts and longplan.ts: render-check a Short and a long video.

**Measure:** share of named-moment lines whose clip shows that moment, from a contact sheet per video.

## 6. A scene index for every game: every shot and every line, searchable (owner, 11 Nov)

**Why:** owner, 11 Nov: investigate every scene of a downloaded playthrough so the factory knows exactly what each moment is and what every line of dialogue says, and can match moments to exact scenes in every Short, long video and documentary. This replaces searching per line with looking up a ready index.

**Build:**

- Per game, once: download the best clean cutscene movie or no-commentary playthrough (the cutscene source's picker), split it into shots by scene cuts, and keep a low-resolution proxy plus the index (full-resolution sections are fetched on demand, so disk stays small).
- Every shot: keyframes described by the free local vision model on the PC (who is on screen, where, what happens, mood), characters and places named against the game's wiki cast list.
- Every line: spoken dialogue transcribed with timestamps (Whisper on the Mac); text-box dialogue (Zelda and other unvoiced games) read with Apple's free on-device text recognition on the Mac; the speaker named where the box or the scene shows it.
- Search: each script line is matched against the index (names, places, actions, quoted words) and gets the exact shot, and a quote gets its exact start and end. Feeds the existing footage matcher and the character-quote feature.
- Index stored per game and reused by every video about it; refreshed when a new upload is better.

**Order:** Fable designs it once the current helpers finish (no more than 3 workers at once), then Opus builds. First game: Ocarina of Time 2026, then GTA VI from launch.

**Measure:** share of named-moment lines whose clip shows that moment (contact sheet per video), quote accuracy against the index text.

## 7. Translated titles and the Spanish channel: switched off (owner, 11 Nov)

The owner switched off the translated titles (LOCALIZE_LANGUAGES=, on the Mac) and keeps the Spanish twin channel off. Nothing to build. Earlier videos keep the translations they already have.

## 8. One named GTA VI Shorts strand, daily at a fixed hour, on the owner's own footage

From "Niche deep research November 2026", changes 1 and 5. Needs the owner: his captures (already in the launch plan). Any build work after 22 Nov.

**Why:** Pulse earns 0.39 subscribers per 1,000 Shorts views (16 from 41,042 in 28 days), which is the going rate for a faceless multi-game channel: seven such channels measured on 11 Nov sit at 0.22 to 0.33. Single-franchise channels that fill the frame with their own gameplay sit at 1.24 (L-LAB) and 1.60 (lukogta, 4,350 subscribers in 34 days from 16 Shorts). On lukogta the top four Shorts are how-tos, a verdict and a list (68K to 2.15M) and the five weakest are plain news recaps (2,705 to 10,348). At 0.3 per 1,000, 1,000 subscribers needs about 3.3 million Shorts views, so more of the same will not reach the Partner Programme.

**Build:** a strand setting (name, daily hour, franchise) inside the plan's verdict slot, so no slots are added. Every strand Short is one test, how-to or "is it true" check in GTA VI, opens on the owner's footage, and is framed as what the player can do or why Rockstar did it, never as an announcement. Sales, forecast and revenue stories rank below player-facing ones. Behind a setting, off by default.

**Measure:** subscribers per 1,000 views for the strand against all other Shorts, judged at 20 Shorts; target 1.0 or more.

## 9. A weekly long video in a fixed frame, 25 to 60 minutes, starting with practical guides from real play

From the report, changes 2, 4 and 14. After 22 Nov.

**Why:** across 43 long-form channels, 25 to 60 minute videos beat 8 to 25 minute ones inside 31 of 36 channels (median ratio 1.77); reach is best at 30 to 60 minutes (1.40 times) and collapses past 2 hours (0.25 times, OverseerOS). Weekly is the usual cadence of steady small channels. Preparation videos ("what to do, buy or know first") hit on 36% of 47 small-channel GTA videos against 12% for trailer breakdowns; one 36-minute guide reached 3.1M views in 11 days on a 12,200-subscriber channel. A buyer question did 306K as an 8-minute video on a 712-subscriber channel whose Shorts on similar questions had a 1.8K median. Pulse's seven long videos drew 1,770 views in 28 days, and the bar becomes 8,000 watch hours on 1 Feb 2027.

**Build:** move the long slot from fortnightly to weekly after Part 2: alternate one 40 to 60 minute film with one 20 to 30 minute piece (or an 8 to 10 minute buyer-question video in the plan's week 2). First films after launch are guides from the owner's play, with the game named and a title that stays true for weeks. Nothing over 2 hours. Lengthen a frame only after it has proved itself.

**Measure:** long-video watch hours a week; views per long video against the 1,770 in 28 days baseline; share of views from YouTube search on guide videos.

## 10. Break the fixed Short skeleton, and add an "argues, does not describe" check

From the report, changes 3 and 6. After 22 Nov.

**Why:** YouTube's stated test for earning is whether content "looks like it's made with a template", and reviewers sample the newest and most-viewed uploads; at four Shorts a day that sample is almost all Shorts, which the World class audit described as one skeleton (hook, three facts, card, question). In January 2026, 16 channels with 35 million subscribers were removed for mass-produced content. Since 1 Oct 2026, a voice-over that only describes what is on screen, and template-based changes, do not count as original and the channel gets less Shorts reach. A rejection could push Pulse past 1 Feb 2027, when the bar doubles.

**Build:** several distinct Short structures the writer rotates between (different openings, order, length and endings), with a rule that no two of the newest 30 uploads share one. A pre-publish check that each Short carries a point not in the picture (a reason, a verdict, a comparison) and some of Pulse's own material (owner capture, graphic, chart, on-screen source). A counter for how often the same trailer shot is reused across Shorts in a week. Behind settings.

**Measure:** monthly "swap test" on the newest 30 uploads (pairs whose scripts could be exchanged, target zero); share of Shorts passing the check; the most-reused trailer shot's weekly count.

## 11. Shorts length lanes: about 35 seconds for news and "why", no 45 to 59 second Shorts, a shorter Instagram cut

From the report, changes 7 and 19. After 22 Nov.

**Why:** of 100 top-five Shorts on 20 channels, 60 are under 30 seconds, 24 are 30 to 45 and none is 52 to 60. In a 16,537-Short study, 46 to 60 seconds was second lowest once balanced by channel. Pulse's own data: 45 to 59 second Shorts broke out 3 of 24 times on YouTube against 15 of 71 for the rest, and 0 of 22 on Instagram, where average watch time correlates with views at 0.62. The 13 top Shorts over a minute come from voiced single-franchise channels (61 to 85 seconds), which is a different form.

**Build:** a target-length setting per format: 22 to 35 seconds for news and "why" Shorts; a separate, small test lane of 60 to 75 seconds for strand pieces on own footage. Where a Short runs over 35 seconds, Instagram gets a 20 to 35 second cut or is skipped.

**Measure:** breakout rate by length band on each platform with 20 or more Shorts per band; the "fit Shorts" test already running, judged 25 Nov.

## 12. Enforce the daily caps and pick per platform; Facebook to one a day until its status is read

From the report, changes 8, 18 and 21. Needs the owner: one step each for Facebook (Page status, PC browser) and TikTok (Account Check, phone). Lowering volume can ship before 17 Nov; anything else after 22 Nov.

**Why:** in the last week TikTok, Instagram and Facebook all ran at up to 7 posts a day against caps of 4, 6 and 1. The same Shorts rank almost independently across platforms (rank correlation with YouTube 0.25 on Instagram, 0.13 on TikTok), so posting everything everywhere spends each small test audience on videos its viewers skip. TikTok had two dead runs (3 and 6 posts at 1 to 44 views against a usual 725), the first after 3 posts in 101 minutes; Buffer's 11.4 million-post study shows the typical post does not gain from higher cadence (median 506 falling to 459). Facebook drew 12 views from 112 Reels, which looks like a Page-level state; Meta cuts distribution on everything an account shares once it is classed as unoriginal and shows the reason in "Support home".

**Build:** make the caps hard limits. A per-platform pick: TikTok at most 4 a day, 3 to 4 hours apart; Instagram the best 2 or 3 a day, favouring strong-fandom and "why" stories; Facebook one a day (the day's best) or paused. A clean master with no other platform's mark. Record the owner's Facebook status and TikTok Account Check results in the weekly report.

**Measure:** middle-post views per platform over 4 weeks; TikTok dead runs per fortnight; days over cap (target zero); Facebook Page media views in 28 days.

## 13. A "why it died" documentary strand on recent failures

From the report, change 9. After 22 Nov, from week 3 of the GTA plan. Check against the film slate first.

**Why:** nelvox has made 57 films in one "how or why it died" frame for a 174K median on 55K subscribers; Selwen's studio-downfall films have a 370K median on 64.4K; a search limited to this year shows fresh failures (1.33M and 486K) above older histories. Games that failed in the last 18 months lead these channels' top lists, and Pulse's news desk already knows which launches are failing. Caution: nelvox's newest films sit at 39K to 217K, so the frame may be tiring.

**Build:** a documentary format with one subject, a fall and a concrete loss in the title (a share of players, a number of days, a sum of money), topics proposed by the news desk from recent failed launches, starting at 25 to 35 minutes.

**Measure:** views and watch hours per film against Pulse's long-video average, judged over 3 films.

## 14. One title frame and one thumbnail layout per long strand, plus title rules for Shorts

From the report, changes 10, 15 and 28. Needs the owner: one step, approve the layouts on before-and-after frames. After 22 Nov.

**Why:** the small channels with the highest views per subscriber each use one sentence shape and one thumbnail layout (Game Gauntlet 17.5 times subscribers, JarGames 6.0, Selwen 5.8, nelvox 3.2) while anonymous list brands sit at 0.03 to 0.04. On 277 small-channel GTA videos, outliers start with a number more often (21% against 12%), rarely use a question mark (5%), and every video over 200K names the game (median 43.5 characters). On Shorts, "why/how plus a named subject" lifted medians from 5,850 to 26,500 and from 2,200 to 14,500 on two channels. A third of Pulse's views come from search by game name. Pulse's own data: Shorts with a number in the title broke out 15% of the time against 30% without.

**Build:** per long strand (documentary, "every game", guide), one fixed title shape and one layout rule with the game's art changing inside it, 0 to 4 words on the thumbnail. Shorts titles: game name first, then the why or how; numbers only where the number is the point. Long titles: short statements that name the game. Chapters every one to two minutes with plain story labels.

**Measure:** click-through on long videos by strand; YouTube A/B tests one at a time; search click-through by title form.

## 15. Open Shorts on the game's own moving footage, with an ad-safe first seven seconds

From the report, change 11. Needs the owner: one step, approve the changed opening on before-and-after frames. After 22 Nov.

**Why:** in 48 first frames on 12 channels, those opening on their own gameplay (subject centred and moving, one or two caption words) convert at 0.72 to 1.60 subscribers per 1,000 views; those opening on a generic background with an inset or on a headline card convert at 0.22 to 0.33. The link is a judgement on few frames. Separately, YouTube gives limited or no ads to graphic game violence in the first seven seconds or the cover, a rule it restated ahead of GTA VI.

**Build:** an opening rule: frame one is the named game's footage, no title card or headline box, captions of one or two words. A gate that rejects a graphic kill in the first seven seconds or as the cover frame.

**Measure:** viewed-against-swiped share and 3-hour views for game-footage openers against card openers, 20 Shorts each.

## 16. Same-day angle rule for official drops; no trailer or screenshot breakdowns as long videos

From the report, change 12. An editorial rule; no build needed for launch week.

**Why:** on the 10 Nov trailer a 765-subscriber channel that published inside 3 hours got 290 views (0.1 times its median) and a 3,800-subscriber channel that published 12 hours later with a reframing idea got 28K (5.6 times); a large channel that kept its normal slot six hours late did 2.8 times its median. One event, early read. Trailer and screenshot breakdowns flop on 54% of 41 small-channel videos, and pre-launch story or character videos on 60% of 20.

**Build:** when an official drop lands, the factory keeps its usual slot and produces one reframing idea within about 12 hours instead of a detail list. Long-form breakdowns of trailers and screenshots are switched off as a story type.

**Measure:** views against Pulse's median for drop-day videos with and without a stated angle.

## 17. Amendment to item 1: change the follow-up franchises for "every game" videos

From the report, change 13. Planning only. Item 1 above is left as written; this entry changes its follow-up list.

**Why:** the "every game" format paid for small channels on nostalgic mid-size series nobody else had surveyed: 333K to 541K on toy and anime tie-in series against 15K for a PlayStation superhero series (Game Gauntlet, 6.5K subscribers); 366K for a cartoon-licence series against 55K for GTA made in launch month and 10K for Spyro (whyat); 857K to 1.5M for flight series and an awards-winners set (SpongeDidTheMath). Zenkai Goose's every-Fallout video got about 4% of his every-Rockstar video. Plot-recap frames did well (JarGames' GTA story recap 649K) while release-by-release rankings from small channels got 13K to 15K.

**Build:** after the GTA run, pick licensed and toy-era series, racing and flight series, and awards-style cross-franchise sets ahead of Need for Speed, Mario Kart, Call of Duty and Resident Evil. Use the "story of every game" framing. Expect a modest long version for GTA itself, since the angle is crowded this month.

**Measure:** views per "every game" video against Pulse's rankings and documentary average, by franchise type.

## 18. Shorts-to-long funnel as a narrow test; stop linking unrelated Shorts

From the report, change 17. After 22 Nov. This replaces the GTA plan's line that every Short should point to a long video.

**Why:** 26 Pulse Shorts carry a related-video link and YouTube credits the Shorts feed with no long-video views in 30 days. That is expected: one vendor puts the usual rate at about 0.04% (about 16 viewers on 41,042 views); across 5,000 channels only 2% got a noticeable share of long traffic from the link, with about 10% more first-month views where it worked, and best where the Short was cut from the long video and posted within three days (Spotter). YouTube's own guide says to say and show the link in the last 5 seconds and to open the long video on the Short's subject within 5 to 10 seconds.

**Build:** for each long video, two or three Shorts cut from it, published within three days, the only Shorts that link to it, with the link said and shown in the final 5 seconds. Long videos open on the subject with no logo sting. Remove the link from unrelated news Shorts.

**Measure:** long-video views credited to the Shorts feed in YouTube Analytics, per linked Short.

## 19. First comments: unique and fewer; hearts, replies and a pinned viewer comment instead

From the report, change 20. Builds on item 3 and does not replace it. After 22 Nov for any change to the comment job. Possibly needs the owner: one step, approving held comments in Studio's "Held for review" tab.

**Why:** YouTube's help page says "repeatedly posting comments can be detected as spam" and holds such comments for up to 60 days; Pulse logged 64 automated first comments in 14 days, most with the same wording. None of 12 small and mid gaming channels sampled pins its own first comment; one pins a viewer's comment and hearts 17 of the top 40. Pulse left 16 of 25 YouTube comments and 11 of 11 Instagram comments unanswered. Replies are associated with 21% more engagement on Instagram (Buffer; not measured for YouTube).

**Build:** after item 3's status check, post a first comment only where the video has a real closing question, worded for that video, with no link or hashtag. Heart every real viewer comment, answer each once in plain words, and pin the best viewer comment. Vary reply openings.

**Measure:** visible share in the weekly first-comment check; share of viewer comments answered within a day (target all).

## 20. Reviewer-readiness pack: About page, disclosure line, sources page, records and the Rockstar decision

From the report, changes 23, 24 and 25. Needs the owner: one step to approve the About text, and one decision on Rockstar's wording before any application. Description changes after 22 Nov.

**Why:** Partner Programme reviewers read the About section, titles, thumbnails and descriptions as well as the newest and most-viewed videos. YouTube says a disclosure label "alone won't limit a video's audience or impact its eligibility to earn money", while repeated failure to label realistic synthetic content can bring suspension. The fake-trailer channels were terminated for "spam and misleading metadata". Rockstar's policy is described as for non-commercial fan use (second-hand; its page would not open). A rejection costs a 21-day appeal window and a wait of 30 or 90 days (blogs disagree), which could land Pulse past 1 Feb 2027.

**Build:** an About text saying what Pulse is, that a person reviews every video and that narration is AI-voiced. The standard AI line on every description and one sources link per video on the Pulse website. The altered-content label ticked whenever a realistic synthetic picture or sound appears, and a gate against any AI image that could pass as official game material. Three private records: a per-video production log, a footage ledger and a claims log. The owner reads Rockstar's policy and records his decision.

**Measure:** share of uploads with the line, a sources link and a complete log (target all); the decision recorded with its date.

## 22. Try ElevenLabs v4 for the Pulse voice (found 11 Nov)

From the weekly scout. After 22 Nov; nothing that changes the voice ships during the launch.

**Why:** ElevenLabs released Eleven v4 on 28 Sept 2026, described as its most expressive model and ranked first on the Artificial Analysis voice leaderboard. Pulse still uses eleven_v3 with stability 1.0 and style 0, chosen on 29 Oct because v3's breaths were too audible. A newer model may give the friend voice more life without the breaths. Size: small (one setting, ELEVENLABS_MODEL), but the voice is channel-wide and the owner has strong views on it.

**Build:** voice 5 real Shorts' scripts on v4 with the same voice id and on v3, then measure breaths (the breath detector), pace in words a minute and loudness, and check delivery tags still work. Only if v4 is clearly better on the numbers, send the owner one before-and-after pair to hear (one tap). Behind ELEVENLABS_MODEL, so rollback is one line.

**Measure:** audible breaths per minute, words a minute, the owner's pick, then 3-second hold on the next 20 Shorts.

## Done: writer model trial (11 Nov)

The standing item "test Claude Fable against the current writer and final checks on 5 real Shorts" is done. Opus 5.5 stays: blind judges preferred it on 4 of 5 stories (7.1 against 6.5 for Fable 5.1 and 6.1 for Fable 5.2); every model's fact check stopped every planted wrong figure; Fable was 1.3 to 1.7 times slower. Full results are in `reports/Writer model trial November 2026.md`.

## Done: voice test verdict

VOICE_TEST_SHARE is 1 on the Mac (every news and Why Short uses the personal voice), set with the 11 Nov voice study and friend pass. Nothing left to apply.

## 21. Post-launch GTA VI rankings with a stance, and one "complete" GTA compilation

From the report, changes 16, 22 and 26. Rankings from week 2 or 3 of the plan; the compilation after 22 Nov, for late December or January.

**Why:** three launch-window "every [thing] ranked" videos did 274K to 611K on a channel with an 18K median, while anonymous top-10 brands draw 3% to 4% of their subscribers per video. Numbered parts shed about half (sequels at 51% and 54% of the first part; a "Part 1" follow-up at 109K against 3.1M), while one channel's "complete" compilations did 228K to 4.0M against 3K to 15K for its separate episodes (5 to 7 years old, so a test).

**Build:** ranking pieces made from the owner's play once players have finished the game, each with an argument in the title and no "top N" or year wording. No long video numbered as a part after Part 2; multi-part ideas ship as complete films. Once four to six GTA films exist, one 60 to 100 minute "complete" cut.

**Measure:** views and subscribers per ranking against the rankings average; the compilation's watch hours in its first 30 days against the sum of its parts in the same period.

## Pre-built 11 Nov, ready to merge after 22 Nov

- **Items 8 and 11 (GTA strand, Shorts length lanes):** branch claude/strand-lengths, commit ed1e21d07, 1,481 tests pass, all off by default. To switch on after merging into claude/stage: STRAND_NAME (pick a name), STRAND_SLOT (the verdict slot, must be in NEWS_SLOTS), STRAND_FRANCHISE=GTA VI|GTA 6|Grand Theft Auto VI, SHORT_LENGTHS=news=22-35,why=22-35,strand=60-75, INSTAGRAM_MAX_SECONDS=35. Over-length Shorts skip Instagram (the cutdown code only cuts rankings).
- **Items 10 and 16 (skeleton rotation, same-day angles):** branch claude/skeletons, commit 03f767622, 1,479 tests pass, off by default. Switch on after merging: SHORT_SKELETONS=true, SHORT_ARGUES_CHECK=true, DROP_ANGLE=true (DROP_ANGLE_HOURS=12). Before switching on SHORT_ARGUES_CHECK, change its miss path from 'waits for the owner' to 'sent back to the writer once, then released with a note', so it never needs Martin (he wants hands-off). The trailer-shot reuse counter was not built.
- **Item 1 ("The Story of Every GTA Game"):** branch claude/everygame, commits eb00a033d and b8e6b0641, 1,486 tests pass, off (EVERYGAME_ENABLED, factory/everygame.json "on": false; Short 28 Nov 20:00, long 5 Dec 17:00). Script (56 s), 15-chapter outline and a 34-shot planned contact sheet proven; the Short render was queued behind Orryy (rerun scratchpad\eg_render.cmd through orch, then data/smoke/everygame_sheet.mts). Left: the long's chapters, wiring own footage and the scene index.
- **Apple Vision tools:** branch claude/appletools, commit aec6c7c2f, 1,476 tests pass, off by default. Switch on after 22 Nov (visual review waived by Martin 11 Nov; frames sent for information): APPLE_SMART_CROP, APPLE_SUBJECT_LIFT, APPLE_HW_ENCODE (in-between cuts only, VMAF 99.0 vs 99.2, 10x faster). Proof in previews/2026-11-12-appletools/. Do a full Short render with the crop on before switching it on.
- **Scene index:** branch claude/sceneindex, commit 3a11a78fc; vision proof pending. Scene-precise matching: branch codex/scenes (in progress).
- **Format redesign, items 1, 2, 6 and 9 (series tag, mix, Pulse Check on series, next-part line):** branch claude/series-core, commits 1e599961b and 220fe9a16, 1,484 tests pass, off. Settings: RUMOUR_SHARE=0, SHORT_MIN_SECONDS=30, NEWS_LATE_SLOT_ENABLED=false, BREAKING_HOME_ONLY=true (HOME_SHELF defaults to GTA and Resident Evil), NEWS_SEGMENT_SERIES=true, SERIES_NEXT_LINE=true from 29 Nov. Left: the next-part line reads only SHORT_RUN_FILE (wire the GTA File run file); the 1.5 s on-screen tag isn't built.
- **Format redesign, items 3 and 4 (The Why serial, The GTA File):** branch claude/series-runs (on top of strand-lengths), commit e4e358051, 1,489 tests pass, off. Settings: WHY_SERIAL_ENABLED=true, WHY_TARGET_SECONDS=45-60, WHY_HOME_SHARE=0.5, SERIES_GTA_FILE_ENABLED=true, SERIES_GTA_FILE_SLOT=18:30, SERIES_GTA_FILE_RUN_FILE=gta_file_run.json. Proof: Why #1 and GTA File parts 1 and 3 passed the fact check; part 2's misattributed map figure is fixed in the plan, not re-run (the API spend limit hit on 11 Nov stopped the rest).
- **Length conflict to settle when merging:** strand-lengths sets news Shorts to 22-35 s but series-core adds a 30 s floor. Use SHORT_LENGTHS=news=30-35,why=45-60 so both agree with the redesign plan (no Shorts under 30 s).
- **Format redesign, items 5, 7 and 8 (series cover strip, Buy Wait or Skip, channel page):** branch claude/series-look, commit 1c21d1c05, 1,487 tests pass, off. Settings: SERIES_COVER_STYLE=strip, SERIES_EPISODE_NUMBERS, SERIES_VERDICT_ENABLED, SERIES_VERDICT_DAYS, SERIES_PLAYLISTS, SERIES_CHANNEL_PAGE, SERIES_FEATURED_VIDEO. Before-and-after stills render in a queued p20 job to previews/2026-11-12-serieslook/ (send them to Martin for information when they land). Channel page changes apply through tools/channel-page.ts only when switched on.
- **Mac-native tools:** branch claude/macnative, commit f3cda5150, 1,476 tests pass, off. MAC_VISION (Qwen3.5-4B 4-bit MLX, Apache 2.0, 3.2 GB loaded, 3.6 s a frame, agreed with an eye check on 18 of 20 frames; loads only through macrun.sh, unloads after 5 idle minutes), APPLE_AESTHETICS (25 ms a frame), APPLE_SOUND_TAGS (under 1 s a clip). PC relay comparison pending (pc_relay.json in previews/2026-11-12-macnative/).
- **Correction 12 Nov 00:35:** qwen3-vl:8b is the right model (it's in Pulse's own model store). What answered on 11434 on 11 to 12 Nov was Sleepy's personal Ollama while PulseGaming-Ollama was crashed, so the 00:28 change was reverted. To build: fail closed when the expected model is missing from the relay (check /api/tags for LOCAL_VISION_MODEL before use; treat absence as relay down), so the factory never uses whatever answers on the port.

## 23. Facebook Reels read as 0 views (found 12 Nov, alerts watch)

**Why:** the posting-time test report (12 Nov 00:01) gave Facebook a median of 0 views across 101 posts, both inside and outside the evening window, while Instagram had 143 to 150 and TikTok 715 to 760. No Facebook insight errors in the 10 to 12 Nov logs, so either the read is wrong (the public `views` field on the video and fb_reels_total_plays / blue_reels_play_count both coming back 0 or empty) or the Page's Reels really get no distribution.
**Build:** check a few recent Facebook reels by hand against Meta Business Suite; if the numbers differ, fix the field read in src/social/metrics.ts (around line 640) and src/analyticsloop.ts (line 1195); if they match, the Page is not being distributed and Facebook posting should drop to the best one a day until it recovers.
**Also seen:** "PS5 Passes 100 Million Shipped" was dropped at QA for too little media (36% empty panel, 0% matched shots). Hardware and sales-milestone stories keep running short of pictures; worth a stock set of console and sales visuals if it repeats.

## 24. PC voice/ASR service: unload its model when idle (orchestrator, 12 Nov; after 22 Nov)

A python child of pulse-service-host.exe (VoxCPM or ASR) keeps about 2.2 GB of RAM while idle, during Orryy renders. Add unload-when-idle or a keep-alive timeout (like Ollama's 0 s) so the PC gets the memory back between jobs. Measure RAM idle before and after.

## 25. Game audio under the narration, and more character lines (owner, 12 Nov; build after the 18 Nov reset)

Owner: "we want bits of game audio too, characters talking to or complementing the narration as much as possible". Live now: CHARACTER_QUOTES on, CHARACTER_QUOTES_LONG=12 (the code allows one a chapter). To build: (a) Shorts take up to 2 quotes when the story fits (code holds them to one); (b) a ducked game-audio bed (engines, crowds, gunfire-free ambience, music stripped where possible) under narration from the clip itself instead of audio:false, loudness-matched, with short "breaths" where the game sound comes up between lines; (c) measure average viewed on Shorts with and without, as a split.

## 26. Full retrospectives: history, making-of, innovations, story with full spoilers, reviews, best moments (owner, 12 Nov)

Owner: massive retrospectives with full game histories, the making of, innovations, best features, story beats, reviews, best moments, full spoilers, plenty of footage, game audio and quotes. Long form, 40 to 90 minutes, chapters every few minutes, a spoiler warning up front and in the title where it spoils.

- Built from what exists: the scene index (every shot and line), character quotes (CHARACTER_QUOTES_LONG, one a chapter), the game sound bed, the documentary lane (fact check, friend pass), GAME_FETCH full movies, and the "Story of Every GTA Game" branch (claude/everygame).
- Allowed only after a game's spoiler window ends (Ocarina remake from 4 Dec, GTA VI from 18 Dec). Older games have no window, so they can go now: GTA V and San Andreas are already filed.
- Structure: development and studio history, the making of, what it changed, the full story told beat by beat with real scenes and lines, the best moments, reception and reviews (quoted fairly, with sources), legacy.
- Footage: owner's play first, then full movies; narration over everything; game sound under it; publisher caps from PUBLISHER_FOOTAGE_SECONDS, scaled up for long form.
- First candidates: GTA San Andreas (the channel's best Short was a San Andreas "why"), then GTA V, then the Ocarina remake on 4 Dec, then GTA VI around late December.
- Measure: watch hours per video against the 8,000-hour goal, and the 5 Dec long-video verdict.

## 27-31. Owner said "do all" on 12 Nov

- 27. Simulcast the owner's GTA VI streams to Pulse YouTube for watch hours (guide + eligibility check on claude/liveclips; owner does the one-time OBS setup).
- 28. Search-demand Shorts from YouTube/Google suggestions (SEARCH_SHORTS, claude/search).
- 29. Near-live clips from the live stream within minutes (LIVE_CLIPS, claude/liveclips), owner tap stays the gate.
- 30. Retention-curve learning into the lessons loop (RETENTION_LEARN, claude/retention).
- 31. Video replies to the best viewer question daily (COMMENT_REPLY_SHORTS, claude/retention).
      Aim: ready before 18 Nov; risky switches wait out the 18-21 Nov freeze unless proven.

## 32. Deploys must never cut off a long render (found 14 Nov)

**Status (27 Nov 07:00, improvement engine): built** as `DEPLOY_WAIT_LONG` (on by default, `DEPLOY_WAIT_LONG_MAX_MINUTES` 240) on `claude/engine-longdeploy`. /health reports `long_running` from the tick-long lease; mac/deploy.sh (and `--restart`) and the merge gate wait for it; `DEPLOY_IGNORE_LONG=1` skips it on the PC. Evidence: 42 of 77 boots on 20 and 25-27 Nov cut a long tick, three of them the Cyberpunk documentary overnight. Judged 4 Dec (see the improvement log).

**Left (code-reviewer, 27 Nov):** (a) mac/post-receive is only installed by migrate.sh, so the Mac hook still checks render and upload only; a long tick that starts between deploy.sh's check and the push is still cut. Fix: deploy.sh installs the hook, passes overrides with push options, and detects a refused push (exit 2, not "may have rolled back"). (b) canary.ts quiet() and rollback.sh ignore the long lane (recovery paths). (c) A deploy that waits writes pending-deploy.json but nothing retries it on a schedule except the next engine run.

The "Fairgames Is Finished. Haven Isn't." documentary started its render at about 13:50, 14:10 and 14:30 on 14 Nov. The deploys at 14:03 and 14:25 (and the restart at 15:30) almost certainly restarted the factory mid-render. mac/deploy.sh waits for a quiet moment, but it went ahead while a long render was running. Build: deploy.sh and `--restart` refuse while any long render or upload is in progress, read from /health or the leases table, unless DEPLOY_FORCE=1. Add a flight-simulator invariant for it. Check that the documentary finished and got its slot.

## 33. Shorts yield: 6 of 30 published on 13 to 14 Nov (being fixed on claude/qayield)

Final QA rejected GTA 6 Rockstar footage frames (nightclubs, swimwear), misread prices and an unreadable wordmark. Fact checks rejected invented credits. The fix is to pre-screen footage before it is chosen and to swap a failing shot instead of failing the whole Short.

## 34. Merge claude/funny (FUNNY_SHORTS, MEME_POSTS) after tonight's deploy

On 14 Nov it conflicted with stage in src/pipeline.ts, src/render/GameplayShort.tsx and src/server.ts, so it was left out of the midnight batch. Merge it carefully, keeping both sides: check that GameplayShort keeps the HUD pin, ticker and Pip changes plus the funny edits. Then run the tests.

## 35. liveclips/recorder.ts measure() reads 48 kHz VODs about 6x too fast (found 14 Nov by the funny build)

Loudness readings from the live-clip recorder are wrong. That hurts live-clip and funny-moment detection. Fix it with a test before 19 Nov.

## 36. Depth layers on Shorts' stills: 50/50 test running (improvement engine, 15 Nov)

In progress, owned by the improvement engine. `SHORT_PARALLAX_SHARE=0.5` on the Mac since 15 Nov 15:31. Judge on 29 Nov or at 20 Shorts per arm: average viewed share and the still-picture exit ratio, "depth" against "flat" (`assets.shortDepthArm`). Details in `Pulse improvement log.md`. Don't change Shorts' still-picture motion until it is judged.

## 37. The social scoreboard counts the channel's own Facebook comments (found 15 Nov)

The Sunday report said "Facebook: 37 comments, 0 answered". All of those are the channel's own "Full story and sources" link comments. Exclude the page's own comments from the count and the "answered" share, so the report shows real viewer comments only. Small fix in the social scoreboard; no posting change.

## 38. URGENT: the Shorts footage gate holds every GTA 6 Short during the YouTube block (found 15 Nov 16:35 by the hourly watch)

Five GTA 6 news Shorts in a row were held on 15 Nov (03:04, 05:04, 07:04, 13:24 and 16:26 UK; the first four were retried at 15:31-15:41 and held again), so their slots went to other Shorts. Cause: `src/pipeline.ts` near line 13244 counts footage as existing when `assets.officialTrailer?.clipSeconds > 0`, but that is the publisher's allowed cap (Rockstar 10 s), set when the trailer is found by search, even when yt-dlp could not download a single clip (YouTube bot block since 14 Nov). So the gate regathers, finds nothing and holds. Fix: count the trailer only when official clips actually landed in the episode (or rely on `libraryHasFootage` alone), with a test. A `gamelib fetch Grand Theft Auto VI` run started on the Mac at about 16:27, so once it finishes the library should give real GTA 6 footage; then retry the held episodes (ep_20261115_db8356b3, \_000b0a99, \_75345555, \_a11bf864, \_80f93adf) with /admin/retry.

## 39. The narration check re-voices "rumored" read as "rumoured" (found 15 Nov)

ep_20261115_db8356b3 was voiced twice because the check flagged "rumored" heard as "rumoured" and "lineup" as "line -up". These sound the same; treat US/UK spelling pairs and hyphen splits as matches so voice credits are not spent on retakes.

Update 15 Nov 18:30 UK (hourly watch): the Mac library now holds 11 GTA 6 videos (fetched 16:48), but the 17:43-17:46 retries still held at 0% footage because `libraryHasFootage` and the Short picker only use scenes that have been vision-tagged ("seen"). The PC job "game library: vision-tag GTA VI + GTA V" is running and should finish about 19:18 UK. After it lands, retry the five held episodes once. YouTube block still in place at 18:25 UK (yt-dlp bot check).

## 19 Nov 14:25 (hourly watch): writers' room layout fails on Claude, "compiled grammar is too large"

- Update 19 Nov 15:30 (improvement engine): the router fix is merged (CODEX_GRAMMAR_FALLBACK, commit 9993b13bd): a format Claude rejects as too big now goes to Codex, so neither the room nor the normal writer fails on it. Probe: Claude rejects even the plain ScriptSchema, so slimming only the layout schema would not have been enough. Still to do (smaller): a slimmer schema for the Short writers so they can run on Claude again, plus a test that every schema sent to Claude compiles. SCRIPT_ROOM set back to on.
- What: with SCRIPT_ROOM=on, the room's layout call (site room.layout, and room.repair) sends the full ScriptSchema to Claude as a strict output format. Anthropic rejects it with 400 "The compiled grammar is too large". The step is not caught, so the whole Short fails. ep_20261119_aeff0c03 (GameStop/GTA 6 launch story) failed 3 times at 12:57, 13:06 and 13:26.
- Done now: Mac .env SCRIPT_ROOM=on -> check (backup .env.bak-20261119-room); one-off ~/PulseFactory/state/room-restart.sh restarts the factory in the 15:32-15:58 gap if nothing is producing and retries that episode (result in state/room-restart.log).
- Fix to build: give room.layout and room.repair a slimmer layout schema (only the fields the layout fills, few optionals) or route them through the Codex router; catch a layout failure and fall back to the normal writer; add a test that compiles every schema sent to Claude under the grammar limit. Then set SCRIPT_ROOM=on again.

## 40. Fact repair: deploy and watch (improvement engine, 19 Nov 23:10)

In progress, owned by the improvement engine. `FACT_REPAIR` (default on) is deployed: the Mac factory restarted with it at 00:21 UK on 20 Nov. No ranking has failed its fact-check since, so it has not fired yet. After that, check `fact_repair` events (`/admin/events?kinds=fact_repair`) after any ranking fact-check failure. Judge by 26 Nov (details in `Pulse improvement log.md`).

- Follow-up idea: the ranking writer keeps asserting a consensus ("most lists", "the usual order") that it has no source for. A writer rule or fact-sheet line saying "never claim what other lists say" would stop these before the check. Only do it if repairs keep firing on consensus lines.
- Also seen tonight, not fixed: QA failed 3 times on source footage with burned-in subtitles cut off at the bottom edge (ep_20261119_3fac5cb6). A crop or subtitle screen for source clips would save those retries. Built 20 Nov as item 42 (SHORT_CLIP_EDGE_TEXT).

## 41. Demand figures while YouTube search is paused: an official route (improvement engine, 20 Nov)

**Why:** the anonymous YouTube lane has been paused by bot checks since 14 Nov (fifth strike, 48 hours), so no demand search has worked for 6 days. `DEMAND_STALE_DAYS` (20 Nov, default 10) uses the last stored readings meanwhile, but they all date from 14 Nov and a new topic has none.

**Build:** when the anonymous lane has been paused for more than a day, look up demand through the YouTube Data API's search (search.list, this week's uploads by view count) with the API key, at most 4 lookups a pick and inside the per-bucket quota, never the upload bucket. Readings go into the same cache.

**Measure:** share of picks with a figure while YouTube is paused (target 9 in 10); API units used a day.

## 42. Source subtitles sliced by the Short's crop: screened before the render (improvement engine, 20 Nov)

In progress, owned by the improvement engine. `SHORT_CLIP_EDGE_TEXT` (default on, commits 107f11151 and 47fba20c1, deployed 20 Nov 07:29): the clip text screen also reads each clip's top and bottom fifth at full width and drops or trims a clip whose words the 1.24 zoom would show only in part. Judge by 27 Nov: no QA failures naming source subtitles or text cut off at the edge; no rise in "footage gate: no moving footage" holds. Details in `Pulse improvement log.md`.

## 43. The Short's own cards and ticker clipped at the edge (found 20 Nov by the improvement engine)

**Why:** on 19 Nov final QA failed two renders on Pulse's own graphics, not source footage: the lower ticker cut at both ends ("PORTED BY STEAM NEWS", ep_20261119_1ced6ff3) and a speaker line "JACOB NOVAK • FORMER SQUARE ENIX FINANCIAL LEAD" with its top clipped (ep_20261119_f82c3330). A third (ep_20261119_f9dcbbb5) showed an internal label "FAINT:" leaking onto a card. Each costs a full re-render.

**Build:** a layout check before the render that measures every card, ticker and name strip's text against its box at the real font (as the stamp and card fitters already do for some cards) and shrinks or wraps it; tell the vision QA that a scrolling ticker is meant to run off both edges; strip any "WORD:" internal prefix from card text.

**Measure:** QA failures naming our own cards, ticker or name strips per week (3 on 19 Nov), target zero.

## 44. ElevenLabs balance kept across restarts (improvement engine, 20 Nov)

In progress, owned by the improvement engine. `ELEVENLABS_BALANCE_STALE_HOURS` (default 12, commit f510350b2, deployed 20 Nov 10:52): a balance reading kept on disk stands in when the subscription check goes unanswered after a restart (18 Nov: 5 Shorts lost with 619,000 characters left). Judge by 4 Dec: no "balance unknown" narrator failures; any usage-based ElevenLabs charge switches it to 0. Details in `Pulse improvement log.md`.

- Follow-up (small): narrations running at the same time are each checked against the full balance. Add an in-process reservation, so open jobs come off `left` before the check. Only matters near the month's end.
- Follow-up (small): with VOICE_PROVIDER=elevenlabs and an unknown balance, long scripts still get unlimited re-voices (`revoiceChars` undefined means no limit in elevenlabsLong.ts). Pass 0 there too.

- 20 Nov 16:20 (hourly watch, small): in `maybeSelectLongform` (src/pipeline.ts ~5513), after `chooseLongformTopic`, run `dropFailedThemes([{ name: topic.theme }], failedThemes)`; if it comes back empty, drop that candidate and ask once more (or skip quietly with an event), so a reworded theme ("Valve's Half-Life and Portal games") cannot bring back a topic that failed in the last 2 days. Add a case to tests/longfailed.test.ts. Also worth a look: three different fact-check fails on one long ranking in a day suggests the long writer needs the fact pack used by the Shorts writers' room.

## 45. Long rankings fail their fact-check on absolutes, sourceless stat cards and claims about the viewer (improvement engine, 20 Nov 18:35)

**Why:** on 20 Nov the long ranking "Ranking EVERY Half-Life and Portal Game" failed its fact-check four times (ep_20261120_37fa9031, 595dbd8a, f439862d, ff70a139), about an hour of writing each, and no long video came of it. Long videos convert about 4 times better than Shorts (1.85 subscribers per 1,000 views). Fact repair (FACT_REPAIR) fired every time and saved none: 2, 7 and 5 blockers were "not_repairable", one "recheck_failed".

**What the blockers were:** unsupported absolutes ("never", "only", "every other", "the whole way"); stat cards with figures that are not in the fact pack ("Story length: a few hours", "Time to finish: one evening"); and claims about the viewer or the world ("most of you don't own one", "cheaper than most movie tickets"). Repair only edits spoken lines, while the same claim sits on the moment's card, so the re-check fails even after a clean cut.

**Build (behind a setting, e.g. `LONG_FACT_DISCIPLINE`):**

- A deterministic pre-check on the long draft before the fact-check: flag absolutes (never, always, only, every other, no other, the whole way) and stat/list cards whose figure appears in no fact-pack line; send them back in the writer's one rewrite as named lines to soften or source.
- Let repair edit a moment's card along with its spoken line: drop the card (graphic kind "none") when its text carries the blocked quote, so a cut is not undone by the card.
- For long scripts only, allow repair up to 4 blockers (the 15% cut cap still applies); Shorts keep 2.
- Tests from the four real blocker sets above.

**Measure:** long rankings that pass the fact-check on the first or second try (0 of 4 on 20 Nov), and `fact_repair` "repaired" outcomes on long videos. No comments saying a long video got a fact wrong.

## Frontier check 25 Nov 2026

From the weekly frontier check (report: `reports/frontier/Frontier check 2026-11-25.md`). Blind marks, drift-corrected: Pulse 3.2 against the frontier's 4.3 (last week 2.0 against 4.2); no Pulse Short at 7.5. All three are settings that start off, split 50/50 by episode, judged at 20 Shorts a side.

## 46. Drop the spoken "My verdict:" line and vary the endings (frontier check 25 Nov)

**Status (25 Nov 15:00, improvement engine): built and merged** as `ENDING_FORMS_SHARE` on `claude/engine-endings` (81179e241), share 0.5 on the Mac. The Pulse Check card does not stay on the forms side (the whole segment is skipped there, so no pass asks for "My verdict:"). Judged at 20 Shorts a side or the 2 Dec frontier sitting; see the improvement log. Follow-up if the forms side wins: the clarity and humanise rewrites never see the form note, so they may flatten a punchline; pass them the note before switching to 1.

**Why:** sounds human is Pulse's widest gap (2.9 against 6.6 for human breakouts) and links to average viewed (0.25 on 72 Shorts). "My verdict:" closes 14 of 31 Shorts this week because the friend pass and the clarity rewrite require it (src/editorial/friendpass.ts:523, clarity.ts:308, 414); the blind judges named it in about half their notes. The desk already flags it as a tell (desk.ts:276).

**Build:** `ENDING_FORMS` (off by default; `ENDING_FORMS_SHARE=0.5`, by episode). Arm B never says "My verdict:" aloud (the Pulse Check card can stay) and ends on one of a callback to the hook, a consequence, a punchline or a plain closing fact, with no closing shape used more than twice a day. Record the arm on the script.

**Measure:** blind sounds-human mark at least 1.0 higher in arm B at the next frontier sitting, and average viewed no more than 2 points lower; 20 Shorts a side.

## 47. Story premise gate: no "nothing known" or shopping-list Shorts without a conflict (frontier check 25 Nov)

**Status (26 Nov, improvement engine): built** as `STORY_PREMISE_GATE_SHARE` on `claude/engine-premisegate` (737278084), share 0.5 on the Mac, split by news slot. In progress, owned by the improvement engine until judged (10 Dec or 20 news Shorts a side; see the improvement log). Don't change news-slot story selection while it is judged.

**Why:** seven of the ten lowest-marked Shorts this week were GTA 6 utility or "nothing known" stories (presets unconfirmed, New Zealand switch unconfirmed, bonus cutoff, preorder price, track list, patch notes, outage reports). An "unconfirmed" story with a real conflict (Rockstar layoffs) scored best, so the test is conflict or surprise, not the word. Payoff links to views (0.24) and one point to average viewed (0.33).

**Build:** `STORY_PREMISE_GATE` (off by default; 50/50 by episode). Before writing, one cheap check drops a candidate whose whole point is that nothing is known, a price or edition list, or patch notes, unless it carries a named conflict or a surprise, and takes the next candidate. Log what it dropped.

**Measure:** engaged rate (stayed) 5 points higher in arm B with median views no lower; 20 Shorts a side.

## 48. Moving opening, phrase captions, no reused shots (frontier check 25 Nov)

**Why:** a blind look at six Shorts' frame sheets: 4 of 6 hold one shot for 5 to 8 seconds behind the title card, captions break mid-phrase on 6 of 6 ("OF DUTY OVER"), 1 to 3 shots reused per Short, and all six share one layout. The 16 Nov retention lesson found a still picture costs about 24 points of a Short's audience. Frontier Shorts run 75 to 96% moving footage with a first cut by about 2 s.

**Build:** `OPEN_MOTION` and `CAPTION_PHRASES` (off by default; 50/50 by episode, both in arm B): first cut by 2.5 s with the title over moving footage, captions split only at phrase breaks, no shot shown twice. claude/gap-untemplate (SHORT_SOUND_PLAN, SHORT_LAYOUTS) is the natural home.

**Measure:** average viewed 3 points higher in arm B; 20 Shorts a side.

## 49. Calmer long-video pace: longer moving shots in the body (top creator gap chat, 25 Nov)

**Why:** Pulse's long-video bodies cut 15 to 19 times a minute, against 8 to 14 for top documentaries (18 Nov study, reports/research-2026-11-18/long-creators.md on claude/angry-babbage-192c9e). The opening can stay quick; the body should breathe.

**Build:** `LONG_BODY_PACE` (off by default; 50/50 by long video). After the first two minutes, target 9 to 13 cuts a minute, holding a moving shot through a whole spoken line where the footage matches it. It must not bring back stills: a held shot must be moving footage, or the beat keeps its current cuts.

**Measure:** average view duration 5% higher in arm B with the 30-second drop no worse; 8 long videos a side.

## 50. A recurring "Long Road" series: one story, many voices, one finish line (top creator gap chat, 25 Nov)

**Why:** Dark Space style series hold viewers across episodes by telling one story over many voices towards a single finish line. That is a format decision, not a setting.

**Build:** a series plan first (topic, finish line, episode count, end screen and playlist links), then a run-file entry kind. Rank it in the weekly growth cycle against the existing Wednesday documentary slot before building.

**Measure:** episode 2 picks up 30%+ of episode 1's viewers within 7 days; returning viewers up.

## 51. Small-channel outliers in the benchmark (owner's tip, built 25 Nov by the top creator gap chat)

**Status: built.** The weekly frontier check now marks a third group, "small outliers": gaming videos from channels with 500 to 100,000 subscribers whose views reached 10 times the subscriber count or more in the last 14 days (`C:\Claude\analytics\pulse\frontier\kit\small_outliers.py`, YouTube Data API only, about 1,800 units a week, no vidIQ). First set on 25 Nov: 71 Shorts and 36 long videos (notes: `C:\Claude\analytics\pulse\frontier\small_outliers\2026-11-25-notes.md`). Transcripts and the writers' room comparison run on Fri 27 Nov, after the YouTube block lifts.

**What the first set shows (titles and numbers only):**

- Shorts that won strangers are about the viewer's own play: "you've been playing it wrong", "most people miss this", "5 things you need to know before playing". 14 of 60 English titles say "you"; Pulse's premises are mostly about the industry.
- A stated stance draws comments: 4.4 and 3.6 comments per 1,000 views on the two stance titles against a median of 0.3.
- Long winners are personal rankings: 16 of 34 English long outliers are rankings or tier lists, 7 say "I" or "my".

## 52. Player's-eye premises in the writers' room (from item 51)

**Why:** see item 51. Big-channel benchmarks reward reach; small-channel outliers show which premises win strangers, and those are mostly about what the viewer does in the game.

**Build:** `PLAYER_PREMISE` (off by default; share 0.5 by episode, only in the writers' room arm). The room's four angles must include one about the viewer's own play (a hidden mechanic, a common mistake, "what happens if"), sourced from the fact pack or the owner's stream moments, and the weekly small-outlier premise shapes are passed to the angle step as examples, never as titles to copy. Record which angle won.

**Measure:** views per Short against the lane median and engaged rate no lower, 20 Shorts a side. Rank it in the Thursday cycle after the Fri 27 Nov transcript study confirms the pattern.

**27 Nov study result: not confirmed, priority lowered.** No transcripts: the first caption fetch from the PC hit a YouTube bot check at 11:02 UTC, although both guards were clear. The study used titles, numbers and thumbnails for 81 English outliers (reports/frontier/Small-channel outliers 2026-11-27.md). Viewer's-own-play titles are common (15 of 52 Shorts, 29%, against 8% on Pulse) but do no better inside the set: median 77x subscribers against 82x, and 0.27 comments per 1,000 against 0.45. They mostly reflect GTA 6 launch-week guides. What did stand out was a stated stance: 7 stance titles drew 2.91 comments per 1,000, about six times the median. So do not force a player's-eye angle into every room. If built, it is one optional angle for a just-launched game, and the room's examples now lead with arguable verdicts and head-to-heads (room_spec.md, "Small-channel outliers (27 Nov)"). Rank below items with retention evidence until a transcript pull works.

## 53. Documentary chapters kept across restarts (improvement engine, 25 Nov 18:35)

**Status: built and merged** as `DOC_CHAPTER_CHECKPOINT` (on by default) on `claude/engine-doccheckpoint` (7a435d030, bb9e11320). Fixes the 25 Nov fault ledger row "documentary restarts lose chapters". Judged after the next two documentaries or by 9 Dec (see the improvement log).

**Left:** retrospectives and "every game" videos are not checkpointed yet: their outline step writes sections, acts and the roster onto the topic in memory, so the checkpoint would need to carry those too. The other half of the fault, 16 restarts a day near slots, is not addressed here.

## 54. The Friday long round-up past the Shorts allowance (fix session, 25 Nov 21:10)

**Status (25 Nov 23:00, improvement engine): built and merged** as `LONG_WEEKLY_AFTER_TARGET` (on by default) on `claude/engine-weeklylong` (f6652ff0a), stage b5123c2a3; deploy waiting for the slot window. Judged Sat 28 Nov (see the improvement log). The usage-total watch below still stands.

Since claude/doc-after-target (969f362f9) the documentary and the long ranking are still picked once the day's Shorts are made. The Friday long round-up and long explainers (maybeSelectWeekly's longform recap/explainer) are not: maybeSelectWeekly also makes Shorts (deals, evergreen), so it cannot simply be called after the allowance. Needs a long-only entry point for the weekly lane, plus a test like tests/doc-after-target.test.ts. Small; do before a Friday round-up fails late in the day. Also from the review: the long-ranking and documentary pickers can now spend one model call per 10-minute tick in the evening while their slot is due and the picker keeps refusing; watch the usage total.

## 53. Hands-off hygiene: own worktrees for fix sessions, and the gate retries a lone crashed test file (25 Nov night)

**Why:**
- At 23:25 a fix session started by the new watch, or another routine, checked out claude/late-shorts-free-slot inside the shared stage worktree (scratchpad\stage) with uncommitted edits, so the merge gate refused to run.
- At 23:16 the gate stopped on a V8 crash ("Check failed: jit_page_->allocations_.erase") in tests/gameplay-lane.test.ts while the PC was short of RAM. The file passed 16/16 on its own.

**Build:**
- src/handsoff/pulse-fix-rules.md and the engine prompt: always work in a fresh worktree on its own claude/ branch, never in the shared stage folder.
- merge-gate.ts: when exactly one test file fails with no assertion (a crash or "test failed" with no subtest failure), rerun that file alone once and continue if it passes, logging the retry.

**Measure:** no gate refusals for a busy stage folder; no gate stops on crashes that pass on a rerun.

## 55. Letter watch: names are not spelled letters (improvement engine, 26 Nov 03:00)

**Status: built** as `LETTER_WATCH_NAMES` (on by default) on `claude/engine-namewatch`. The narration check's letter watch flagged "McCoy" (Titanfall 2 Short, 25 Nov) as spelled letter by letter: two capitals made it "MCCOY". Names built from capitalised parts (McCoy, YouTube, GameSpot) are now left alone, the daily digest drops such names logged before the rule, and "GOG" is on the said-as-letters list. Judged by 3 Dec: no name-shaped token in data/admin/pronunciation_unknown.json or the alerts, and real spelled tokens still caught.

## 56. GTA 6 gameplay Shorts expire with nobody tapping Approve (improvement engine, 26 Nov)

**Why:** gameplay Shorts from the owner's own streams always wait for a manual Discord tap (radio and Content ID risk). Two expired unanswered on 17 and 19 Nov; "GTA 6 Day 6: Can you lose a wanted level in a boat?" has waited since 24 Nov 06:11 and "Day 8" since 25 Nov 22:43. With the hands-off goal (25 Nov) nobody may tap, so these clips are lost.

**Idea, not built (owner policy):** auto-release a gameplay Short after the reminder when the QA passed, no licensed music is detected in its audio (a music detector on the clip) and it is not a story spoiler; otherwise keep the tap. Needs the owner's yes on the weekly owner list, because manual approval for his own footage was his rule.

## 57. A due Why slot gets one production seat past the limit (improvement engine, 26 Nov 07:00)

In progress, owned by the improvement engine. `WHY_SLOT_SEAT` (default on): when MAX_PRODUCING (2) Shorts are mid-production, a Why slot whose window is open may still start one Short, inside the day's allowance; only the Why lane takes the seat, and each use is a `why_seat` event. Found: on 25 Nov every tick from 17:16 to 19:01 waited on "2 Shorts are already in production", so the 18:30 slot (GTA File part 4, else a Why) never started; 24 Nov lost 18:30 and 22:00 the same way (that day also parked Shorts, fixed 25 Nov 11:51). Output audit: Why 9-10 of 21 planned went public in 7 days. Judge by 3 Dec: `why_seat` events, Why picks per planned slot (target at least 19 of 21 slots picked), no rise in Shorts failing for media or render time-outs. Don't change MAX_PRODUCING while this is judged.

GTA File: parts 3 to 7 moved by hand to 26-30 Nov this run. Not built: parts are dated, so a missed part is still never made later; idea: a missed part moves to the next free 18:30 slot and later parts follow.

## 54. Rate-limit the Mac's picture checks on the PC GPU (orchestrator ask, 26 Nov)

**Why:** the Mac's vision calls reach the PC's Ollama through lan_relay at about 5 a minute, 24/7, which keeps the RTX 4090 at about 95% busy by itself. Ollama crashed the driver three times (23 and 26 Nov) under concurrent CUDA load. The orchestrator now refuses Mac vision calls while another GPU lease runs short of VRAM (vision_guard_gpu). A single orch lease for this traffic would block every GPU job all day, so rate-limiting is the lever.

**Build:** `VISION_RATE` on the Mac. It sets a per-minute cap on PC vision calls. Non-urgent checks (library tagging, scene index, background screening) queue for a nightly bulk window. Slot-bound Shorts and long videos keep priority. Measure calls a minute and GPU busy % before and after.

**Measure:** PC GPU busy outside renders under 50%; no slot missed for want of a picture check.

## 55. "Road trip through Leonida" map-flight format (owner liked it, 26 Nov)

**Seen:** a 69 s 1080p video, "Road trip: every town in Leonida before GTA 6 comes out" (x.com/facetagramai/status/2125611308204855606). A camera flies over a stylised Leonida map with neon route lines, labelled towns and islands, and "Region 1 of 6" highway-sign title cards over trailer shots.

**Pulse version:**
- A Shorts series (one region per Short, "Region N of 6") plus a long video joining them.
- Build our OWN map layer, never the community fan map. Use the owner's own GTA VI streams (the in-game map screen and flights, tagged by VOD_TAGS once indexing is back on), the factory's MAP_PINS and gamemaps, and the Blender globe or flyover scene (src/render/blender.ts).
- Use the GTA motion-graphics kit (claude/gtakit) for the highway-sign cards and the route line.
- Footage per region from the owner's streams first, then official trailers under the usual rules. The GTA story spoiler hold until 18 Dec still applies.

**Measure:** views and average viewed against the GTA Shorts median (GTA saturation note: max 2 GTA Shorts a day); subscribers per 1,000 views.

## 56. Finish the move off the anonymous YouTube lane (audit 26 Nov)

The audit after demand moved to the Data API (claude/demandapi, live f9666b56c) found these paths still anonymous-only:

- `sceneindex/build.ts` :475, :617, :696, :943 and `sceneindex/light.ts` :488, :540, :569. `levers/job.ts:588` and `:552` pass `YTDLP_COOKIES_FILE: ""`, so scene-index builds and light turns never sign in (SIGNED_LIGHT_INDEX can't work). **Fix:** pass the cookies file within the signed ration (4 an hour, 30 a day, background share).
- `assets/cutscenes.ts:612` (ytsearch15) fails once the guard's 10 Data API searches a day are spent. **Fix:** find whether the key's Cloud project (pulse-gaming-news) shares quota with the upload OAuth client, then set YT_API_SEARCHES_PER_DAY to fit (each search costs 100 units).
- `assets/gameplay.ts:102` page search: 81 refusals today, but it falls back to the OAuth search. **Fix:** go straight to the API to stop the noise.
- `social/commentcheck.ts:44` is a direct watch-page fetch outside the guard. **Fix:** route it through the guard or the API.

**Measure:** zero "retired lane" refusals a day in the factory log.

## 57. Explainer card spans with nothing to draw (code-reviewer note, improvement engine 26 Nov 15:00)

`src/render/cleanframe.ts:325` (and :365) emit a card span whenever a line has an explainer, even when `shortExplainer` (shortcraft.ts:186) returns no window at render time. With no card either, that span draws nothing for its hold but still pushes other overlays aside, caps neighbouring cards in `roomFor` and is sampled by `cardCheckTimes`, so the frame check looks at an empty frame. Also the graphics audit never reads an explainer's own words (counted as 0), so reading time and figures rest on ground.ts and the frame check alone. **Fix:** emit the span only when the explainer has a window or the line has a real card; count explainer labels in the audit. **Measure:** no frame-check fault on a frame with no card; "timeline unfinished" style faults on explainers fall.

Done 26 Nov 15:00 (engine): a faulted card now drops its line's explainer, and explainer-only lines no longer crash the audit (`claude/engine-explainercard`).

## 57. Evidence board: fix before switching EVIDENCE_STYLE on (frame check 26 Nov)

The proof is in D:\pulse-data\scratch\evidence-proof\out (Short sheet and long stills). No black frames. The Short looks right: pins, string, a LEAKED stamp, a 19 NOVEMBER 2026 date card, a CASE card. Fix:

1. **Letterbox on the long board.** long_on_*.jpg shows black bands top and bottom: the board must fill 16:9.
2. **A real-world street photo pinned** (long_on_1294.jpg, Miami Ocean Drive with people). Only game art, game footage stills and the owner's stream frames may be pinned. Tighten the source filter (Commons and real photos refused even without a face).
3. **A frozen stretch.** The long scan shows 24.10 s frozen for 4.03 s (also 1.5-2.1 s ones). The board camera must keep moving between pins.
4. **Date-card order.** "2014 NOVEMBER" and "2014 FEBRUARY" should read "NOVEMBER 2014".
5. **Repeated pins in one Short.** The same two stills (01 and 02) come back across the board. Pin each picture at most once per board.

Then re-render the same proof, check the frames, and switch EVIDENCE_STYLE=true with EVIDENCE_STYLE_SHARE=0.5 (pass mark in src/evidencestyle.ts).
## 58. Depth layers tear people and props on Shorts' stills (improvement engine 26 Nov 19:00)

**Seen:** the published Garry's Mod Short (GMLijn1nq88, 26 Nov 16:30) ends on a layered still where the man's outline is pixelated and torn, his face is smeared and the gravity gun has gone; the same still drawn flat is clean (D:\pulse-data\scratch\flatdepth-proof\before_after.jpg). The final check caught it on the first render, the retry rendered the same tear, and the second check passed it. 16 of 51 Short QA failures from 20 to 26 Nov named these depth edges, after the depth camera (PARALLAX_DEEP) went on 20 Nov with SHORT_PARALLAX_SHARE at 1 (owner, 20 Nov).

**Done 26 Nov 19:00 (engine):** QA_FLATTEN_DEPTH: a faulted layered still renders flat on the retry and keeps its place (`claude/engine-flatdepth`). Merged into claude/stage 26 Nov 22:50 (0cd0d59e6, 3,694 tests pass); deploy waits for the 23:30 slot window, next engine run finishes it with `--deploy-only`.

**Still open:** the cause. Depth cut-outs of people with thin parts (hands, guns, hair) tear at the low depth-map resolution. Options to test: skip layering when the subject mask is small or ragged (edge length against area), keep PARALLAX_DEEP off for stills with people, or feather the cut-out edge. Judge with the SHORT_PARALLAX verdict on 29 Nov: the depth arm must win on average viewed AND show no rise in edge faults per Short.
**Code-reviewer notes left open (26 Nov 19:00):** (a) `shortDepthWanted` (src/render/parallax.ts:61) caps new layers per render, not in total, so a retry can layer up to SHORT_DEPTH_MAX more stills and bring a fresh tear elsewhere: cap on the total or skip new layering on a QA retry. (b) The opening's `assets.heroCut` cut-out (suite Shorts, Short.tsx:788/817) is not cleared by QA_FLATTEN_DEPTH, so a torn opening poster repeats. (c) A flattened still loses its `layers.fg` thumbnail preference (src/qa/thumbrule.ts:349, :764): cosmetic.

## 58. GameSight-style GTA 6 guides and thumbnails (the owner likes them, 26 Nov)

**GameSight** (UCnHUWXEQmgNbuHYj2JpXtxQ, 17.4k subs) went from a few hundred views to 100k-190k by switching to GTA 6 guide lists:

| Video | Views |
| --- | --- |
| "77 Things Confirmed" (25 min) | 189k |
| "30 Things You NEED To Do When GTA 6 Releases" (16 min) | 182k |
| "Don't Buy the Wrong GTA 6 Edition ($80 vs $100 vs $400)" | 129k |
| "Beginner's Guide: 25 Things I Wish I Knew (No Spoilers)" | 97k |
| "Will Be HARDER Than You Think" | 41k |

Thumbnails are in D:\pulse-data\scratch\gamesight\ (sheet.jpg):
- one big character or scene;
- 2-3 word warning or number text ("DON'T RUN.", "DON'T SWIM", "DAY 1", "25 THINGS / NO SPOILERS", "77+ ACTIVITIES CONFIRMED");
- the GTA VI logo in a corner;
- very saturated, with a danger hook (police dog, alligator).

Their art is AI-made illustration.

**Pulse version:**
- A post-launch GTA 6 guide lane: long lists of 12-25 min. Examples: "things I wish I knew (no spoilers)", "things you can't do any more", "don't do X", "which edition".
- Each claim is labelled confirmed, reported or rumour.
- Built from the owner's own stream footage (now tagged by the HUD reader and the stream index) plus official trailers.
- Thumbnails in that style, made from the owner's stream frames rather than AI people: a big character frame lifted with APPLE_SUBJECT_LIFT, a 2-3 word warning, and the GTA VI logo corner (official logo, as the in-world kit does).
- A/B test against the current thumbnails with Test & compare.

**Measure:** views in the first 7 days and the CTR from Test & compare. GTA saturation rule: max 2 GTA Shorts a day; long videos aren't capped.

## 59. Keep yt-dlp current on the Mac and PC (26 Nov)

**Why:** on 26 Nov the Mac's yt-dlp 2026.10.26 couldn't solve YouTube's n-challenge ("No video formats found"). The orchestrator chat upgraded it to 2026.11.23, and the PC has 2026.11.24. An old yt-dlp looks like a bot block and wastes the signed ration. A standing launchd self-updater was refused by the safety check, so do it through the watch instead.

**Build:** a check in src/tools/pulse-watch.ts / src/handsoff/pulsewatch.ts. It reads `yt-dlp --version` on the Mac (`/opt/homebrew/bin/yt-dlp`) and the PC (`C:\yt-dlp\yt-dlp`), and raises a fault when either is more than 21 days old, or when the factory log shows "No video formats found" or an "EJS" or "n challenge" warning. The fix session then upgrades it: `brew upgrade yt-dlp` on the Mac, and `yt-dlp -U` on the PC. Log the versions in decisions.jsonl.

**Measure:** no "No video formats found" errors caused by an old version.

## 60. Merge gate deploy window too wide on busy evenings (26 Nov)

**Why:** the gate refuses a deploy within 50 minutes on either side of any slot. On 26 Nov the evening slots (20:00, 21:00, 22:00, 23:30) left no deploy gap from 20:00 to about 00:20, so the parallax and studio-name fixes missed every evening Short. The old hand rule was 30 minutes *before* a slot, plus "not while the Mac renders or uploads".

**Build:** in src/handsoff/mergegate.ts, refuse from 30 minutes before a slot until that slot's upload has finished (read uploads_active and the episode status from /health), not a flat 50 minutes after. Test it on the 26 Nov evening slot plan.

**Measure:** deploys merged in the evening go out in the first gap after an upload finishes.

## 61. GTA 6 library clips with burned-in subtitles keep failing Shorts QA (fix session 27 Nov)

**Why:** on 26 Nov two GTA 6 Shorts (ep_20261126_2f82809f, the 18:30 slot, and ep_20261126_a2f47909) failed QA three times each: trailer subtitles ("Okay, okay") cut off at the frame edge, then the footage gate found no moving footage left once the faulted clips were dropped. The QA is right; the library clips carry subtitles.

**Build:** when a library clip is tagged, run the subtitle-band check (OCR on the lower fifth across a few frames) and mark clips with burned-in text; the Short planner either crops above the band or skips the clip. Re-check the GTA 6 library once.

**Measure:** no "subtitles cut off" QA failures on GTA Shorts for a week.

61. Merge gate: when the live fast-forward is blocked by untracked files identical to incoming tracked files, remove the duplicates and retry; different files still refuse. Test both cases. (27 Nov: a helper got round this by hand.)

62. Merge gate: use its own private worktree (e.g. D:\pulse-data\handsoff\merge-gate\stage) instead of the shared scratchpad stage that fix sessions check other branches out in. On 26 and 27 Nov the gate refused because stage was on another branch with uncommitted edits (claude/subtitle-wide).

63. TikTok captions hook-first test: source already opens TikTok captions with script.hook (factory/src/social/crosspost.ts:228-235, checked 2026-11-27 18:56 UK by Codex). The previous claim that no hook-first code exists is stale. Deployment and a recorded 50/50 split are unverified. Do not rebuild the caption feature; first establish when it changed and whether the live Mac uses it. Orryy median 2,178 vs 1,335 is cross-channel evidence, not a Pulse result. No build started (Claude week 99%).

64. Blender 3D time estimates: the planner assumes 1.5-2 min per clip but the Mac takes 11-21, so documentaries ask for far more 3D than fits the 150-min wait and the Blender queue runs about 3 h deep, which starves Shorts of 3D. Measure real per-clip times and plan against them (27 Nov, doc-replan-loop diagnosis).

65. "Demand not checked" on most picks: 33 of 39 topic picks from 20 to 27 Nov (18 of 21 long rankings, 15 of 18 Why Shorts) went without a demand reading ("search unavailable or over the lookup limit"). DEMAND_STALE_DAYS only helps topics measured before, so it fired twice. Find why the search bucket is spent (who else calls search.list) or add a free demand signal for picks (top-video views from the public RSS of known channels, or the cached weekly vidIQ pull). Engine verdict 27 Nov.

65. Stance titles and "I ranked" (small-outlier study, 27 Nov, reports/frontier/Small-channel outliers 2026-11-27.md): stance titles drew about 6x the comments (2.91 against 0.45 per 1,000 views) but Pulse uses one in 1 of 86. Test a 50/50 arm of Shorts titles with a clear take ("X is better than Y", "X was a mistake"), plus an occasional head-to-head Short. For long rankings, test "I ranked every X" against the plain template. Judge on comments per 1,000 views and 7-day views after about 20 each. Engine pick 2026-11-27 18:56 UK (codex-pulse-engine-20261127-1855): next eligible change is only a truthful stance-title split on Why Shorts, with no simultaneous head-to-head format or long-ranking change. Proposed STANCE_TITLE_SHARE=0.5 is not built or enabled. Reuse Packaging Lab and exclude other active title tests; no dedicated stance-title setting or experiment was found in the source/test search. At 20 per arm with 7-day readings, compare subscribers and comments per 1,000 views, with median views no lower. A comment lift alone is not a subscriber win. Not in progress: steps 3-5 skipped under the 99% usage limit.

Rechecked 2026-11-27 22:36 UK (codex-pulse-engine-20261127-2235): still a pick only, not in progress. Claude week 99% keeps this run to look, pick and log. The local factory already has RANKING_STANCE for rankings and Packaging Lab for title selection; reuse their checks and do not add a second ranking/title change. No dedicated Why stance-title split was found locally. Stage Git access and the live Mac are unavailable here, so confirm both before reserving or building this item. Fresh RSS lifetime views are not the 7-day arm data needed for a pass mark. Next checks: FACT_REPAIR/LONG_WEEKLY_AFTER_TARGET 28 Nov, parallax 29 Nov.

Rechecked 2026-11-28 02:51 UK (codex-pulse-engine-20261128-0249): no change, not in progress. Budget service still returns 99% with an 11-hour-old sample; apply the above-90% restriction conservatively. Why-only stance-title split remains the single next eligible pick, proposed STANCE_TITLE_SHARE=0.5 only. Direct source grep in C:/PulseFactory/factory confirms RANKING_STANCE and Packaging Lab; no STANCE_TITLE match. Stage Git and live settings remain unverified. No dedicated new setting or test was added. Use the 20-per-arm, 7-day subscriber/comment conversion pass mark above, not comment lift alone. RSS has no later upload than 27 Nov 17:16, so the owning chat should check the possible evening output gap before reserving a new growth test. FACT_REPAIR and LONG_WEEKLY_AFTER_TARGET await fresh proof on 28 Nov; SHORT_PARALLAX_SHARE is due 29 Nov. No live experiment verdict or rollback inferred.

Rechecked 2026-11-28 06:35 UK (codex-pulse-engine-20261128-0631): no change, not in progress. Budget service still reports 99% from 27 Nov 15:49 UTC; steps 1, 2 and 6 only. The single next pick remains this Why-only stance-title split, STANCE_TITLE_SHARE=0.5 proposed only. Canonical and scratchpad stage source/test searches both find RANKING_STANCE and no STANCE_TITLE; the branch identity and live settings remain unverified. Reuse Packaging Lab and exclude other active title tests before reserving the work. Keep the 20-per-arm, 7-day subscriber/comment conversion pass mark, with median views no lower. Fresh RSS failed (HTTP 503 after TLS failures); no new counts or missed-slot claim. FACT_REPAIR and LONG_WEEKLY_AFTER_TARGET due today remain unjudged without Mac evidence; parallax due 29 Nov. Existing subtitle work remains owned elsewhere.

Rechecked 2026-11-28 10:40 UK (codex-pulse-engine-20261128-1036): no change, not in progress. Budget service still reports 99% from 27 Nov 15:49 UTC, about 19 hours old; steps 1, 2 and 6 only. This Why-only stance-title split remains the single next pick, STANCE_TITLE_SHARE=0.5 proposed only. Canonical src/tests still contain RANKING_STANCE and Packaging Lab, no STANCE_TITLE. Stage Git ownership and Mac host-key verification block branch/live-setting checks; exclude active title tests before building. Keep the 20-per-arm, 7-day subscriber/comment pass mark with median views no lower. Public RSS now loads: live stream today at 08:23 UTC; latest listed non-live upload remains 27 Nov 17:16, so ask the owning runtime to check the possible evening gap first. FACT_REPAIR and LONG_WEEKLY_AFTER_TARGET need fresh proof today; parallax due 29 Nov. No experiment verdict or rollback inferred from lifetime views.


66. Pulse watch saveState: retry the state-live.json rename 3 times with a short wait when Windows returns EPERM or EBUSY, then exit 0 with a logged warning. 27 Nov 16:18: the first EPERM in all the watch's runs (a transient file lock) made the task report 0x1.


## Engine check, 2026-11-28 15:06 UK (codex-pulse-engine-20261128-1502)

No change, not in progress. Budget endpoint reports 99% from 27 Nov 15:49 UTC, now about 23 hours old; conservatively follow steps 1, 2 and 6. The single next eligible pick remains item 65 'Stance titles', a truthful Why-only STANCE_TITLE_SHARE=0.5 split. Canonical and scratchpad source/tests both contain RANKING_STANCE and no STANCE_TITLE; reuse Packaging Lab, verify stage identity and live settings, and exclude active title tests before building. Keep the 20-per-arm, 7-day subscriber/comment conversion pass mark with median views no lower; comments alone do not pass. No setting changed. Fresh RSS at 15:04 UTC lists two streams today, with no other upload listed since 27 Nov 17:16. The owning runtime should check the possible output gap before a growth test. Mac SSH host-key verification and orchestrator lock access remain blocked; no trust or permission workaround. FACT_REPAIR and LONG_WEEKLY_AFTER_TARGET due today await fresh evidence; parallax due tomorrow. Canonical Git status shows unrelated tracked deletions; leave them alone. Stage Git ownership is refused. Report commit/push awaits Git write access. Evidence: C:/Claude/analytics/pulse/engine_20261128_1502/report.md.


## Engine check, 2026-11-28 18:38 UK (codex-pulse-engine-20261128-1836)

No change, not in progress. The budget service still reports 99% from 27 Nov 15:49 UTC, now 26.79 hours old; steps 1, 2 and 6 only. The single next eligible pick remains item 65 'Stance titles', a truthful Why-only STANCE_TITLE_SHARE=0.5 split, proposed only. Reuse Packaging Lab and its clarity checks; RANKING_STANCE already covers rankings. Canonical and scratchpad source searches found no STANCE_TITLE setting, but Git ownership checks and live Mac settings remain unavailable. Exclude overlapping title tests before building. Pass mark: 20 Shorts per arm with 7-day readings, subscriber and comment conversion higher, median views no lower. Comment lift alone is insufficient.

Fresh RSS at 18:36 UTC now lists Bloons TD 6 at 16:30 (33 views). The previous 'no new non-live upload since 27 Nov 17:16' observation is superseded. Other planned slots and long-video output still require factory logs; do not infer a full recovery or a confirmed missed slot from RSS. FACT_REPAIR and LONG_WEEKLY_AFTER_TARGET remain due for review today, pending fresh repair/publish/comment and Friday selection/duplicate evidence. Parallax is due 29 Nov. No new experiment verdict or rollback without comparable post-change data. No build, settings change or deploy. Evidence: C:/Claude/analytics/pulse/engine_20261128_1836/report.md.


## Engine check, 2026-11-28 22:43 UK (codex-pulse-engine-20261128-2239)

No change and no work reserved: the budget service returns 99% from 27 Nov 15:49 UTC, now 30.88 hours old. Apply steps 1, 2 and 6. The single next eligible pick remains item 65 'Stance titles', a truthful Why-only STANCE_TITLE_SHARE=0.5 split. It is proposed only. Source checks still find RANKING_STANCE and Packaging Lab, with no STANCE_TITLE key. Confirm the loaded revision, live settings and active title tests before building, and reuse the existing packaging and clarity checks. Leave the ranking format outside this change. Pass mark remains 20 Shorts per arm with seven-day readings, subscriber and comment conversion higher, median views no lower. Comment lift alone does not pass.

New evidence changes the baseline caveat: today's 20:00 Short already uses a stance-style title, 'GTA 6 Doesnt Look Good? Keep Your $79.99'. The study's 1-of-86 figure covers 1-17 Nov and must not be presented as current. Check whether this comes from an existing live test before adding a new one. Public output continued with Resident Evil 4 Why at 22:25; RSS cannot establish factory health or missed slots. Both Mac SSH checks failed host-key verification, and orch status was denied its lock. FACT_REPAIR and LONG_WEEKLY_AFTER_TARGET remain unjudged without fresh repair/publish/comment and Friday selection/duplicate proof. Parallax is due 29 Nov. No experiment verdict or rollback inferred. Evidence: C:/Claude/analytics/pulse/engine_20261128_2239/report.md.


## Engine check, 2026-11-29 02:37 UK (codex-pulse-engine-20261129-0230)

No change and no work reserved. The budget endpoint still returns 99% from 27 Nov 15:49 UTC, 34.78 hours old. Apply steps 1, 2 and 6 conservatively. Single next eligible pick remains queue 65 Stance titles: truthful Why-only STANCE_TITLE_SHARE=0.5, proposed only, unbuilt and unreserved. Canonical and scratchpad src/tests contain RANKING_STANCE and PACKAGING_LAB, with no STANCE_TITLE key. Confirm live settings, loaded revision and overlapping title experiments before building; the GTA stance-style title is already public. Reuse Packaging Lab. Judge after 20 Why Shorts per arm with seven-day readings: subscriber and comment conversion higher, median views no lower; comments alone do not pass.

RSS checked 02:35 UTC: Resident Evil 4 Why 98 views, Bloons 216, Silksong 709, CoD4 1334, Halo Why 621; lifetime counts only. Compared with the 28 Nov 22:40 RSS sample, 0 new video IDs; 1 existing livestream publication timestamp changed. A shifted RSS timestamp is not a new upload or proof of a missed slot. The 1-of-86 stance-title baseline is historical (1-17 Nov). FACT_REPAIR and LONG_WEEKLY_AFTER_TARGET are overdue from 28 Nov and unjudged without fresh repair/publish/comment and Friday pick/duplicate records. SHORT_PARALLAX_SHARE is due today, 29 Nov, and needs matched retention and edge-fault evidence. TITLE_KEEP_WHOLE still passes the narrow File #3 public title spot check, with its full verdict due 4 Dec. No comparable post-change core readings, so no new verdict or inferred rollback. Mac health, last four-hour alerts, analytics, retention, missed stories and viewer comments unavailable: both SSH reads failed host-key verification. orch status denied leases.lock; canonical and scratchpad Git refused repository ownership. No trust or permissions changed. Evidence: C:/Claude/analytics/pulse/engine_20261129_0230/report.md.


## Engine check, 2026-11-29 06:42 UK (codex-pulse-engine-20261129-0640)

No change and no work reserved. The budget service returns 99% from 27 Nov 15:49 UTC, 38.86 hours old. Apply steps 1, 2 and 6 conservatively. Next proposal remains queue item 65 Stance titles: truthful Why-only STANCE_TITLE_SHARE=0.5, proposed only, unbuilt and unreserved. Existing RANKING_STANCE and Packaging Lab must be reused where applicable; confirm live settings and exclude overlapping title tests first. Pass mark: 20 Why Shorts per arm with seven-day readings, higher subscribers and comments per 1,000 views and median views no lower. Comments alone do not pass.

RSS at 06:40 UTC: Resident Evil 4 Why 130, Bloons 327, Silksong 739, CoD4 1338, Halo Why 623. Zero new IDs and no publication-time changes since 02:35 UTC; this is the normal overnight gap, not evidence of a missed daytime slot. The existing GTA stance-style title means the 1-of-86 title baseline (1-17 Nov) must not be treated as current. Mac health, four-hour alerts, analytics, retention, missed stories and viewer comments could not be verified: both SSH reads failed host-key verification. orch status was denied leases.lock; canonical and scratchpad Git refused ownership. No trust or permission workaround. FACT_REPAIR and LONG_WEEKLY_AFTER_TARGET remain overdue from 28 Nov; SHORT_PARALLAX_SHARE is due today. All await fresh Mac evidence. TITLE_KEEP_WHOLE passes only the File #3 public title spot check, full verdict due 4 Dec. No comparable post-change core data, so no new verdict or inferred rollback. Source searches in canonical and scratchpad src/tests find RANKING_STANCE and PACKAGING_LAB, no STANCE_TITLE key. Evidence: C:/Claude/analytics/pulse/engine_20261129_0640/report.md.


## Engine check, 2026-11-29 10:35 UK (codex-pulse-engine-20261129-1031)

No change and no work reserved. The budget service still returns 99% from 27 Nov 15:49 UTC, 42.74 hours old; apply steps 1, 2 and 6 conservatively. Next proposal remains queue 65 Stance titles: one truthful Why-only title split, STANCE_TITLE_SHARE=0.5 proposed only, unbuilt and unreserved. Confirm stage identity, the loaded revision and live title settings, then exclude overlapping title tests and reuse Packaging Lab. RANKING_STANCE already handles rankings. Judge at 20 Why Shorts per arm with seven-day readings: subscribers and comments per 1,000 views higher, median views no lower. Comments alone do not pass.

Fresh RSS at 10:33 UTC: Resident Evil 4 Why 214 views, Bloons 495, Silksong 766, CoD4 1341 and Halo Why 624. No new IDs or publication-time changes since 06:40 UTC; this overnight interval is not evidence of a missed daytime slot. The existing GTA stance-style title has 16 views and is already public. The 1-of-86 prevalence is historical (1-17 Nov), and these differently aged lifetime totals cannot validate or reject a stance-title split. Mac health, four-hour alerts, analytics, retention, missed stories and viewer comments could not be checked: both SSH reads failed host-key verification. The required orchestrator status command failed opening leases.lock, while factory and scratchpad Git status refused repository ownership. No trust or permission changes were attempted. FACT_REPAIR and LONG_WEEKLY_AFTER_TARGET remain overdue from 28 Nov, pending repair/publish/comment and Friday selection/duplicate records. SHORT_PARALLAX_SHARE is due today: compare at least 20 depth and 20 flat Shorts in matched formats, require average viewed up at least 3 points and a lower still-picture exit ratio, and inspect current edge faults. The queue records owner changes to parallax, so confirm the live configuration and ownership before any switch. TITLE_KEEP_WHOLE still keeps File #3 and its complete ending in the public RSS, a spot check only; full verdict 4 Dec. Fresh post-change core comparisons are unavailable. The recorded 26 Nov aggregate decline predates the newest changes and per-Short median views held, so it cannot establish a new 20% drop. No new verdict or rollback is inferred.

Evidence: C:/Claude/analytics/pulse/engine_20261129_1031/report.md.


## Engine check, 2026-11-29 14:41 UK (codex-pulse-engine-20261129-1436)

No change and no work reserved. The budget endpoint returns 99% from 27 Nov 15:49 UTC, 46.82 hours old. Apply steps 1, 2 and 6 conservatively. Queue 65 Stance titles remains the single next proposal: a truthful Why-only title split, STANCE_TITLE_SHARE=0.5 proposed only, unbuilt and unreserved. Reuse Packaging Lab; RANKING_STANCE already handles rankings. Confirm stage identity, loaded revision, live settings and overlapping title tests first. Judge at 20 Why Shorts per arm with seven-day readings: subscriber and comment conversion higher, median views no lower. Comments alone do not pass.

RSS at 14:38 UTC has one new ID since 10:33 UTC: GTA 3 and the Monster Experiment Before It, published 11:53:52 UTC, 36 views. No changed publication times. Resident Evil 4 Why 269, Bloons 596, Silksong 868, CoD4 1352 and Halo Why 624. Public lifetime counts do not prove subscriber conversion, factory health or complete slot/story coverage.

Mac health, the last four hours of alerts, analytics, retention, missed stories and viewer comments could not be verified: both SSH reads failed host-key verification. The required orchestrator status command was denied leases.lock; canonical and scratchpad Git refused repository ownership. No trust or permission workaround. Source searches in both factory src/tests trees find RANKING_STANCE and PACKAGING_LAB, with no STANCE_TITLE key. An absent key does not establish absent behaviour. The public GTA stance-style title already exists, so the study's 1-of-86 prevalence (1-17 Nov) is historical. Cached vidIQ is dated 19 Nov; local analytics 23 Nov; lessons and experiments 26 Nov. FACT_REPAIR and LONG_WEEKLY_AFTER_TARGET remain overdue from 28 Nov without fresh repair/publish/comment and Friday pick/duplicate records. SHORT_PARALLAX_SHARE is due today: at least 20 depth and 20 flat Shorts in matched formats, average viewed up at least 3 points, a lower still-picture exit ratio and current edge-fault proof. Confirm owner changes and live settings before any switch. TITLE_KEEP_WHOLE still keeps File #3 and its whole ending in the public RSS, a spot check only; full verdict 4 Dec. No comparable post-change core data, so no new experiment verdict or inferred rollback.

Evidence: C:/Claude/analytics/pulse/engine_20261129_1436/report.md.


## Engine check, 2026-11-29 18:55 UK (codex-pulse-engine-20261129-1851)

No change and no work reserved. no change: the read-only budget endpoint returns Claude week 99%, sampled 27 Nov 15:49 UTC (51.07 hours old), reset 2 Dec 11:00 UTC. Conservatively steps 1, 2 and 6 only. No pending deploy. Single next proposal remains the numbered queue item 65 Stance titles: truthful Why-only STANCE_TITLE_SHARE=0.5, proposed only, unbuilt and unreserved. Reuse Packaging Lab; RANKING_STANCE already covers rankings. Both source/test trees contain those tools and no STANCE_TITLE key. Confirm stage identity, loaded revision, live settings and overlapping title tests before building. Judge after 20 Why Shorts per arm with seven-day readings: subscribers and comments per 1,000 views higher, median views no lower. Comments alone do not pass.

RSS at 18:53 UTC has three new IDs since 14:38 UTC: Metal Gear Ranked by Stealth Worst to Best (18:00, 1 view), GTA 6 Won't Let You Do These 10 GTA 5 Things (Full List) (17:00, 1) and GTA 6 How Long to Download (15:00, 52). No changed publication times. Resident Evil 4 Why is now 300, Bloons 876, Silksong 906 and GTA 3 54. Lifetime views cannot establish subscriber conversion, complete slot coverage or factory health.

Mac health, four-hour alerts, analytics, retention, missed stories and viewer comments unavailable because both SSH reads failed host-key verification. orch status denied leases.lock; canonical and scratchpad Git refused repository ownership. No trust or permission workaround. The existing GTA stance-style headline means the study's 1-of-86 prevalence (1-17 Nov) is historical. An absent setting name does not establish absent behaviour. The learning ledger still has three running tests, due 2, 3 and 9 Dec. FACT_REPAIR and LONG_WEEKLY_AFTER_TARGET remain overdue from 28 Nov without fresh repair/publish/comment and Friday selection/duplicate records. SHORT_PARALLAX_SHARE is due today: compare at least 20 depth and 20 flat Shorts in matched formats, require average viewed up at least 3 points and a lower still-picture exit ratio, and inspect current edge faults. Confirm the owner's later parallax changes and live settings before any switch. TITLE_KEEP_WHOLE passes only the File #3 public title spot check; full verdict due 4 Dec. No comparable post-change core readings, so no new verdict or inferred rollback.

Evidence: C:/Claude/analytics/pulse/engine_20261129_1851/report.md.


## Engine check, 2026-11-29 22:38 UK (codex-pulse-engine-20261129-2235)

No change and no work reserved. Claude budget remains 99% from 27 Nov 15:49 UTC (54.80 hours old); follow steps 1, 2 and 6 conservatively. Queue item 65 Stance titles remains the one proposal: a truthful Why-only title split, STANCE_TITLE_SHARE=0.5 proposed only, unbuilt and unreserved. Reuse Packaging Lab; RANKING_STANCE already covers rankings. Canonical and scratchpad source/tests contain those tools and no STANCE_TITLE key, which does not establish absent behaviour. Verify branch identity, loaded revision, live title settings, test capacity and overlap before building. Judge at 20 Why Shorts per arm with seven-day readings: subscribers and comments per 1,000 views higher, median views no lower. Comments alone do not pass.

RSS at 22:36 UTC adds one ID since 18:53 UTC: GTA VI File #6: What Do GTA 6's Weather and 170 Species Add? (19:14:36 UTC, 9 lifetime views). No changed publication times. Resident Evil 4 Why 334 views, Bloons 942, Silksong 962 and GTA 3 66. Public lifetime counts do not measure subscriber conversion, complete slot coverage, retention or factory health.

Mac health, four-hour alerts, analytics, retention, missed stories and viewer comments could not be verified because SSH host verification failed. orch status was denied leases.lock; canonical and scratchpad Git refused repository ownership. No trust or permission workaround. Cached vidIQ is dated 19 Nov; lessons and experiments are dated 26 Nov. Three learning tests remain running, due 2, 3 and 9 Dec. Existing moving-opening and subtitle work keeps its owners. FACT_REPAIR and LONG_WEEKLY_AFTER_TARGET remain overdue from 28 Nov without fresh repair/publish/comment and Friday selection/duplicate records. SHORT_PARALLAX_SHARE is due today: at least 20 depth and 20 flat Shorts in matched formats, average viewed up at least 3 points, lower still-picture exit ratio and current edge-fault proof. Reconcile later owner parallax changes and QA_FLATTEN_DEPTH before a switch. TITLE_KEEP_WHOLE passes only the File #3 public-title spot check; full judgement is due 4 Dec. No comparable post-change core data, so no new verdict or inferred rollback.

Evidence: C:/Claude/analytics/pulse/engine_20261129_2235/report.md.


## Engine check, 2026-11-30 02:54 UK (codex-pulse-engine-20261130-0250)

No change and no work reserved. The budget endpoint still returns 99% from 27 Nov 15:49 UTC, 59.05 hours old. Apply steps 1, 2 and 6 conservatively. Single next proposal remains queue 65 Stance titles: truthful Why-only STANCE_TITLE_SHARE=0.5 (proposed, unbuilt, unreserved). Both source/test trees contain RANKING_STANCE and Packaging Lab, with no STANCE_TITLE key. An absent key does not prove absent behaviour. Confirm live settings, loaded revision, stage branch and title-test overlap, then reuse the existing tools. Judge after 20 Why Shorts per arm with seven-day readings: subscribers and comments per 1,000 views higher, median views no lower. A comment lift alone does not pass.

RSS at 02:52 UTC: File #6 18 views, Metal Gear ranking 4, GTA full list 4, download guide 57, GTA 3 70, Resident Evil 4 Why 372, Bloons 981 and Silksong 974. No new IDs or changed publication times since 29 Nov 22:36 UTC. This overnight gap is not proof of a missed slot; lifetime views cannot measure subscriber conversion or retention.

Mac health, four-hour alerts, analytics, retention, missed stories and viewer comments unavailable because SSH host verification failed. orch status denied leases.lock; canonical and scratchpad Git refused repository ownership. No trust or permission changes. Cached vidIQ is dated 19 Nov; local analytics 23 Nov; lessons and experiments 26 Nov. Three learning tests remain running, due 2, 3 and 9 Dec. Moving-opening and subtitle work keeps its owners. FACT_REPAIR and LONG_WEEKLY_AFTER_TARGET remain overdue from 28 Nov; SHORT_PARALLAX_SHARE is now overdue from 29 Nov. They need fresh repair/publish/comment, Friday-pick/duplicate and matched depth/flat retention plus edge-fault evidence respectively. Reconcile owner parallax settings and QA_FLATTEN_DEPTH before switching. TITLE_KEEP_WHOLE retains File #3 and its full ending in RSS, a spot check only; full verdict due 4 Dec. No comparable post-change core data, so no new verdict or inferred rollback.

Evidence: C:/Claude/analytics/pulse/engine_20261130_0250/report.md.


## Engine check, 2026-11-30 06:37 UK (codex-pulse-engine-20261130-0634)

No change and no work reserved. no change: the read-only budget endpoint returns Claude week 99%, sampled 27 Nov 15:49 UTC (62.78 hours old), reset 2 Dec 11:00 UTC. This is a fresh fetch of a dated sample; conservatively steps 1, 2 and 6 only. No pending deploy. Single next proposal remains queue 65 Stance titles: truthful Why-only STANCE_TITLE_SHARE=0.5 (proposed, unbuilt and unreserved). Both source/test trees contain RANKING_STANCE and Packaging Lab, with no STANCE_TITLE key. An absent key does not prove absent behaviour. Confirm live settings, loaded revision, stage branch, title-test overlap and test capacity, then reuse the existing tools. Judge after 20 Why Shorts per arm with seven-day readings: subscribers and comments per 1,000 views higher, median views no lower. A comment lift alone does not pass.

RSS at 06:35 UTC: File #6 20 views, Metal Gear ranking 31, GTA full list 6, download guide 60, GTA 3 75, Resident Evil 4 Why 416, Bloons 1023 and Silksong 976. No new IDs or changed publication times since 02:52 UTC. The overnight gap is not proof of a missed slot. Lifetime views cannot measure subscriber conversion or retention.

Mac health, four-hour alerts, analytics, retention, missed stories and viewer comments unavailable because SSH host verification failed. orch status denied leases.lock; canonical and scratchpad Git refused repository ownership. No trust or permission changes. Cached vidIQ is dated 19 Nov; local analytics 23 Nov; lessons and experiments 26 Nov. Three learning tests remain running, due 2, 3 and 9 Dec. Moving-opening and subtitle work keeps its owners. No build, tests, typecheck, reviewer, render, merge gate, deploy, paid/vidIQ call or live setting change. FACT_REPAIR and LONG_WEEKLY_AFTER_TARGET remain overdue from 28 Nov; SHORT_PARALLAX_SHARE remains overdue from 29 Nov. They need fresh repair/publish/comment, Friday-pick/duplicate and matched depth/flat retention plus edge-fault evidence respectively. Reconcile owner parallax settings and QA_FLATTEN_DEPTH before switching. TITLE_KEEP_WHOLE retains File #3 and its full ending in RSS, a spot check only; full verdict due 4 Dec. No comparable post-change core data, so no new verdict or inferred rollback.

Evidence: C:/Claude/analytics/pulse/engine_20261130_0634/report.md.


## Engine check, 2026-11-30 10:43 UK (codex-pulse-engine-20261130-1039)

No change and no work reserved. Budget service returns 99% from 27 Nov 15:49 UTC, 66.87 hours old; conservatively steps 1, 2 and 6 only. The single next proposal remains numbered item 65 Stance titles: a truthful Why-only title split, STANCE_TITLE_SHARE=0.5 proposed only, unbuilt and unreserved. Reuse Packaging Lab and its clarity checks; RANKING_STANCE already covers rankings. Both source/test trees contain these features and no STANCE_TITLE key. Confirm stage identity, loaded revision, live settings, current title prevalence, overlap and test capacity before building. The existing GTA $79.99 stance-style title means the study's 1-of-86 prevalence is historical (1-17 Nov). Judge after 20 Why Shorts per arm with seven-day readings: higher subscribers and comments per 1,000 views, median views no lower. Comments alone do not pass.

Fresh RSS at 10:41 UTC: Resident Evil 4 Why 462 views, Bloons 1,038, GTA 3 79, Metal Gear ranking 37 and File #6 20. No new IDs or changed publication times since 06:35 UTC. Lifetime views do not measure conversion or retention. Mac SSH host verification, orchestrator lock access and factory/stage Git ownership still block current runtime checks. Existing moving-opening, subtitle and PC GPU service recovery work keeps its owners. FACT_REPAIR and LONG_WEEKLY_AFTER_TARGET are overdue from 28 Nov; SHORT_PARALLAX_SHARE from 29 Nov. All await fresh Mac proof; reconcile owner depth settings and QA_FLATTEN_DEPTH before switching. TITLE_KEEP_WHOLE passes only the narrow #3/#6 public-title check, full verdict 4 Dec. No new experiment verdict or rollback without comparable post-change data. Evidence: C:/Claude/analytics/pulse/engine_20261130_1039/report.md.


## 67. Automatic title rescue must keep the video's verified claim (engine pick, 2 Dec 2026)

Status: proposed only, unbuilt and unreserved. This takes priority over the unstarted item 65 Stance titles. Do not start a second title experiment while the existing rescue systems can rewrite its arms.

Evidence: canonical factory/src/analytics/packagingRescue.ts:71-91 generates three title variants from only a base title and game name. The urgent_proof variant adds a testing or live-testing claim without taking a script, capture or test receipt as input. Lines 228 onwards can apply it to a low-velocity published episode. factory/src/server.ts:3402-3413 schedules this every four hours under AUTO_PACKAGING_RESCUE. The 1 Dec studio hand-off records that switch as enabled; SSH is blocked, so the loaded revision, live setting, successful job execution and any affected public title are unverified. The RSS sample has no changed titles among IDs shared with 30 Nov; that is not a full rescue audit.

One proposed change: guard this existing rescue path so a replacement title adds no factual assertion absent from the verified episode and keeps protected series identifiers. Reuse the existing title and clarity checks. Keep it behind a setting; AUTO_PACKAGING_RESCUE already gates application. Any new factual-guard setting remains proposed, not present or enabled. Do not build another rescue system or change rankings, footage or covers in the same run. Review the existing packaging/rescueLoop.ts and Packaging Lab for overlap, without assuming that either is factual proof.

Proof and judgement: replay variants against real saved scripts, including a Why history video with no hands-on test and an actual owner test. Require zero unsupported testing/live claims, unchanged protected series identifiers, correct setting-off behaviour and no additional YouTube writes. Typecheck, full tests and independent code review are still required before merge-gate shipping. After shipping, audit all applied rescues for seven days and compare seven-day subscriber conversion and median views with comparable unmodified episodes; no growth claim from public lifetime counts. The usage restriction prevented this build and replay today.

### Run check, 2026-12-02 06:45 UK (codex-pulse-engine-20261202-0641)

Budget service: 99%, underlying sample 27 Nov 15:49 UTC, 110.9 hours old, reset today at 11:00 UTC. Applied steps 1, 2 and 6 conservatively. No pending deploy. Canonical and staging source both contain RANKING_STANCE and Packaging Lab; AUTO_PACKAGING_RESCUE was found only in canonical src/tests. Source trees differ, and Git refused ownership, so branch identities remain unverified. Existing moving-opening and subtitle work keeps its owners.

Public RSS at 06:43 UTC contains three new IDs since 30 Nov 10:41: the Monster Hunter Why video and two live archives. Only one new non-live-labelled title appears in that interval. This is an output-coverage warning for the owning runtime to reconcile with the slot plan, rather than proof of a failed slot or a missed story. Mac health, alerts, analytics, retention and comments could not be checked because SSH host-key verification failed. No live setting changed. Instagram e2 needs its verdict today; current data is unavailable. Other overdue verdicts and the drop rule remain unverified. Report: C:/Claude/analytics/pulse/engine_20261202_0641/report.md.


### Run check, 2026-12-02 11:10 UK (codex-pulse-engine-20261202-1105)

Item 67 remains the one proposed change, unbuilt and unreserved. The previous usage hold has cleared: the read-only budget endpoint returned 0% at 11:07 UTC, from a 11:02:52 sample after today's reset. Do not carry forward the old 99% reading as current. The required canonical and scratchpad Git status checks still refuse repository ownership, both requested worktree locations are outside the writable roots and SSH fails host-key verification. No pending deploy. Build and ship steps are skipped under the task's sandbox rule; no ownership, trust, ACL or live-setting changes were made.

Canonical source still generates a testing/live-testing claim using only a title and game name, and the four-hour job can apply its variants under AUTO_PACKAGING_RESCUE. Existing wave8-empire tests and another rescue loop already cover title generation; extend the existing path rather than add a retitler. Stage source differs and its branch identity could not be verified. A dedicated factual guard remains proposed only. Before building, confirm loaded revision, existing factual checks and live settings. Replay real saved scripts and require zero unsupported claims, retained series identifiers, correct setting-off behaviour and no extra YouTube writes, followed by the required full checks, review and merge gate. Audit seven days of applied rescues after shipping.

Fresh RSS 11:07 UTC has no new IDs, title edits or publication-time changes since 06:43 UTC. Monster Hunter Why 42 views, Metal Gear ranking 577, Resident Evil 4 Why 650 and Bloons 1,096 are lifetime counts, not experiment results. Current health, four-hour alerts, retention, subscriber data, missed-story records and viewer comments remain unverified. The public health fallback returned 404, which does not establish worker health. Instagram e2 is due today but lacks current readings; do not start Pip on a calendar date alone. Other overdue verdicts and the core-drop rule still need fresh comparable data. Existing moving-opening, subtitle and service-recovery work keeps its owners. Evidence: C:/Claude/analytics/pulse/engine_20261202_1105/report.md.

- (2 Dec, high) Liam voice reliability for long videos: (1) merge and deploy claude/liam-timeout; (2) lan_relay.py relays Mac vision to the GPU "without a lease" while Liam holds its gpu lease, so both share the 4090 (Liam ran at 2 s per step and once ran out of memory). Vision should wait or give way while Liam is up. lan_relay.py is in C:Claudeorchestrator, so this goes to the Master orchestrator chat; (3) Liam waits only 2 min for a GPU turn and the factory retries every 20 min, so overnight Lore Lodge narration starved every long video. Consider a longer wait, or keeping Liam warm while a long video is voicing.
## Frontier check 2 Dec 2026

From the weekly frontier check (report: `reports/frontier/Frontier check 2026-12-02.md`). Blind marks, drift-corrected: Pulse 3.1 against 4.5 for the same 10 human breakouts (last week 3.2 against 4.3); 0 of 22 Shorts at 7.5. Each proposal below starts off and is split 50/50.

## 68. One-incident gaming stories in place of GTA 6 news Shorts (frontier check 2 Dec)

**Why:** this week's GTA Shorts have a median of 29 views (10 Shorts); the rest have 630 (11). Since 18 Nov it is 86 (27) against 422 (20), at equal average viewed (54%). GTA Shorts also mark lower (2.4 against 3.7). PatchedOut (15,300 subscribers, a synthetic voice and avatar in the 18 Nov study, so a close match to Pulse) has a median of 739,000 views on its last 30 uploads, 19 to 28 s long, most of them one odd incident ("The Time Gamers Turned On Gabe Newell", "Gabe Newell Hired Them For Their Homework") across Valve, TF2, Halo and GTA. Its titles and lengths come from the Data API; no transcripts this week. This is not item 52 (player's-eye) or 65 (stance): it is choice of story. Item 47's gate only removes non-stories; it does not supply these.

**Build:** `STORY_INCIDENT_SHARE` (off by default; 0.5 by news slot). On arm B, a slot whose pick is GTA 6 news takes instead one true, sourced incident from gaming history or this week: a named person or studio, what they did, the twist, 60 to 75 spoken words, the twist held to the last third, no advice and no purchase verdict. Skip the swap when GTA 6 news is breaking or rests on the owner's own footage. Start only after STORY_PREMISE_GATE is judged (10 Dec or 20 a side), because both change news-slot choice.

**Measure:** median 7-day views at least 2 times arm A, engaged rate no lower; 20 Shorts a side. Report subscribers per 1,000 views.

## 69. A writer floor: Codex fallback scripts do not publish as written (frontier check 2 Dec)

**Why:** 10 of 22 Shorts were written by the Codex fallback (intended writer Claude). Blind: Codex 2.2 overall, 2.5 sounds human, 0 of 10 predicted to finish. Claude 3.7 (5 Shorts). Room-written 4.3, 4.6 human, 2 of 5 finish. Confound: 7 of the 10 Codex Shorts are GTA and none of the room's are, so part of the gap is the story. The room led last week too (4.65 against 2.87). `SCRIPT_ROOM=off` and `SCRIPT_DESK=off` on the Mac mini since 30 Nov at the latest, so the room test stopped short of 20 a side. Claude's week reset at 11:00 on 2 Dec.

**Build:** `WRITER_FLOOR_SHARE` (off by default; 0.5 by episode). On arm B, when Claude refuses, a non-urgent Short waits for Claude up to its slot. If it must be written by Codex it gets one edit and then one judging by the existing desk judge; under 4 overall it is dropped and the next candidate takes the slot (one judging per version, no re-rolls). Breaking stories are exempt. Finishing the room test needs no build: the Pulse chat decides whether SCRIPT_ROOM=on at 0.5 can resume now the week has reset. Do not run both at once.

**Measure:** blind overall at least 1.0 higher in arm B at a frontier sitting, average viewed no lower and Shorts published a day no more than 10% lower; 20 Shorts a side, compared within GTA and non-GTA.

## 70. Long-video thumbnails and titles must say what you get (frontier check 2 Dec)

**Why:** blind click test: the Metal Gear ranking came 5th of 6 and the GTA 6 guide 6th of 6, behind all five GameSight entries. "NO SPOILERS" alone says nothing about the content; "TOO SHORT TO MATTER?" does not say ranking. The GTA guide read 7 views at 6% average viewed. GameSight names one action or a number, with the logo and an arrow. Item 58 holds the pattern; this is the gate.

**Build:** `LONG_THUMB_CLAIM` (off by default; 0.5 by long video), reusing the existing packaging panel record rather than adding a panel. On arm B the thumbnail's 2 to 4 words must name the thing, number or action in the title, with one large subject or the game logo, from the owner's stream frames or official art. The panel ranks it blind against five recent rivals on the topic (GameSight included for GTA). Outside the top 3 it gets one rebuild, judged once as a new version, and the better-ranked one publishes.

**Measure:** blind rank 3rd or better on 70% of arm B and 7-day views 1.5 times arm A; at least 8 long videos a side (20 would take months).

## 71. Merge gate: a staging folder that cannot be wiped, and stage kept level with live (fix session 2 Dec 2026)

**Why:** on 2 Dec thousands of tracked files vanished (deletions only) from both scratchpad stage worktrees, so the gate refused every branch from 12:29 (claude/doc-dateline-opener stuck at "merging"). The default stage (scratchpad\stage) is on claude/subtitle-wide, not claude/stage. Separately, "Wave 14-17" commits went straight onto claude/epic-pasteur-7s143q, leaving claude/stage behind live until a gate merge brought them in (7b1fa933d), and Wave 15 broke tests/safetransform.test.ts (fixed in claude/why-length-qa).

**Build:** move the gate's default stage to a non-temp path (for example D:\pulse-data\stage, claude/stage, node_modules junction), or have the gate restore deleted-only files itself when the worktree is otherwise clean. Until then run the gate with MERGE_GATE_STAGE set to scratchpad\stage-engine (restored and clean on 2 Dec). Find what deleted the files (scratchpad clean-up or a half-failed `git worktree remove --force`: the gate's own throwaway worktree was left half-deleted by "Permission denied" on 2 Dec). Add a check to the hourly watch: claude/stage must contain the live branch's HEAD.

## 72. Merge gate: cap parallel tests by default (Master orchestrator, 2 Dec 2026)

**Why:** 7c103ce26 (30 Nov) took the gate's test cap off ("restore full test parallelism"), so a gate run on 2 Dec 14:28 used about 15 workers and 4 GB beside an Orryy p100 render, with 0.3 to 1.3 GB of RAM free. Until it is fixed, every session sets `MERGE_GATE_CONCURRENCY=4` (or lower) on a gate run and starts no gate during an Orryy render unless it fixes a live fault.

**Build:** in src/tools/merge-gate.ts default `--test-concurrency` to 4 (env still overrides). Decide with the Master orchestrator how the gate takes a turn: wrapped at p20 it can wait behind a render for most of a day, which would hold live fixes. GitHub CI has been shut down mid-test on every opened run since 30 Nov, always around the gameplay clip tests: try a lower concurrency in `npm test` there too (memory is the suspect, not proven).

**Measure:** a gate run's test workers stay at 4 or fewer and one CI run completes.

**Agreed with the Master orchestrator, 2 Dec (replaces the open question in 72's Build):** default concurrency 4, or 2 while an Orryy render lease is running or free RAM is under 3 GB; below-normal process priority; one gate at a time across all Pulse sessions (a lock that a dead process cannot hold). At that size a gate needs no lease. Routine merges wait for the Orryy render to end; live-fault fixes go straight away at 2. Until it is built, set `MERGE_GATE_CONCURRENCY=2` for a live-fault gate during a render. Test: each rule (render, low RAM, override, stale lock).

## 73. Long videos wait for a narrator without failing (fix session 2 Dec 2026)

When ElevenLabs is held back (balance below the job plus reserve; resets 4 Dec) and the PC's Liam can't get a GPU turn, the voice step fails, retries three times and the episode ends as failed, raising alerts every 20 minutes. On 1-2 Dec six long episodes failed that way (ep_20261201_282a9e26, ep_20261202_7852f32f, _62a91a28, _cef89f91, _98565933 and others) while an Orryy AE render held the PC for about 17 hours (RAM is the limit; the Master orchestrator says no sharing, no forcing, no higher priority). Build: on "no gpu turn" or "local voice server is not running" with ElevenLabs short, park the episode in a waiting-for-narrator state that keeps its script and pictures, re-checks every 30 minutes without counting an attempt and without an alert, and is told the PC queue's forecast (orch status) so the plan can move the slot. Optional, with the Master orchestrator: the relay's Liam lease keeps its place in the queue rather than giving up after 2 minutes (lan_relay.py LIAM_LEASE_WAIT_S, orchestrator-owned). The 5-minute fetch limit that killed cold starts was fixed separately (claude/liam-timeout, merged 2 Dec).

## Added 2 Dec 2026, 16:45 UTC (Pulse Gaming News chat)

73. A failed narration check voices the whole long video again. On 2 Dec one name ("Zeekerss" heard as "Zeke has") re-voiced all 8 takes of ep_20261202_8148516d: about 13,700 ElevenLabs characters twice, 40,454 down to 11,631. Build: re-voice only the take holding the fault; and for a name a studio or person coined, try a say-as before any re-voice. Test: a fault in take 6 of 8 voices one take.
74. The long lane picks a documentary when no narrator can voice it. Cyberpunk 2077 was picked again at 16:42 (ep_20261202_c59c3b05) after ep_20261202_98565933 failed three times on the same block (ElevenLabs short, PC voice off). Build: no doc pick while ElevenLabs cannot cover it and the PC voice has no GPU turn before the slot; retry the scripted one instead of writing another. Test both.
75. With YouTube fetching down, a story is written before anyone asks if it has pictures. Pokemon TCG Pocket (ep_20261202_dc2e267f) was fully written, then dropped as 100% empty panel. Build: while signed-in fetching is off, the picker checks store and local footage first and passes over games with none. Test.
76. The source chip (claude/source-chip-fit): reviewed, committed locally 7e8dabf3c, push blocked by the force-push hook (asked Martin). Not live.
77. ELEVENLABS_RESERVE=1500 on the Mac until the 4 Dec 02:04 UTC reset (overage is off on the account: allowed_to_extend false, limit 0). REMOVE the line after the reset (backup .env.bak-20261202-reserve; default 10000).
78. Pulse browser jobs are pinned to the PC's Brave (Which browser line in six SKILL.md files): two runs on 2 Dec got Not found from the routine pages, most likely through the Mac's browser. Check: the 20:32 abtest run sets up its waiting test.
79. A failed shot-review call must not re-render a Short (claude/shot-review-reask, D:\pulse-data\scratch\reask-wt): five cases on 1 and 2 Dec, each one batch whose call failed (Codex timeout at 285 s, then the fallback's connection dropped). Fix: unscored shots asked about once more at the end. In review 2 Dec. Not live.
80. A documentary chapter is dropped over one uncuttable line. The Cyberpunk doc (ep_20261202_c59c3b05) lost "E3 2018 Crowns It Early" over "you couldn't buy this game", because the next sentence starts "But not everyone watching that trailer was clapping." Build: before dropping, one rewrite of just the disputed sentence and the one leaning on it, fact-checked again. Also check whether viewer-addressed remarks ("you couldn't buy this game", "if you owned a PS4...") should be disputed at all. Tests keep the "It/The game/Two years later" refusals.
81. Own footage goes out of reach when a recording is archived (found 2 Dec). src/vodindex/serve.ts cuts clips only from a file still on D:, and remote.ts drops the copies of recordings the PC no longer serves, so streams moved to the Mac's USB drive after 10 days can't be used in videos. Build: for an archived recording, cut the clip on the Mac over ssh (the archiver already uses ssh) and fetch it, with a time limit because that drive hangs. Check first how many indexed moments are out of reach today. Then VOD_KEEP_DAYS can come down to spare D:.
82. Mac disk 24 GB free on 2 Dec (40 GB line); no local snapshots to thin. Episodes folder 30 GB: check what published episodes still need on disk.
(79 and 81, 2 Dec 19:20: both built and reviewed, not live. claude/shot-review-reask e026f5cb0 gates first, then claude/vod-archive-clips. After 81 deploys, restart the PC's game library server and check /vod/list gives 21 or more and the first Short's scoring time.)
83. Demand: the search lookup works but is rationed to 8 new topics a Pacific day, so later picks use old readings. Doom's 18-day-old figure is 0 views, which is the old page read failing, not real demand. Build: a stale reading of 0 counts as unknown (src/discovery/searchdemand.ts demandFor). Check whether DEMAND_API_PER_DAY can rise within the search quota.
84. While an Orryy render holds the PC, the local picture screen is off for hours (5 to 7 h on 2 Dec). Shorts then render with gore, trailer lettering, cut-off subtitles or the wrong game and fail the final review: 8e887367, 417aac5d, 82dcb184 and 515082a3 on 2 Dec. Build: when the relay is down, screen each Short's chosen clips with one contact sheet through Codex before rendering.
85. Documentary picker wrote Cyberpunk twice on 2 Dec with no narrator either time (98565933, then c59c3b05, 3 failed voice attempts, 8,879 ElevenLabs characters left). See item 74. c59c3b05 lost chapters 2 and 7 (E3 2018, Netflix); keep one Cyberpunk film only, read it whole before voicing, and check the description and title still match what is left.
86. The 20:32 A/B run on 2 Dec did nothing: src/tools/studio-gate.ts got "fetch failed" from http://pulse-mac.local:8081 once and gave up, while the factory was up (it logged right through) and the page answered 200 at 20:48. The PC-to-Mac link drops now and then. Build: page() tries a network failure again, three times over a minute, staying inside the task's two-minute command limit. One test is waiting (next run 11:21 on 3 Dec). Item 78's browser pin is still unproven: the run stopped before the browser.
(2 Dec 22:20: claude/batch-2dec merged into stage 17f86a4de, suite 3896/0; items 76, 79, 81 in it plus the black-panel fix and sponsor pages off. PC footage server restarted 22:17: 21 recordings served. Mac deploy waits for the co-op long build, then retries every 5 min. AUTO_LOCALIZE, AUTO_OPTIMIZE_LIVE_ARCHIVES, AUTO_PACKAGING_RESCUE and AUTO_UPLOAD_MEGA_COMPILATIONS set to false and SCRIPT_ROOM to on in the Mac's .env, from the next restart; backup .env.bak-20261202-switches.)
87. The small "SOURCE:" line under the Pulse mark cuts a name with "..." ("WINDO...") when the source list is long (seen in the 2 Dec still). Use the same whole-name rule as the chip.
(2 Dec 22:30: item 74/85 built as claude/narrator-wait 84fd5965c, reviewed, gate queued. Codex: 370 calls and 11.2 h on 2 Dec, 29% of the week in a day; doc.check, doc.chapter, doc.shots and their failures were 5.7 h. Follow-ups: waiting when the PC voice is lost mid-narration; the hands-off watch's 10 h "stuck" fault for a waiting video; item 84 must not add Codex calls until the week is on pace. The four long episodes from 1-2 Dec plus c59c3b05 and 98565933 are already "failed" and won't wait by themselves: revive one Cyberpunk and the others through the retry route once Liam has a turn.)
88. Stream tagging (v2946457066) timed out at 22:15 on 2 Dec after 120 minutes in the orchestrator's queue, and the 17:16 try the same way; the task tries again every three hours (23:15 next) and loses its place each time on render days. Build: a longer wait for the tag turn (the run lock already stops a second copy).
(2 Dec 23:58: item 75 again: Pokemon TCG Pocket picked as breaking at 22:34 (ep_20261202_9dd7160d), no footage of any kind, 23:30 slot empty. Item 78 proven: the 23:46 related run used the PC's Brave. Item 86 again: the Mac's library sync got no answer from 10.77.0.1:8793 at 22:44; three tries at 23:58 all answered, so one retry is enough there too. Co-op 8148516d: nine 3D podium clips at about 14 minutes each before its render (one data scene timed out at 1200 s); the deploy waits on that.)
89. Related-video task: all 15 waiting items are now "clear" (reason "funnel test: not cut from a long video"), which its task file has no step for, so it changes nothing and will repeat. Find which change added them and whether clearing live Related links was wanted, before any run clears one. Step B3b also says nothing about empty lists.
90. 3D podium clips took about 14 minutes each on the Mac for one long video (two hours in all): check BLENDER_CAP_MINUTES (15) is per video or per clip.

91. (3 Dec, 03:50) **Pre-render check swapped in other games' clips.** Cause proven: no chapter on a clip in the plan, the full clip list numbered instead of the render's filtered one, graphics replaced as if empty. Off on the Mac since 03:49 (`PRE_RENDER_GATE=false`, backup `.env.bak-20261203-prerender`); fix on `claude/prerender-swaps`, in review. Switch back on after the co-op ranking (ep_20261202_8148516d) is through.
92. (3 Dec) **A second failed release check rejects a long video outright** (src/qa/releaseGate.ts, unattended). The co-op ranking's only recut went on swaps caused by 91. A film rejected there has only the rewrite route back: add a retry that keeps its script and voice and gathers media again.
93. (3 Dec) **Release repair drops good clips.** It excludes every file scored under 2, so a clip shown in the wrong chapter is lost to its own chapter too.
94. (3 Dec) **The localise job still makes about four Claude calls a pass with AUTO_LOCALIZE=false.** Skip them when nothing can be applied.
95. (3 Dec) **In-game reconstructions may play the wrong clip.** A recon filler stores an index into the full `assets.clips` (src/render/fillerplan.ts ReconFillerData), but Long.tsx plays `props.clips[d.clip]`, the filtered list, and dropped media renumber both. Store the clip's file and look it up by file (pipeline.ts fillerAt, longplan.ts spend, Long.tsx 2741 and 4456). Found by the code-reviewer on item 91; not traced further.
96. (3 Dec, 05:50) **No long video could pass the release check since 29 Nov 22:04** (commit c2965c811: unattended = no shot at 0, no shot at 1; best film ever 0.3%). Nothing long published after Metal Gear and the GTA 5 list on 29 Nov. Recuts also dropped generic clips, leaving blank cards (co-op: 8.3% wrong became 11.2%). Fix on `claude/release-gate-limits` (3% wrong, 10% generic, wrong clips only, two recuts, `/admin/retry?recut=1`).
97. (3 Dec) **A ranking's closing take shows other games under the winner's "OUR PICK" banner** (co-op 13:50 It Takes Two, 14:00 Borderlands 2 over "Deep Rock Galactic"). The take should use the winner's media, or the game the line names with no banner.
98. (3 Dec) **Co-op: a medieval dungeon clip labelled Deep Rock Galactic** (13:00-13:25, 13:45). Find which source it came from and why it matched.
99. (3 Dec) **Co-op: blank "CO-OP GAMES TO PLAY WITH FRIENDS" cards** at 2:40, 3:00, 3:10, 5:35, 6:50, 10:45, 13:15, some for 5 s or more.

(3 Dec 06:31: items 91, 93, 95 and 96 live on the Mac (8e8e8694c; suite 3,923/0). 92 done: `POST /admin/retry?id=..&recut=1[&slot=ISO]`. Co-op ranking brought back for 19:00 today. PRE_RENDER_GATE stays false until it is through.)
100. (3 Dec) QA's dropOffending applies plan indexes (the render's filtered list) to assets.clips (src/qa/retry.ts 183): translate by file. Same fault class as 91 and 95.

101. (3 Dec, daily review) Candidates not started: breaking stories with no pictures (Pokemon TCG Pocket twice, Blade/Arkane, Iron Man on 1-2 Dec: big stories missed for want of media) need an article-picture or card route before they are picked; packaging-rescue-4h has never run (columns that do not exist), remove it with 67; "The Why" tag on a Short that answers "not confirmed".
101. (3 Dec) **Long rankings keep being written while several wait for a voice** (Half-Life, Monster Hunter, then Persona picked on 3 Dec, Cyberpunk too). Documentaries already stop (narrator-wait); rankings should once one or two written long videos lack only a voice: each costs Codex and Claude, and its slot passes empty.
(3 Dec 12:55: writers' room proven: ep_20261203_6ccdafd3 10:29, arm "room", mode on. Threads pause was a guard reading blank views as zero: claude/threads-unknown merged, abbc9abba. Long render gap by film length: claude/long-minutes-2 merged, 7c94367fa. Both wait for a deploy.)

(3 Dec, engine) Half of item 48 done: CAPTION_PHRASES (phrase-break captions) merged. STILL OPEN from 48: OPEN_MOTION (first cut by 2.5 s) and no reused shots.
102. SHORT_PARALLAX_SHARE=1 although its test missed the pass mark (see the 3 Dec verdict). Daily review: compare edge-fault retries and retention with stills drawn flat, and keep or set to 0.
103. Proof renders from a git worktree fail on the PC (Remotion looks for its browser under the junctioned node_modules; ENOENT, 3 Dec). Pass browserExecutable in proof harnesses, or render on the Mac (~/PulseFactory/scratch/capphrase holds a code copy that can go).

104. A narration check that matches almost none of its script (Half-Life ep_20261203_617090fe, 8% on 3 Dec) still goes ahead on its second failure (src/pipeline.ts, narration check). Find out whether that take was garbled or Whisper looped ("I am the only one who can be part of this world"), by hearing a few 20 s parts again, then stop the video when the parts agree it is garbled.

105. (3 Dec) Routine pictures moved to C:/PulseFactory/factory/data/routine-files (claude/test-memory). AFTER it is live: rerun windows/install-routine-files-pull.cmd's copy step (the PC runs a copy in %LOCALAPPDATA%\PulseRoutineFiles), run the puller once, check /routine/community names the new path with image_on_pc true, then run pulse-youtube-community and see the post up. The A/B thumbnail task uses the same folder.

106. (3 Dec) The official next-Halo Short (score 143) failed QA three times on the same shot 5: the line is about Xbox 360 era Call of Duty and every rebuild put Halo footage on it. A rebuild should fetch the subject the QA named, or show a neutral card. The recut route refused it (long videos only), so it stays lost.

(3 Dec 22:50, engine: SHORT_NARRATOR_WAIT_HOURS merged, c5ec4a5ca, deploy waiting.)
107. A Why or evergreen Short picked under 90 minutes before its slot still dies when no voice is up (ep_20261203_bf35b62c, Chinatown Wars, 3 Dec). Move it to the next free Why slot and keep waiting. Also let /admin/retry re-voice a failed Short that only lacked a narrator (revoiceRetry is long videos only).
108. ElevenLabs is spent (414 characters left on 3 Dec), so Liam on the PC is the only narrator until the balance resets. Tell the owner once when this happens, and check the PC voice gets its memory turn before slots.
(3 Dec 22:50: item 101 built as claude/finish-first 204c9d576, reviewed, in the gate: no ranking, GTA guide, versus or unplanned documentary is begun while a long video is scripted or voiced, 96 h cap. Shorts waiting for a voice is claude/engine-narrshort, merged c5ec4a5ca.)
107. (3 Dec) **Long yield, 30 days: 92 begun, 6 published, 84 failed** (46 fact-check, 9 no voice, 8 empty slate, 6 crash or timeout, rest Codex and others). Re-measure from 6 Dec with /tmp/lf.py on the Mac; target half of those begun. Last story documentary public: 7 Nov.
108. (3 Dec) Tests that call mkdtemp directly (codex-test, lev, alertloop, elbal, grammar, ytsignin, vg) still leave temp folders; tmpDir() now deletes its own.
109. (3 Dec) A long render waited from 20:13 for one Short after another (evergreen, why, breaking). Check it is bounded: a film due the next day must get a render window each night.
110. (4 Dec) `packaging-rescue-4h` (src/analytics/packagingRescue.ts) has never run: its query asks for columns that don't exist (vm.youtube_video_id, e.title, e.state). src/packaging/rescueLoop.ts already does this job, so retire the copy rather than mend it, unless it does something the loop doesn't.
111. (4 Dec 00:20) Liam lost a 87-take narration at take 28: a 5-hour Sleepy narration (p40) took the GPU while Pulse (p60) waited, so Pulse's own order of priority didn't help. Ask the Master orchestrator for shorter Lore Lodge leases.
112. (4 Dec) A Blender clip that timed out (key d12a3aba69747939, 20 min) is tried again on every build of the same video: 20 minutes lost at 00:30 and again at 02:06. Remember a timed-out key and keep the beat's graphic.
113. (4 Dec) The 3D podium chapter card reads washed out: grey haze, pale text on grey (co-op ranking, 3:16). Lift the contrast of its text, or drop the haze.
114. (4 Dec) Chrome 148 drew the co-op ranking in about 14 minutes after Chrome 157 crashed; the planned render was 43. If the speed holds over three long videos, make 148 the main browser (REMOTION_BROWSER_EXECUTABLE, needs colorSpace bt709 on the main path too). Crash cause: V8 JSObject::MigrateToMap in Chrome 157 (Remotion 4.0.536); check whether a newer Remotion build fixes it.
115. (4 Dec 03:20) Liam still garbled the opening of a long video after the 48 kHz fix: the indie ranking ep_20261203_be9ec446 at 02:02 read "Your next favorite game might" as "I'm" (first takes after a cold load?), while ep_20261203_e10f4c9c at 01:44 nearly passed. ElevenLabs is back (500k characters from 4 Dec), so this only bites when ElevenLabs runs short again. Throw away and retake any take whose read-back misses its first words, and test a cold-start take before the next ElevenLabs shortfall.
115. (4 Dec) **Cyberpunk documentary ep_20261202_c59c3b05, read whole (4,775 words): on hold until edited, slot Wed 9 Dec 19:00.** Facts and arc sound; it must not be voiced as it stands. Faults: "Why did Cyberpunk sales jump in 2022" is asked and never answered (the Edgerunners chapter was dropped); the description promises Edgerunners; "Here's the case against. Here's the case for." has neither case; the Polish law passage asks and answers itself twice; "smartest" used three times; "We think" where the narrator is "I"; "Reeves had never made a game before" needs a source or goes. Needs a find/replace route for a written, unvoiced script (applyEdits and settleMend in src/longmend.ts do the moments), or an Edgerunners chapter written in. The script gate missed an unpaid question and a promised-but-empty list: make both checks.
116. (4 Dec, daily review) **Same story re-made at selection.** The news slot re-made the Halo studio story while the first copy had failed for want of a narrator (own dropped attempts count as "not covered", by design), so two copies could later both be revived. The upload guard (SAME_STORY_GUARD) now stops the second going out, but the writing and voice are still spent. At selection, compare a new cluster with non-failed episodes of the last 3 days, and with failed ones a rewrite retry might revive, using cluster similarity(); and make /admin/retry?rewrite=1 refuse a failed Short whose story another live episode already carries. Measure: same_story_dropped events (should fall to near zero).
117. (4 Dec) **Long rankings: wrong-game footage survives recuts.** The co-op ranking ep_20261202_8148516d failed the release gate five times (3-4 Dec, about 5 h of Mac time each) and was rejected. Three repeat causes from the gate's worst shots: (a) the Deep Rock Galactic clip pool contains another game's footage (medieval torchlit dungeon, fantasy mine with damage numbers); when the gate scores a clip 0 and unsafe, quarantine it in the footage library for that game, not just this episode; (b) a line that names a different game from its entry (comparison or hand-off lines) should take that game's footage or the entry's title card, never the entry's own clips; (c) the sign-off line should use the number-one game's verified clip or a Pulse end card. Measure: release-gate zeroShare on the next three rankings (target under 3% first time) and release_repair events per long video.
118. (5 Dec) **Long rankings invent source credits, and the rewrite invents new ones.** The remakes ranking ep_20261204_2e4efaa6 failed its fact check on both tries: five "X told Y" credits (Bluepoint to PlayStation, Hirabayashi to Xbox Wire, a Nintendo guide, an in-game file) with no supplied source behind them, and Switch 2 platform rows. The rewrite removed the first five and wrote five different ones. Fix: before the fact check, a cheap pass that strips any named-source attribution whose outlet is not among the supplied sources (keep the fact, drop "X told Y"), and platform rows limited to the data's platforms. Measure: share of long fact-check blockers that are attributions (was 5 of 7 and 5 of 6 on 4 Dec).

119. (5 Dec) **Long-video verdict (test set 11 Nov): void, long videos kept.** The test film "We Tested GTA 6's Biggest Claims on Launch Day" never published; the 21 Nov 17:00 long slot carried "Every Mass Effect Game, Ranked" (UVB7zlh3ssU) instead: 385 views in 14 days (pass mark 1,000), average view 2:42 (27%), 1 subscriber, traffic 330 subscriber feed, 36 related, 10 search. Not paused, because the strand now working is rankings: Metal Gear Ranked by Stealth (8Edeoea7YvM) had 885 views in 6 days (793 from the subscriber feed, 71 related), over three times the old 250 average. Next strand to build: item 9 (weekly fixed-frame long video, guides from real play) before item 13 ("why it died" docs), keeping rankings as the weekly anchor. Re-judge on 13 Dec: if Metal Gear is under 1,000 at 14 days and Monster Hunter (q0RhkBerr4g) is tracking under it, set LONGFORM_ENABLED=false on the Mac and revisit at 1,000 subscribers.

(5 Dec 11:50, engine) Measured, do not build as written: fact repair on single-story Shorts saves 2 of 29 drops; for item 118 a credit scrub alone clears no failed long fact check (attributions are about 9% of long blockers over 30 days). 118 would need to target whatever makes up the other 91%: classify those blockers first.


120. (5 Dec 18:55, Codex engine) **Weekly poll test depends on a live exclusion setting. Status: blocked, unbuilt and unreserved.** The 16:01 full gate is reported to have expected Grand Theft Auto but received Zelda. Canonical and stage pollPlan read process.env.POLL_EXCLUDE directly; tests/analytics.test.ts:126-137 does not isolate it and uses real dates. A no-API replay of the actual function with a fixed clock passed two assertions: no exclusion gives Metal Gear Solid, Grand Theft Auto, Resident Evil, Halo; grand theft auto excluded gives Metal Gear Solid, Resident Evil, Halo, Zelda. This matches the reported mismatch but does not identify the original failure's cause: the TAP and original process environment are unreadable here. Before building, check current ownership and inspect that failure. Test fix: use one fixed clock, give the fixture an explicit created_at, clear and restore POLL_EXCLUDE within the test and add explicit exclusion coverage. Preserve the production exclusion behaviour; no new growth setting or experiment. Prove the isolated test and full suite with both absent and non-empty inherited exclusions, then require the real code-reviewer, clean typecheck, merge gate and green CI. Worktree creation was denied on .git/refs/heads/claude/engine-pollclock-20261205.lock, so no branch or source was edited. Judge on the next authorised run after access is restored. Evidence: C:/Claude/analytics/pulse/engine_20261205_1850/report.md.


## 121. 6 Dec 19:09, engine: preserve allowance waits through shot scoring

**Status: blocked, unbuilt and unreserved. Single next reliability pick for this run.** On canonical source matching claude/stage (65797bae9), src/qa/releaseGate.ts:399 catches the existing AllowanceWaitError and returns no answer; the retry catches at 432 and 442 can also hide a propagated wait. A replay of the actual scoreShots with one fake frame and a fake reviewer made three refused calls, returned an unscored shot and failed the expected error-propagation assertion. Valid-score and partial-answer controls passed. The Short caller then emits "Incomplete ChatGPT shot review" (pipeline.ts:17753), which waitForAllowance does not recognise. This is a specific gap in the existing allowance-wait feature, not a second writer-wait feature. Its occurrence in today's live runtime is unverified.

**Build after access returns:** reuse editorial/spendcap.ts rethrowIfWaiting at all relevant shot-scoring catch boundaries so the original refusal reaches the existing advanceStep allowance wait. Use the existing API_CYCLE_USD control, 0 = off; keep the paid API off as instructed. Preserve genuine partial scores, ordinary transport handling, low-score rejection and every mandatory review. Check current ownership and pending spendcap review work first. Do not implement the broader reviewer-preflight feature alongside this fix.

**Proof required:** first-batch refusal propagates unchanged with one fake call; refusal during the smaller retry batches also propagates rather than being caught again; a valid score remains; an ordinary partial response stays unscored and cannot publish; the existing worker wait retains attempts and respects its bounded lifecycle. Run the exact typecheck and full suite, obtain the real reviewer, then use the merge gate and check CI. No picture-selection or layout change is intended. Judge within 48 hours of shipping using allowance_wait, retry and publish events: zero attempts spent solely on an allowance refusal, no QA bypass and recovery only after complete review.

The worktree could not be created: .git/refs/heads/claude/engine-gatewait-20261206.lock denied. No source edit or setting change. Evidence: C:/Claude/analytics/pulse/engine_20261206_1902/report.md and gatewait-replay.json.

**Queue 120 update:** canonical tests/analytics.test.ts:130-136 now clears and restores POLL_EXCLUDE. That part is already implemented and must not be rebuilt. The test still uses new Date() and an implicit episode created_at; no fresh full-suite or original-failure reconciliation was possible. Treat remaining clock isolation as a separate follow-up, not another change in this run.


**7 Dec 19:30 UTC recheck of 121: still blocked, unbuilt and unreserved.** Actual canonical scoreShots swallowed the existing allowance wait on the first call and during a smaller retry (3 fake calls each); valid, partial and unsafe-score controls passed. The source still matches stage 65797bae9 and blob 3241818378e5d2aee0671bf680b0785753d28d60. claude/spendcap has no diff in these two files; check its owner before building. Required worktree creation was denied on engine-gatewait-20261207.lock; no source or setting changed. Fresh RSS lists Satisfactory on 5 Dec 16:30 as the latest non-live upload, over 50 hours ago, but the Mac events and loaded revision are inaccessible so the cause is unproven. Fresh retention and subscribers are unavailable: keep the recorded guardrail and do not start a new growth test. Same proof and 48-hour pass mark as above. Evidence: C:/Claude/analytics/pulse/engine_20261207_1926/report.md and gatewait-replay.json.

**Status reconciliation, 7 Dec:** C:/Claude/STUDIO_UPGRADES_20261201.md now reports LONG_TOPUP_STEAM enabled in today's studio work. Its live value and the required before/after frame proof were not verified by this run. The older off/pending-proof entry is not current authority to switch it again. SHORT_NARRATOR_WAIT judgement is overdue and needs Mac events; STEAM_LOOKUP_RETRY due 11 Dec, CAPTION_PHRASES 17 Dec.


**2026-12-08 19:44 UTC, queue 121 recheck: blocked, unbuilt and unreserved.** Actual scoreShots again swallowed allowance refusals on the initial batch and smaller retry, 3 fake calls each; valid, partial and unsafe controls pass. Source SHA-256 c5d7a466ce0bb7f7deec6c407f0657b72fa9ca8397e9f493edb852c183397396; readable stage ref 65797bae9, loaded Mac code unknown. Required stage and canonical fallback worktrees refused Git ownership; pending deploy and fresh Mac evidence remain inaccessible. Confirm ownership before building the same three-catch rethrowIfWaiting repair, using existing API_CYCLE_USD semantics and paid API off. No new test setting, source edit or deployment. Exact checks, real reviewer and merge gate remain required; unchanged 48-hour pass mark. Today's 15:30 public upload ends the previously observed non-live gap; cached 04:15 status predates it. SHORT_NARRATOR_WAIT is overdue; e3 measures through 9 Dec and the project ledger judges 10 Dec; STEAM_LOOKUP_RETRY due 11 Dec, CAPTION_PHRASES and e5 17 Dec. No fresh matched core data, so no new growth test or inferred rollback. Evidence: C:/Claude/analytics/pulse/engine_20261208_1937/report.md and gatewait-replay.json.

## 122. 8 Dec public title observation: a ranking advertised as one game

**Observed only, not this run's selected change; unreserved.** New video M5nQkibsd_s is titled "1 Half-Life: Blue Shift Games Ranked Worst to Best" (8 Dec 15:30, 14 lifetime views at 19:40). Inspect the actual episode, script, distinct entry count, title generator and loaded revision before proposing a fix. The title does not prove that the rendered ranking has one entry. Search found existing ranking/SEO paths but not this exact generated phrase in available canonical source, so its origin is unproven. Reuse any existing minimum-entry or factual-title guard; do not add a competing packaging experiment. No public title was changed. Evidence: C:/Claude/analytics/pulse/engine_20261208_1937/rss.json.

## Frontier check 2026-12-09

From the weekly frontier check (report: `reports/frontier/Frontier check 2026-12-09.md`). Blind marks, drift-corrected: Pulse 4.2 against 4.1 for the same 10 human breakouts (last week 3.1 against 4.5); 0 of 12 Shorts at 7.5. No Codex fallback scripts published this week. Each proposal below starts off and is split 50/50.

## 123. Read the rival Shorts on the same story before writing the angle (frontier check 9 Dec)

**Why:** Pulse's Kirby Short ("Kirby's $79.99 Box Is a Game-Key Card", 2 Dec) was this week's best-marked script (5.7 blind) and drew 128 views. On the same story Joeshi 2 (5,810 subscribers) drew 232,000 with "Nintendo Explained Kirby's Game Key Card", and "Why Is Kirby A Game Key Card?!" also ran. Good writing is not the limit there: the angle is. Pulse titles state the fact; the hits name who acted and pose the question. In the retention rerun (101 Shorts), conflict has the strongest link to average viewed (0.20) and a stated stance is negative (minus 0.17). Not item 16 (official drops only) or 52 (writers' room premises only).

**Build:** `RIVAL_ANGLE_CHECK` (off by default; 0.5 by news Short). On arm B, before writing, one YouTube Data API search for the story (last 48 h, Shorts, at most 8 searches a day within the search bucket) passes the writer the top 3 rival titles with views. The writer must choose an angle with a named actor and an open question that the rivals have not used, and never reuse a rival title or its wording. Record the rival titles and the chosen angle on the episode. With no rivals found, the Short is written as now and counted apart.

**Measure:** median 7-day views at least 1.5 times arm A, average viewed no lower; 20 Shorts a side. Report the no-rival Shorts separately.

## 124. A daily strand on the hottest non-GTA release, built on testable questions (frontier check 9 Dec)

**Why:** KnightPohtaytoe (210,000 subscribers) put 24 of its last 30 Shorts on the Ocarina of Time remake, one a day at 20:00 UK, median 442,000 views: "Can you Bomb Hover in...", "Is Hyrule Field ACTUALLY Bigger...", "Nintendo CHANGED how Stalchildren work...". hChatNation's Ocarina remake Short drew 727,000 and Joeshi 2's Pokemon Short 1.5M on 5,810 subscribers. Pulse made no Ocarina Short this week, and its GTA Shorts drew a fifth of the others' views (19 Nov). Item 8's strand is GTA only and rests on the owner's captures; this one follows whichever new game the scan shows is hot.

**Build:** `HOT_GAME_STRAND` (off by default; on alternate days). Each Wednesday the frontier scan names the non-GTA game with the most breakouts at 3 times the channel median or more in 7 days. On strand days one Short is a "can you", "did they change" or "is it actually" check on that game, answered from a sourced fact pack and official or library footage of the exact thing, with the answer held to the last third. Skip a day when the game has no matching footage. Spoiler rule applies.

**Measure:** median 7-day views on strand Shorts at least 2 times the same day's other Shorts, and subscribers per 1,000 views no lower; 20 strand Shorts against 20 from non-strand days.

## 125. Catch repeated words and lines before voicing (frontier check 9 Dec)

**Why:** "sounds human" is Pulse's widest gap: 3.9 against 6.1 for the human breakouts, and it has the strongest link to stayed-versus-swiped in the retention rerun (0.31). The judges' notes on this week's Shorts are mostly repetition, which a count can catch: "not confirmed" three times (GTA weapon selling), "Half-Life 2" and "September" repeated, "best-selling game" twice (Minecraft), the price said twice (Satisfactory), and the Blue Shift Short opens with the same line twice. Per the lessons rule, a measurable fault gets a code check, not more prompt text.

**Build:** `REPEAT_GUARD` (off by default; 0.5 by episode), extending the existing name check in src/editorial/desk.ts rather than adding a new judge. It counts a phrase of 3 or more content words said twice, a proper noun said 3 or more times in a Short, and a sentence said twice. On arm B a hit gets one rewrite of only the sentences involved, then one recount (no re-rolls); a sentence said twice is fixed on both arms, since that is a fault, not a test. Log the counts on every episode so arm A has a baseline.

**Measure:** blind "sounds human" at least 1.0 higher on arm B at a frontier sitting and the stayed rate no lower; 20 Shorts a side.

**Item 125 status, 9 Dec 23:00 (engine): BUILT and merged (stage 9536cbd95), REPEAT_GUARD=0.5 set on the Mac, live at the next deploy.** Built inside the humaniser (src/editorial/humanise/repeats.ts) rather than desk.ts, because the desk is off live and the humaniser runs on every Short. Judge about 17 Dec (20 a side). Code-reviewer leftovers, not done: the name rule can double-count a full title the naming rule already penalises (small score effect only); src/tools/humanise-proof.ts cannot switch the guard on.

## 126. Long videos say whole sentences twice (engine, 9 Dec)

**Why:** the repeat guard's count over the last 14 days of real captions found a sentence said twice in 4 of 12 long videos ("Right now it's $20 on Steam." twice in the Persona ranking; "So why isn't it higher?" twice; "Can a handheld port really beat its PS2 original?" twice). The guard is wired for Shorts only. **Build:** pass the repeat guard to the documentary humaniser call (pipeline.ts humaniseStep for chapters, with each chapter's earlier narration), sentence rule only (names repeat by design in long videos), behind REPEAT_GUARD_LONG. Check first that a repeated rhetorical question is not a deliberate chapter device. **Measure:** zero whole-sentence repeats in the next 10 longs, average viewed no lower.


121. (12 Dec, daily review) Announced-game key art with its own giant title lettering (HIT & RUN, BIOSHOCK) is cropped by the vertical Short frame and fails the final picture check: 11 fails on 5 Game Awards episodes, and the Simpsons Hit & Run remake story was re-picked as three fresh episodes with the same media, all failed. **Build:** (a) a still flagged as lettered key art is shown whole (contain) over a blurred fill of itself, never cover-cropped; (b) a story whose episode failed the final check is not re-picked with the same media inside 24 h. **Measure:** "oversized/cropped lettering" final-check fails from 11 a day to 0-1 a week; no story re-picked more than twice.

# Growth levers, November 2026

Written Thursday 5 November 2026. Covers what gets a Pulse video clicked and found, and every feature built and left off. Nothing here has been switched on, uploaded or changed on any account. Code is on branch `claude/growth-levers`, off by default.

## The short version

1. **People see our long videos and don't click them.** The GTA ranking was shown 3,577 times and clicked 0.6% of the time; Halo 0.3%; the 13 Years documentary 1.5%. Our own 5-minute Call of Duty ranking got 4.7% on 877 showings, so it isn't the channel. YouTube says half of all videos sit between 2% and 10%. This is the biggest thing I found.
2. **Search is far bigger than we treat it.** It is 86% of all thumbnail showings (106,644 of 123,530 in 28 days) and 32% of views. Almost all of that is Shorts found by game name. Nobody has been designing for it: no search terms, no thumbnail made for the search tile.
3. **The test queue was broken.** Three of the eight waiting A/B tests point at old Vice City uploads that no longer exist, marked ready. A run does three videos at most. One test has ever been set up.
4. **Shorts to long videos measures zero.** 26 Shorts have a related link and YouTube credits the Shorts feed with no views on any long video in 30 days. Either it doesn't work yet or it isn't counted; either way, no one should assume this funnel exists.
5. **The growth plan's central bet holds up, on small numbers.** Why Shorts brought 3.1 subscribers per 1,000 views, news 0.14. That is 6 subscribers against 2.
6. **Correction to the world-class audit:** the "409 subscriber views from 42 subscribers" puzzle is a label. What the API calls SUBSCRIBER is Studio's "Browse features", which includes the home page (Studio shows 733 for it, the API 726). So YouTube did try the documentary on home pages. Viewers stayed 39 s on average.

## Measurements

All from YouTube Analytics (read-only, 6 Oct to 5 Nov unless marked) and Studio's own table (7 Oct to 3 Nov), read in the Mac's Brave.

### By format, last 30 days

Classified from the factory's own record of each video. Rankings here are only the ones the record marks; a title-based count gives 7 ranking Shorts, 2,816 views, 2 subscribers (0.71).

| Format        | Videos | Views  | Median | Stayed to watch (a stand-in for viewed vs swiped) | Avg viewed | Subs | Subs per 1,000 | Shares |
| ------------- | ------ | ------ | ------ | ------------------------------------------------- | ---------- | ---- | -------------- | ------ |
| News Shorts   | 45     | 14,479 | 177    | 41%                                               | 50%        | 2    | 0.14           | 12     |
| Why Shorts    | 7      | 1,958  | 92     | 43%                                               | 73%        | 6    | **3.06**       | 0      |
| Long videos   | 5      | 996    | 143    | 29%                                               | 10%        | 0    | 0              | 1      |
| Whole channel |        | 24,749 |        |                                                   |            | 15   | 0.61           | 14     |

Long videos earned 54 hours in 30 days. The bar is 4,000 hours.

### Where views come from

| Source                                             | Views          | Note                                                                 |
| -------------------------------------------------- | -------------- | -------------------------------------------------------------------- |
| Shorts feed                                        | 14,967 (60%)   |                                                                      |
| YouTube search                                     | 7,974 (32%)    | 7,786 of them Shorts, only 188 long videos                           |
| Browse (home page, labelled SUBSCRIBER)            | 726            | 631 on long videos, about 30 s each                                  |
| Suggested                                          | 108            | **107 long-video views, 14.4 minutes each**, our best viewers by far |
| Channel page                                       | 202            |                                                                      |
| External                                           | 76             | Mostly Google                                                        |
| Playlists / notifications / end screens / hashtags | 10 / 7 / 1 / 2 | Effectively nothing                                                  |

Audience: US 25%, UK 17%, Germany 4%, Canada 3%, India 2%. 92% male, mostly 25 to 44. Only 47 of 24,726 views came from subscribers (0.2%): there is no returning audience yet.

### Click-through (thumbnail impressions)

| Where            | Impressions | Click-through | Views  |
| ---------------- | ----------- | ------------- | ------ |
| YouTube search   | 106,644     | 1.5%          | 8,189  |
| Suggested videos | 11,183      | 0.5%          | 108    |
| Browse           | 3,796       | 3.1%          | 733    |
| Channel pages    | 1,801       | 3.7%          | 209    |
| Total            | 123,530     | 1.5%          | 26,407 |

| Long video                                    | Impressions | Click-through | Views |
| --------------------------------------------- | ----------- | ------------- | ----- |
| Every Mainline GTA Game, Ranked (15:05)       | 3,577       | 0.6%          | 145   |
| Why GTA 6 Took Thirteen Years (34:11)         | 3,156       | 1.5%          | 435   |
| Every Halo Campaign Ranked (11:04)            | 1,350       | 0.3%          | 27    |
| Why GTA 6 Had to Go Back to Vice City (34:19) | 1,309       | 0.8%          | 92    |
| Call of Duty Campaigns Ranked (5:35)          | 877         | **4.7%**      | 161   |

Shorts, best and worst with at least 750 impressions: Dark Souls servers 8.1%, Wolverine 5.3%, Xbox COO 4.5%, Spider mech 3.4%, Saros 3.3%; Modern Warfare 4 reviews 0.7%, GTA 4 Why 0.4%, Resident Evil ranked 0.4%, Edgerunners 0.3%, Ocarina 0.3%, Cyberpunk mods 0.2%. By rough group: news about 1.8%, rankings 0.8%, Why 0.6%, deals and lists 0.6%. That is the search tile only: a Why Short earns its keep in the feed.

Two warnings. Search brought 8,189 views from about 1,600 counted clicks, so Short views in search mostly don't come through a click on a thumbnail (shelves play on their own). And Halo's figure sits awkwardly with the audit calling its thumbnail the channel's best: it may be a title problem, the thumbnail may have changed part way, or it may simply lose. Test it; don't assume.

### First 30 seconds on long videos

Share of viewers still there, and YouTube's score against similar-length videos (0.5 is average).

| Long video           | At about 30-40 s         | Against similar videos at that point |
| -------------------- | ------------------------ | ------------------------------------ |
| 13 Years             | 52% at 41 s              | 0.63                                 |
| Vice City            | 53% at 41 s, 26% at 82 s | 0.53, then 0.36                      |
| GTA ranking          | 40% at 27 s              | 0.22                                 |
| Halo ranking         | 45% at 33 s              | 0.52                                 |
| Call of Duty ranking | 47% at 33 s              | 0.40                                 |

Against the growth plan's 55-65% target at 30 s, all five miss. Five videos is a small base and the home-page views drag these down.

### Search terms that found us

30 days: transport fever 3 (195), mw4 campaign review (152), rayman legends retold (110), saros zenith (99), heart of the machine (70), cities skylines switch 2 (65), mw4 review (49), call of duty modern warfare 4 review (48), saros (43), aot 3 (40). All time: attack on titan 3 game (677), attack on titan 3 (400), aot 3 game (274), minecraft dungeons 2 (214), clockwork revolution (168), mina the hollower ending (154).

The pattern: **short names people type, for games with little coverage, usually the day they are announced.** Old "explained" and "preview" Shorts on small games get 66% of their views from search, against 26% for news. Transport Fever 3 alone got 8,630 impressions.

### Too little data to know

| Question                                 | What we have                                                                                                               | Verdict                                                       |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| Upload time                              | Median views by UK band: before 12:00 222 (13 videos), 12-15 132 (9), 15-18 148 (15), 18-21 178 (17), after 21:00 150 (10) | No signal. Don't move anything                                |
| Day of week                              | 6 to 14 videos a day                                                                                                       | No signal                                                     |
| Title has a number                       | 145 vs 191 median                                                                                                          | The old "2.7x" no longer shows. Not enough to change the rule |
| Shorts length                            | 30-59 s all about 150-180; over 60 s falls to 41% viewed                                                                   | Weak support for the current cap                              |
| A/B results                              | One test set up (Vice City), no winner on record                                                                           | Nothing to read                                               |
| Shares                                   | 14 in 30 days                                                                                                              | Too few                                                       |
| Hashtags                                 | 2 views                                                                                                                    | Effort not repaid                                             |
| Localised titles                         | Germany 4%, Brazil and France 1%                                                                                           | Can't separate from normal traffic                            |
| Returning viewers, Shorts-to-long clicks | Not in the API; Studio's Audience page didn't load                                                                         | Unknown                                                       |
| Short thumbnails                         | See below; a test is the only way                                                                                          | Unknown                                                       |

## The lever ledger

Size is my estimate unless it says measured. Most have never been tested on a channel like ours.

| #   | Lever                              | What it does                                                                | Status                                                               | Evidence                                                                                                                     | Expected effect                                                                                                                                        | Cost                                   | Needs                                                                |
| --- | ---------------------------------- | --------------------------------------------------------------------------- | -------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------- | -------------------------------------------------------------------- |
| 1   | Test & compare on every long video | Three titles and thumbnails against each other, winner chosen by watch time | **Half built**: routine exists, one test ever                        | Measured CTRs above; Call of Duty 4.7% vs Halo 0.3%; Galloway's repackage reportedly 40x daily views (one anecdote)          | Largest: doubling CTR on long videos gives YouTube a reason to show them. 1% more on suggested alone is about 26 hours a month, half our current total | Free                                   | `AB_QUEUE_CLEAN=true`; routine running on the Mac                    |
| 2   | Click-through in the factory       | Daily CTR per video, in the Sunday report and the queue order               | **Built, off**                                                       | Today only a person in Studio can see it                                                                                     | Makes 1, 3 and 4 measurable                                                                                                                            | Free                                   | Enable one Google API, then `REACH_REPORT=true`                      |
| 3   | Search terms in metadata           | Autocomplete terms the video really answers                                 | **Built, off**                                                       | 32% of views from search; "oot remake", "silent hill 2 remake" found on real scripts                                         | Modest, perhaps 10-30% more search views on named games. YouTube plays down tags, so this may be less                                                  | Free, no API credit                    | `SEARCH_TERMS=true`                                                  |
| 4   | Thumbnail made for the search tile | One picture, 1-4 big words, on half of Shorts as a fair test                | **Built, off**                                                       | 106,644 showings; Dark Souls 8.1% on a picture-led frame, Ocarina 0.3% on small text over a face (2 Shorts, suggestive only) | Unknown; 1,600 to 8,000 extra views a month if CTR doubles                                                                                             | A second's render                      | `SHORT_SEARCH_THUMB_SHARE=0.5` after the still check below           |
| 5   | Launch guide format (Part 1)       | Player's journey, verdict stamps, chapter jobs                              | **Built, off, already planned**                                      | GrandGecko's guide: 1.66M views in days. Terms measured in the launch plan                                                   | Largest single-video chance this year                                                                                                                  | Sandbox plus API                       | As in launch memory: sandbox by 10 Nov, settings before 12 Nov       |
| 6   | Hook stack on all long videos      | Stakes, named surprises, a kept promise in the first minute                 | **Built, off**                                                       | All 5 long videos miss the 30 s target; forensics report                                                                     | Directly on the first-30-second number                                                                                                                 | Script only                            | `LONG_HOOK_STACK=5` on the next ranking, read the curve              |
| 7   | Search-first guides after launch   | Long videos on what people type once they can play                          | **Missing**                                                          | No long video of ours gets search (188 views); demand table in the launch plan                                               | High, and lasting; each could earn for months                                                                                                          | Long-video slots, owner's footage      | Proposal below                                                       |
| 8   | Small-game explainer Shorts        | Short for an under-covered game the day it's announced                      | **Half built**: old pipeline did it by accident                      | Transport Fever 3: 8,630 impressions, 66% search                                                                             | Steady 300-1,000 views each                                                                                                                            | Slot; `claude/newsroom` owns selection | Passed to the newsroom helper: score search gap, not only story size |
| 9   | Why Shorts as the main Short       | Story over news                                                             | **Live**                                                             | 3.06 vs 0.14 subs per 1,000 (6 vs 2)                                                                                         | Already the biggest subscriber lever                                                                                                                   | Live                                   | Keep; re-read after launch                                           |
| 10  | Cut long rankings into Shorts      | Worst, second, first, each linking back                                     | **Built, off**                                                       | Only route with a matched funnel; zero proven so far; never sandboxed                                                        | Small to medium                                                                                                                                        | Renders, some API                      | Test first, after 21 Nov                                             |
| 11  | Related video on Shorts            | One link per Short                                                          | **Live, by routine** (26 set)                                        | 0 measured views                                                                                                             | Unproven. "Newest long video" fallback links across games, which the growth plan said barely converts                                                  | Free                                   | After launch: link only same-series, read for 4 weeks                |
| 12  | End screens, cards                 | Clickable links on long videos                                              | **Half built**: burnt-in card live; API can't set the clickable part | 1 view ever. Only 3-18% reach the end anyway                                                                                 | Small until retention improves                                                                                                                         | Studio routine                         | Later                                                                |
| 13  | Series playlists                   | Keeps viewers in a set                                                      | **Live** (4 Nov)                                                     | 10 views so far, too new                                                                                                     | Small now                                                                                                                                              | Live                                   | Read in December                                                     |
| 14  | Sequels to winners, take-off ping  | Back what works                                                             | **Live**                                                             | Fair idea; no winners large enough yet                                                                                       | Grows with reach                                                                                                                                       | Live                                   | None                                                                 |
| 15  | Pinned comment, first comment      | Community signal                                                            | **Live**                                                             | No measured reach effect                                                                                                     | Small                                                                                                                                                  | Live                                   | `claude/community`                                                   |
| 16  | Localised titles and descriptions  | 5 languages on every upload                                                 | **Live**                                                             | Can't be separated                                                                                                           | Small, cheap                                                                                                                                           | 50 quota a video                       | Keep                                                                 |
| 17  | Auto-dubbing                       | Other-language audio                                                        | **Unknown**                                                          | Reports say opened beyond the Programme in 2026; they conflict. No toggle on 26 Oct                                          | Medium on long videos if offered                                                                                                                       | Free                                   | Owner's Studio step 6 stands; check again                            |
| 18  | Hype                               | Viewers boost a video                                                       | **Built, off**                                                       | Programme channels only                                                                                                      | None until 1,000 subs                                                                                                                                  | Free                                   | `HYPE_ASK=true` once in the Programme                                |
| 19  | Shorts series                      | Back-to-back playback                                                       | **Missing**                                                          | Programme channels only                                                                                                      | None yet                                                                                                                                               |                                        | Later                                                                |
| 20  | Spanish twin                       | Second channel                                                              | **Built, off**                                                       | Spanish-speaking share tiny                                                                                                  | Low now                                                                                                                                                | Credits                                | Drop for now                                                         |
| 21  | Bluesky, Threads, X                | Mirrors                                                                     | **Partly live**                                                      | External is 76 views a month                                                                                                 | Very low                                                                                                                                               | Owner steps                            | Keep at owner's "low value"                                          |
| 22  | Collaborations, newsletters        | Other people's audiences                                                    | **Parked by owner**                                                  |                                                                                                                              |                                                                                                                                                        |                                        | Parked                                                               |
| 23  | Social monetisation                |                                                                             | **Parked by owner**                                                  |                                                                                                                              |                                                                                                                                                        |                                        | Parked                                                               |

## Every setting that's off, judged

Taken from `src/config.ts` on `claude/stage` and the live `.env` names. No secrets read out. Settings live and already on are not listed.

### Switch on now, once this branch is merged

```
SEARCH_TERMS=true
AB_QUEUE_CLEAN=true
```

Both are safe: the first adds at most four checked terms and can't delay an upload; the second only tidies what a routine sees.

### Switch on after one step

```
REACH_REPORT=true
```

First enable the YouTube Reporting API once: https://console.developers.google.com/apis/api/youtubereporting.googleapis.com/overview?project=268717913245 (one click on Enable, signed in as the owner of that Google project). I tried reading it: "has not been used in project... or it is disabled". The login in the database already has the right permission, so no reconnect is needed. The first report arrives a day or two later.

```
SHORT_SEARCH_THUMB_SHARE=0.5
```

The stills passed my check (see "What I built"). A fair 50/50, so about half of the launch run's Shorts would carry it. I think that's fine and it gets to an answer fastest; say if you'd rather leave GTA Shorts out.

### Already planned for the launch: no change from me

`LONG_GUIDE_FORMAT`, `GUIDE_CHAPTER_ACTION`, `LONG_YOU_PER_1000=25`, `GUIDE_YOU_PER_1000=35`, `LONG_SENTENCE_GATE=14`, `LONG_OPEN_LOOPS_MAX=8`, `LOOP_NAME_PAYOFF`, `LONG_VERDICT_STAMPS`, `LONG_SAME_PICTURE_MAX_SECONDS=12`, `LONG_CARD_SHARE=0.3`, `DOC_TEST_EVIDENCE` (Part 2). Note that `launch_run.json` marks Part 1 as `format: "guide"`, and with `LONG_GUIDE_FORMAT` off it silently runs as a documentary. If the 12 Nov step is missed, nothing warns.

### Test first

| Setting                                   | Why not now                                                                                                        | Exact line when ready                 |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | ------------------------------------- |
| `LONG_HOOK_STACK`                         | In the launch list, but the rankings need it too. Read one curve                                                   | `LONG_HOOK_STACK=5`                   |
| `CUTDOWNS_ENABLED`                        | Comment says "on once a sandbox run has been checked"; never done. Adds a Short a day against the launch run's cap | `CUTDOWNS_ENABLED=true`, after 21 Nov |
| `LONG_MIN_WPM`, `LONG_STILL_XFADE_FRAMES` | Test dials, per launch memory                                                                                      | Leave                                 |
| `ILLUSTRATE_*`                            | Already on live                                                                                                    |                                       |

### Leave off, with reasons

| Setting                                                                                                          | Reason                                                            |
| ---------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| `HYPE_ASK`                                                                                                       | Programme channels only; on when Pulse joins                      |
| `DOC_META_GUARD`                                                                                                 | `WRITER_NOTES_GUARD` already does this job (launch memory)        |
| `SPARE_UPLOADS`                                                                                                  | Quota isn't the limit; would add volume the growth plan wants cut |
| `ENGAGE_INSTAGRAM`                                                                                               | 9 posts, 0 likes                                                  |
| `TIKTOK_BROWSER`                                                                                                 | Posts got 0 views on 21 Oct                                       |
| `CROSSPOST_X`                                                                                                    | X API costs money; browser route exists                           |
| `TWIN_LANGUAGE`, `TWIN_YOUTUBE_CHANNEL_ID`                                                                       | Second channel before the first works                             |
| `TITLE_SHAPE_ALLOW`                                                                                              | Empty on purpose until a test lets a shape back in                |
| `NARRATOR_TEST_SHARE=0` (live)                                                                                   | Deliberate; one narrator                                          |
| `CODEX_VISION`                                                                                                   | Codex trial is another chat's decision                            |
| `MAC_ASR`, `MAC_FOOTAGE_GATHER`, `MAC_GAMEPLAY`, `MAC_STILLS`                                                    | Mac move decides these                                            |
| `ILLUSTRATE_STUB`, `ILLUSTRATE_VIDEO_STUB`, `DOC_TEST_EVIDENCE` stubs                                            | Test aids                                                         |
| `YOUTUBE_VETO_MINUTES=0`, `FACEBOOK_LOGIN_CONFIG_ID`, `HEALTHCHECK_PING_URL`, `PIXABAY_API_KEY`, `THREADS_APP_*` | Not growth levers, or owner steps already listed                  |

### Not mine to call

`SOCIAL_SCOREBOARD`, `ENGAGE_RETRY`, `REQUESTS_FROM_SHORTS`, `LAUNCH_COMMUNITY_POSTS`, `FIRST_COMMENT_CHECK`, `FIRST_COMMENT_QUESTION`, `META_COMMENT_REPLIES`, `REPLY_FOLLOWUPS`, `REPLY_STYLE`: all from `claude/community`; its audit judges them.

## Gaps against what works in gaming now

| Area                                | What works, with named examples                                                                                                                                                                                                                      | Where we are                                                                                          | Move                                                        |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| Titles and thumbnails, long         | Inspiration set: 0 to 2 words on the thumbnail (Ghost Pixel none, GrandGecko "EVERYTHING", Ink "NO JOBS"); plain 28 to 63 character titles                                                                                                           | Thumbnails carry 8+ words and a panel in the older videos. Thumb rule merged; repackage queue waiting | Run the queue. Test beats opinion here                      |
| Thumbnail test cadence              | Test on every long upload; YouTube tests up to three                                                                                                                                                                                                 | One test ever                                                                                         | Fix queue; run every release                                |
| Search-first long videos            | GrandGecko's GTA 6 guide 1.66M; T5G 1.27M in launch week. Rockstar and Take-Two say nothing on settings or PC, and pre-launch "best settings" pages online are guesses                                                                               | None                                                                                                  | **Proposal below**                                          |
| Trend speed                         | Our best search Shorts arrived the day of the announcement                                                                                                                                                                                           | `claude/newsroom`                                                                                     | Passed on                                                   |
| Short to long funnel                | Metricool (799,718 videos): channels with about 5 Shorts a month do better on long-form; AIR (18,000 channels): gaming long-only channels have 85% more subs. Both are correlations. Neither measures clicks; I found no independent study that does | 0 measured                                                                                            | Don't count on it. Cutdowns after launch; same-series links |
| First-hour push                     | Comes from subscribers and notifications; we have 7 notification views a month                                                                                                                                                                       | Nothing to push with at 40 subscribers                                                                | Skip until 1,000                                            |
| Publishing times                    | US-first slots are fine                                                                                                                                                                                                                              | No signal in our data                                                                                 | Leave                                                       |
| Localised titles, dubbing, captions | Dubbing widely reported as opening up                                                                                                                                                                                                                | Titles live; dubbing unknown; captions on long only                                                   | Check dubbing when in Studio                                |
| Hashtags and metadata               | Metadata hardly matters at scale (Ink: one tag) but search terms help small channels find their queries                                                                                                                                              | 20 tags a video, 2 hashtag views                                                                      | Terms in, nothing more                                      |
| Repurposing long into Shorts        | Standard practice                                                                                                                                                                                                                                    | Built for rankings, off                                                                               | After 21 Nov                                                |
| Sequels                             | Inspiration: Ink's sequel got 1/160th of the original, so sequels aren't automatic                                                                                                                                                                   | Live                                                                                                  | Fine                                                        |
| Series habits                       | "Why" as a named strand                                                                                                                                                                                                                              | Series playlists; launch run gives a daily GTA habit; subscribers 0.2% of views                       | Read after launch                                           |
| Pre-Programme features              | Available: Test & compare, chapters, playlists, end screens, cards, related links, community posts, premieres. Programme only: Hype, Shorts series. **Custom Shorts thumbnails are reported as Programme only, but ours appear to work**             | See below                                                                                             | Use while it lasts                                          |

**Our Short thumbnails look accepted.** Reporting says custom Shorts thumbnails are for Partner Programme channels, on desktop. The factory has set them through the API since mid October with no refusal (26 thumbnail uploads logged as fine, all kinds), and the three recent Shorts I checked show frame 0 as their picture on YouTube, while an older Short without one shows a frame from the middle. That's an inference from three images, not a confirmation. YouTube could stop allowing it.

### Proposal to the main chat: don't clash with the launch plan

Nothing here touches 6 to 21 Nov. After Part 2, while search for the game is at its peak, make two or three long videos on the questions people will type, from the owner's real play and real tests only:

- "GTA 6 beginner tips" as Part 3, built from what he actually found, if the footage supports it.
- "How long is GTA 6" as a Short, then a chapter, once there is a real figure. Launch plan comment count: 21 asking, and no readable source yet. Don't guess before anyone has finished it.
- "GTA 6 PS5 vs Xbox Series S": only if measured on hardware he has. **No "best settings" video without testing it**: consoles have few settings and no PC version is announced.

Also, one thing for the plan itself: the description's first line for a documentary says "The complete history of X, game by game", which isn't true of a single-story film like 13 Years. Small, but it's in the words YouTube indexes first and it misdescribes the video. Fix in `keywordLead` (`src/editorial/seo.ts`).

## What I built

On `claude/growth-levers`, off by default, tests in `tests/growthlevers.test.ts`.

| Thing                                                                  | Setting                    | Files                                                                                                         | Proven                                                                                      |
| ---------------------------------------------------------------------- | -------------------------- | ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Click-through per video from the Reporting API, into the Sunday report | `REACH_REPORT`             | `src/reach.ts`, `src/growthreport.ts`, tick in `src/pipeline.ts`                                              | Parsing, restated days, report wording by test. **Not** against the real API: it's disabled |
| Test queue: replaced uploads out, most clicks lost first               | `AB_QUEUE_CLEAN`           | `src/reach.ts`, `src/routines.ts`                                                                             | By test, and on the real queue today: 7 waiting become 4 (GTA ranking, Halo, 13 Years, Call of Duty), the three dead Vice City uploads gone                        |
| Search terms                                                           | `SEARCH_TERMS`             | `src/searchterms.ts`, `src/pipeline.ts`                                                                       | Run on 16 real scripts against real autocomplete (below)                                    |
| Shorts search thumbnail with a fair test                               | `SHORT_SEARCH_THUMB_SHARE` | `src/shortthumb.ts`, `src/render/ShortSearchThumb.tsx`, `src/render/render.ts`, `Root.tsx`, `src/services.ts` | Arm split, picture and word rules by test. 10 real stills from real episodes rendered and looked at, full size and at tile size: words read at tile size, about 1.3 s each, 83 to 174 KB. Not yet seen on YouTube                  |

Terms it found on real scripts: Ocarina Short: "oot remake; oot remake switch 2; ocarina of time remake; ocarina of time switch 2". Silent Hill: "silent hill 2 remake". Resident Evil: "resident evil 4 capcom; resident evil 4 scrapped". FFXIV: "final fantasy xiv online; final fantasy xiv shutdown". Most scripts got none, which is right when autocomplete offers nothing the video covers. Weak ones remain ("gta 6 start"): harmless in tags.

Faults seen in the 10 stills, none blocking a test: one picture carries a speedrun timer the screen-text check missed (Resident Evil 4), Zelda's art crops its logo, and two GTA stories get the same controller photo. The hook words are the writers' and some are weak ("UPDATE FIRST", "WARPS CUT"): the thumbnail now depends on them, so the test also tests those. Stills are in the scratchpad at growthlev	humbs_out.

Overlap with other helpers: small additions to `src/pipeline.ts`, `src/routines.ts`, `src/render/Root.tsx`, `src/growthreport.ts`. The search line goes at the top of a Short's description, right after the keyword lead.

## Limits of all this

- 30 days, about 25,000 views, 15 subscribers. Any "per 1,000" figure rests on single digits.
- CTR by format comes from 43 of 48 table rows I could read, grouped by title. The factory's own grouping starts once `REACH_REPORT` is on.
- CTR figures were read once by hand from Studio. They are not stored anywhere yet.
- vidIQ has 0 credits until 17 Nov, so competitor data here comes from the earlier reports, not new runs.
- Third-party click-through benchmarks disagree; the only one I'd lean on is YouTube's own "half of videos between 2% and 10%", relayed through several sites.
- I didn't confirm whether end screens are set on the long videos.

## Sources

- [YouTube custom thumbnails for Shorts, Tubefilter, 24 July 2026](https://www.tubefilter.com/2026/07/24/youtube-shorts-custom-thumbnails-neal-mohan-feature-update/)
- [PPC Land on Shorts thumbnails](https://ppc.land/youtube-ends-2-year-wait-for-shorts-thumbnails-but-blocks-a-b-testing/)
- [YouTube Reporting API, channel reports](https://developers.google.com/youtube/reporting/v1/reports/channel_reports)
- [YouTube Help: automatic dubbing](https://support.google.com/youtube/answer/15569972)
- [Metricool 2026 YouTube study](https://metricool.com/youtube-trends/)
- [AIR Media-Tech, 18,000 channels](https://air.io/en/audience-growth/do-youtube-shorts-help-your-long-form-videos-grow-data-from-18000-channels)
- [Pre-launch GTA 6 settings pages are estimates, for example](https://grindout.com/gta-6/guides/best-settings)
- Internal: `reports/Pulse Gaming channel growth plan.md`, `reports/GTA VI launch plan.md`, `reports/Inspiration playlist forensics.md`, `reports/World class audit November 2026.md`

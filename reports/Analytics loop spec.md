# Analytics loop: build spec

Written 11 November 2026 from the first hand-run pass. The first report is at `C:\Claude\analytics\pulse\latest.md` and follows the shared format in `C:\Claude\analytics\README.md`. This file tells the builder exactly what the weekly job must do. Everything below was tried by hand on the Mac mini today, so the endpoints and field names are known to work unless marked otherwise.

## 1. What the job is

One factory job on the Mac mini, run weekly, that:

1. pulls the last 28 days of numbers from every platform it can reach,
2. matches each Short across platforms,
3. computes the same analysis as the first report,
4. writes `latest.md` plus a dated copy and a machine-readable JSON,
5. feeds a small, guarded set of results back into the factory (lessons text, posting choices, story scoring), and
6. lists proposals that need Martin's eye instead of applying them.

It makes no model calls for the numbers. One optional model call may write the "likely reason" sentences from the computed facts; if the budget is tight it is skipped and the reasons are templated.

## 2. Where it runs and how the report reaches the PC

- **Runs:** a new factory module on the Mac mini, `src/analyticsloop.ts`, started by the factory's own scheduler (same pattern as `weeklyDigest` and `digestDue` in `analytics.ts`: a "due" check on the tick, a marker row once sent). Weekly, Monday 09:00 UK, after the weekend's Shorts have their 24-hour readings. It may also be run by hand through a new admin endpoint `POST /admin/analytics-loop` (admin key), which the builder adds beside `/admin/channel-report` in `server.ts`.
- **It reads the factory's database through the running factory** (it is part of the factory process), never by opening PGlite from outside.
- **Writes on the Mac mini:**
  - `~/PulseFactory/factory/data/reports/analytics/latest.md`
  - `~/PulseFactory/factory/data/reports/analytics/YYYY-MM-DD.md` (kept, for week-on-week comparison)
  - `~/PulseFactory/factory/data/reports/analytics/latest.json` (every per-post row and every computed pattern, so next week's run and the command centre can compare without re-reading the markdown)
- **Reaching the PC:** the Mac does not push. The PC pulls. A PC scheduled task (Monday 09:30 UK, and again at 13:00 in case the Mac was late) runs:
  `scp pulse-mac:PulseFactory/factory/data/reports/analytics/latest.md C:\Claude\analytics\pulse\latest.md`
  and the same for `latest.json`. If the copy fails, the PC task leaves the old file in place and writes one line to `C:\Claude\analytics\pulse\status.json` (`{"pulled_at": ..., "ok": false, "error": ...}`), so the command centre can show the report is stale. The first line of `latest.md` carries the "Updated" time so staleness is visible to a reader too.
- **Heavy work:** none. No renders, no GPU. It does not need the orchestrator.

## 3. What it pulls, endpoint by endpoint

All secrets come from the factory's config and token files. Nothing is logged with a token in it. Every pull is wrapped so one platform failing does not stop the report; the report says which platform was missing and why.

### 3.1 YouTube (reachable)

Use the factory's stored login (it has the analytics scopes), not the env-var trio.

- **Already stored, no API cost:** `video_metrics` snapshots per episode at 1 h, 3 h, 24 h, 72 h, 7 d, plus `ctr`, `retention`, `reach`, `curve` rows. Episodes table gives lane, `script_json` (hook, title, story_type, game_title, is_rumour, loop_line), duration, live time, opening kind, rubric metrics.
- **One Analytics call per run** (what `/admin/channel-report?days=28` already does): per video `views, engagedViews, averageViewDuration, averageViewPercentage, subscribersGained, likes, comments, shares, estimatedMinutesWatched` for the 28 days.
- **Traffic source:** today the channel report returns traffic source for the top 40 videos only. Extend it to every Short live in the 28 days (dimension `insightTrafficSourceType`, filter by video, batched). This is YouTube Analytics API quota, not Data API quota; keep it to one batched query per 25 videos, about 6 queries a week.
- **Uploads list** (title, published time, duration, privacy, lifetime views) as already returned by the channel report.
- Quota guard: the whole YouTube part must stay under 200 Data API units a week. If the per-bucket quota guard says no, use stored snapshots only and say so in the report.

### 3.2 Instagram (reachable)

Base `https://graph.facebook.com/v21.0` (the `GRAPH` constant in `social/platforms.ts`), page token and `instagramAccountId` from `data/tokens/meta.json`.

- List: `GET /{ig-id}/media?fields=id,caption,media_type,media_product_type,timestamp,permalink,like_count,comments_count&limit=50`, paged until older than 28 days.
- Per Reel: `GET /{media-id}/insights?metric=views,reach,likes,comments,shares,saved,total_interactions,ig_reels_avg_watch_time,ig_reels_video_view_total_time`.
- Per feed post (the daily question posts, `media_product_type` FEED): the two `ig_reels_*` metrics are refused there, so ask for `views,reach,likes,comments,shares,saved,total_interactions` only. Today 9 feed posts returned nothing because the Reel metrics were asked for.
- Account: `GET /{ig-id}?fields=followers_count,media_count` and the daily account insights `metrics.ts` already captures (follows, reach, online followers).
- Cost today: 117 media, about 120 calls. Fine weekly. Prefer the readings `social_metrics` already holds where they exist and only call the API for the final (7-day or latest) reading.

### 3.3 TikTok through Buffer (reachable, new)

Buffer's GraphQL API at `https://api.buffer.com`, header `authorization: Bearer BUFFER_API_KEY`, channel `BUFFER_TIKTOK_CHANNEL`. This returns per-post statistics, including posts made in the TikTok app before Buffer was connected. It replaces the browser routine that needs Martin to press Run.

- Organisation id: `{ account { organizations { id } } }`.
- Posts: `query($i: PostsInput!, $a: String) { posts(first: 50, after: $a, input: $i) { pageInfo { hasNextPage endCursor } edges { node { id status via text sentAt externalLink metricsUpdatedAt metrics { type value unit } } } } }` with `input = { organizationId, filter: { channelIds: [channel] }, sort: [{ field: createdAt, direction: desc }] }`.
- Metric types returned for TikTok: `views, reach, reactions (likes), comments, shares, engagementRate, totalTimeWatched (minutes), averageTimeWatched (seconds)`.
- Period totals: `aggregatedPostMetrics(input: { organizationId, channelIds, startDateTime, endDateTime })`.
- Add a small reader `bufferPostStats()` next to `bufferPostVideo()` in `social/buffer.ts` and let `socialMetricsTick` store its rows in `social_metrics` under platform `tiktok` (post id `buffer:<id>`, which is what `bufferPostVideo` already returns, so the join to the crosspost event is exact for Buffer-made posts).
- Known limits: Buffer refreshes numbers about once a day (`metricsUpdatedAt`), so a post under a day old reads 0 and must be treated as "no reading yet", not as zero. Buffer has no follower count, no audience hours and no traffic source. Posts imported from the app can have an empty caption; those stay unmatched.
- The same Buffer account also holds another project's TikTok and X channels. Always filter by Pulse's channel id. Never read or post to the others.

### 3.4 Facebook (reachable, but the numbers are real zeros)

- List: `GET /{page-id}/video_reels?fields=id,description,created_time,length,permalink_url,views,post_id,likes.summary(true).limit(0),comments.summary(true).limit(0)&limit=50`.
- Per Reel: `GET /{video-id}/video_insights` with no metric list. It returns `blue_reels_play_count, fb_reels_total_plays, fb_reels_replay_count, post_video_avg_time_watched, post_video_view_time, post_video_followers, post_video_social_actions, post_video_retention_graph`.
- Page total: `GET /{page-id}/insights?metric=page_media_view&period=days_28` (17 on 11 November) and `fields=followers_count`.
- What was tried and does not work, so the builder does not repeat it: `total_video_views`, `total_video_impressions`, `total_video_10s_views`, `total_video_complete_views` and `post_impressions_unique` come back empty for Reels; `post_video_views` and `post_media_view` on the video id return an unknown error; post insights need the id written as `{page-id}_{post_id}`, and there `post_media_view` agrees with the Reel plays (0 or 1).
- Finding: 112 Reels, 12 plays in 28 days, by four separate measures. The reader is right; Facebook is not showing the Reels. Keep the weekly pull to the list call plus the Page total (2 to 4 calls) until the Page total passes 500 media views in 28 days, then turn the per-Reel calls back on.

### 3.5 Threads (not reachable for numbers)

`GET https://graph.threads.net/v1.0/me/threads?fields=id,timestamp,text` works (74 posts). `/{id}/insights` and `/me/threads_insights` answer "Application does not have permission for this action". The job lists post count only and reports "needs reconnect". After Martin reconnects with the insights permission, the existing reader in `metrics.ts` (`THREADS_MEDIA_METRICS`) works with no code change, and the job picks the rows up from `social_metrics`.

### 3.6 X and Bluesky

Not posting (`CROSSPOST_X=false`, Bluesky not connected). The job reports "off". If Buffer posting to X or Bluesky is turned on later, the same Buffer `posts` query returns their statistics with a different channel id, so no new reader is needed.

## 4. Matching the same Short across platforms

Key every row to the factory's episode id. In order of trust:

1. **Ledger match (exact).** The `events` table has a `crosspost` row per platform with the platform's post id. Instagram media id, Facebook video id, Threads id and `buffer:<id>` join directly. Use this whenever it exists.
2. **Title match.** Instagram captions and Facebook descriptions start with the YouTube title on the first line. Normalise (lower case, strip punctuation) and compare for equality; fall back to word overlap of 0.6 or more (shared words over all words, ignoring words of three letters or fewer).
3. **Caption match for TikTok posts with no ledger row.** TikTok captions are question-led and do not contain the title. Compare the caption (text before "Narrated") against each candidate's title, hook, headline, loop line and game title; accept the best candidate with 0.6 or more of the caption's words found, and only among Shorts that went live between 1 hour after and 8 days before the TikTok post. `captionSimilarity` and `matchTikTok` in `metrics.ts` already do most of this.
4. **Never guess.** Unmatched posts are counted and listed in the JSON, and left out of cross-platform analysis. Today's hand run matched 105 of 108 Reels, 108 of 112 Facebook Reels and 45 of 46 captioned TikTok posts by rules 2 and 3 alone.

Two Shorts on the same story (for example two GTA 6 on PC Shorts on 7 November) must stay separate: when two candidates both pass, prefer the one whose live time is closest before the post.

## 5. The analysis it computes

All on the matched table. Use the middle value (median) and counts, not averages, because one hit distorts an average.

**Per platform**

- Totals for the 28 days and against the previous run: posts, views, likes, comments, shares, saves, followers or subscribers gained.
- Winners: top 5 by views. Losers: bottom 5 that are at least 72 hours old.
- Breakout rate. A breakout is a post at 3 times the platform's 28-day median or more, at its 72-hour reading (today that means about 600 on YouTube, 420 on Instagram, 2,400 on TikTok; the first report used round figures of 1,000 on Instagram and 2,000 on TikTok for its test, keep those two for that test).
- Base audience: the middle 80% range of views, so "normal" is stated.

**Cross platform**

- Rank correlation (Spearman) of views between each pair of platforms.
- Rank gap per Short per platform (already in `analytics.ts`: `percentileRanks`, `rankGaps`, `platformLessons`), listing the Shorts that over- or under-performed their YouTube rank by 0.25 or more.

**What separates breakouts from the rest, per platform**

For each of these, the breakout rate and median views per group, with the group size printed beside it:

- lane (news, breaking, evergreen), story type, and format (why/how, ranked, deals, achievements, rumour)
- game or franchise (only groups of 3 or more)
- duration band (under 30 s, 30 to 34, 35 to 44, 45 to 59, 60 plus)
- title style (starts with why/how/can, contains a number, ends in a question mark) and the first line of the caption (question or statement)
- "stake for you" flag: title or hook contains you/your, or a size, price, date or count that affects the viewer
- posting hour and weekday in US Eastern, per platform, plus the gap after the YouTube publish
- opening kind (image or clip), rubric pacing numbers (events per minute, words per minute)
- watch signals: YouTube average viewed %, Instagram and TikTok average watch seconds and watch share (average watch divided by duration)
- early signals: YouTube views at 1 h and 3 h against 24 h; shares per 1,000 views on Instagram and TikTok

**Health checks (these found the two biggest problems in the first run)**

- Any platform whose median views for the last 7 days fell by half or more against the 21 days before.
- Any run of 3 or more posts in a row under one tenth of the platform median (the TikTok dead window of 7 and 8 November).
- Any platform with posts going out and under 50 views in 28 days in total (Facebook).
- Posts per day per platform, flagged when it passes the cap in section 7.

**Stating strength.** Every pattern line carries its sample size and one of three words:

- strong: 30 or more posts in the smaller group and the same direction as last week's run
- moderate: 15 to 29, or 30 plus but new this week
- weak: 8 to 14. Under 8 it is not stated as a pattern at all, only listed under "too few to judge".

## 6. How results feed back

Three tiers. Only the first is automatic.

### Tier 1: automatic, advice only

**Writers' lessons text.** Extend `socialLessons()` in `analytics.ts` (it already produces rank-gap lines and best hours for the editor and news writer) with at most six extra lines from the weekly JSON, each only when its pattern is strong or moderate:

- what each platform's breakouts shared this month (fandom, stake, number, length)
- the watch-time bar ("Reels that broke out were watched 13.6 s on average; the rest 7.9 s")
- formats to stop leaning on, with the count ("0 of 18 ranking and deals Reels broke out on Instagram")
- which Shorts brought subscribers, by format

The text stays advice ("advice, not rules" is already in the header). It never changes a hard rule in `shortrules.ts`. Lines drop out by themselves when the next run no longer supports them. The read-the-alerts habit stays: a wrong lesson is corrected by hand and the job must respect a `lessons_blocklist` in the JSON (phrases never to emit again).

### Tier 2: automatic, inside fixed bounds

**Which Shorts go to which platform.** In `social/crosspost.ts`, `nextForPlatform` and `nextForTikTok` choose what to post. Add an optional per-platform fit score read from the weekly JSON:

- TikTok already picks "the eligible Short with the most YouTube views per hour". Keep that, and add the fit flags (35 s or under, stake for you, strong-identity fandom) as a tie-breaker and as a boost of at most 25% on the ranking number.
- Instagram: allow the job to hold back a format (for example Shorts of 45 s or longer, or the deals format) only when that format has 30 or more posts and zero breakouts on that platform. A held format is retried with 1 post in 5 so the data never dries up.
- Never fewer than 2 posts a day on a platform that is healthy, never more than the caps in section 7.

**Posting hour.** `primeTimeDelay` and the per-platform delays in config (`CROSSPOST_*_DELAY`, `TIKTOK_FROM_HOUR`) already exist. The job may move a platform's posting window by at most 1 hour a week, only toward an hour block that has 15 or more posts and a breakout rate at least double the current block's. Today there is not enough per-hour data to move anything; the job should say so and leave the settings alone.

**Story picks and lanes.** The factory's scoring (`storymix.ts`, `cadence.ts`, `lanes.ts`, `bigstories.ts`) decides what gets made. Add one multiplier per (story type, format), default 1.0, bounded 0.85 to 1.15, moved by at most 0.05 a week, and only on strong evidence across YouTube 24-hour views (the main platform). Subscribers per 1,000 views counts double, because subscribers are the goal: today that favours why/how Shorts. Breaking news is never down-weighted by this (speed matters more than format), and the GTA beachhead plan and the two-news-slots rule from the growth research stay in force above it.

Every Tier 2 change is written to "Changes made" in `latest.md` with the date, the old value, the new value and the numbers behind it, and is logged as an event so it can be undone. A setting `ANALYTICS_LOOP_APPLY=false` turns Tier 2 off and leaves the job as report-only. It starts as false. Martin or the owning chat switches it on after two weekly reports look right.

### Tier 3: proposals only

Listed under "Changes made" as proposals, never applied by the job:

- **Titles and card packaging.** The job reports which title shapes and first-line styles won on each platform and may suggest per-platform caption openers. Any change to how cards, thumbnails, captions on screen or other visuals look needs Martin's approval on before-and-after frames first. Title wording tests go through the existing YouTube A/B route (`weeklytest.ts`, `titles.ts`), one test at a time.
- Target length changes (for example a 35-second cap for news Shorts).
- Pausing or cutting back a platform (Facebook today).
- Anything touching the long-video lane until it has 20 or more videos.

## 7. Guard rails

- **Real numbers only.** Every figure in the report comes from a platform reading stored in the JSON with its capture time. No estimates, no filled gaps. A platform that could not be read says "not read" with the reason.
- **Minimum samples.** No pattern under 8 posts. No automatic change under 30 posts in the smaller group. No per-platform lesson under 6 matched Shorts (`SOCIAL_MIN_SHORTS`, already in code). Breakout comparisons need at least 5 breakouts.
- **Age fairness.** Compare posts at the same age (24 h or 72 h reading), never lifetime against a day old. Posts under 72 hours old are left out of winners, losers and patterns.
- **One change per lever per week,** and one experiment at a time under "Next test", with its pass mark written before it starts.
- **Confounders named.** When two things changed together (shorter Shorts and GTA week both arrived on 6 to 10 November), the report says so and the pattern is capped at moderate.
- **Posting caps the job may never exceed:** TikTok 4 a day at least 90 minutes apart until the 7 and 8 November dead window is explained; Instagram 6 a day; Facebook 1 a day while the Page total is under 500 media views in 28 days.
- **Visuals never change without Martin's approval on before-and-after frames.**
- **No paid tools and no spend.** Buffer stays on the free plan and its API. No third-party analytics services. At most one small model call per run, inside the daily Claude budget, and skipped when the budget is short.
- **YouTube quota.** Under 200 Data API units a run; skip to stored snapshots when the quota guard refuses.
- **Privacy.** Never make a private video public. Private and unlisted uploads are left out of the report. No personal details in the report. Tokens never printed.
- **Other accounts.** The Buffer login also holds another project's channels; the job filters to Pulse's channel id and never touches the rest.
- **Lessons can be wrong.** Every lesson line carries the run date and drops out when unsupported. A hand-kept blocklist wins over the job.
- **Failure is quiet but visible.** If the job fails, the old `latest.md` stays, one alert goes to the alerts channel, and the PC's `status.json` shows the report is stale.

## 8. Report layout

Exactly the six sections of the shared README: Updated, Winners, Losers, Patterns, Changes made, Next test. Keep it to about two screens. Tables for winners; plain numbered lines for patterns, each ending with its evidence strength and sample size. Plain words, British English, US Eastern for posting hours, no em dashes. Under "Changes made", applied changes first (date, old, new, numbers), then proposals. "Next test" names one experiment, the pass mark and the date it will be judged; the following run must report its result before naming a new one.

The first test is already set in the first report: do "fit" Shorts (35 seconds or under, strong-identity fandom, a stake for the viewer or a number in the first line) break out at least twice as often on Instagram and TikTok, with 20 or more Shorts in each group. The builder needs to add the `fit` tag to each episode at crosspost time so the next run can judge it.

## 9. Which platforms are reachable

| Platform                       | Reachable today                                                                        | What is missing                         | The one action that unlocks it                                                                                                                         |
| ------------------------------ | -------------------------------------------------------------------------------------- | --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| YouTube Shorts and long videos | Yes                                                                                    | Traffic source beyond the top 40 videos | Builder: extend the channel report's traffic query to all videos in the period                                                                         |
| Instagram                      | Yes                                                                                    | Nothing                                 | None                                                                                                                                                   |
| TikTok                         | Yes, through Buffer's API (per-post views, reach, likes, comments, shares, watch time) | Follower count, audience hours          | None for post numbers. Follower count still needs the TikTok Studio routine or Martin reading it off the app                                           |
| Facebook                       | Yes, and the zeros are real (12 plays on 112 Reels)                                    | An audience                             | Martin, on the PC browser: open Meta Business Suite for the Pulse Gaming Page and check Page status and whether Reels are eligible for recommendations |
| Threads                        | No (post list only)                                                                    | All insights                            | Martin, on the Mac mini: open `http://localhost:8080/connect?account=threads` and approve, so the login gains the insights permission                  |
| X                              | No                                                                                     | Everything; posting is off              | Decide whether to post at all. If yes, connect Pulse's X account to Pulse's own Buffer login and the same Buffer query returns the numbers             |
| Bluesky                        | No                                                                                     | Everything; not connected               | Connect a Pulse Bluesky account (in the factory or through Buffer)                                                                                     |

## 10. Build order

1. `bufferPostStats()` reader and its `social_metrics` rows (unlocks TikTok without the browser routine).
2. The feed-post fix for Instagram insights and the full traffic-source query for YouTube.
3. `analyticsloop.ts`: pull, match, compute, write the three files. Report-only.
4. PC pull task and `status.json`.
5. Health checks and the alert.
6. Tier 1 lessons lines.
7. Tier 2 behind `ANALYTICS_LOOP_APPLY`, off by default.

Tests the builder should include: the matcher against the 11 November hand-matched set (save `latest.json` from the first automated run as a fixture), the strength labels at the sample-size boundaries, the "no reading yet" case for a Buffer post under a day old, and that a platform failure still produces a report.

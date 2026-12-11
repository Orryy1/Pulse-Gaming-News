# Community audit, November 2026

Written Thursday 5 November 2026. Measured over the 14 days to 4 Nov. Nothing here was posted, changed or switched on: the fixes are on branch `claude/community`, all off until the main chat turns them on.

## The short version

**Pulse has almost no community yet, and the two things most likely to start one were quietly not working.**

1. **Viewers cannot see the channel's first comments.** The factory posts a question under every video and logs it as done (64 in 14 days). On 68 of the 70 videos I checked, the public comment list does not show it, even though YouTube counts it ("1 Comment" above an empty list). I confirmed this signed out and in a different signed-in account. The only two showing are pinned. I do not yet know why: the fix below reports YouTube's own reason.
2. **People who answer us are ignored.** Replies from the channel do show, and at least 5 viewers have replied back to one. Those are the people most likely to become regulars. The factory never reads replies, so nobody answered them.
3. **Everywhere else is a broadcast with nobody home.** About 200 posts went out across Instagram, Facebook, Threads and TikTok. Followers: 6, 8, 0 and 12.

The honest scale: 42 YouTube subscribers, about 15,900 views on 71 videos in 14 days, and about 25 viewer comments. **At this size, "explosive growth" comes from the videos, not from community tools.** Community work here is about not wasting the few people who do turn up, and being ready for GTA VI, when the numbers may jump.

## Platform by platform

| Platform               | Posted in 14 days                                   | Followers                      | Views                            | Comments received                             | Answered      | What is wrong                                                                                                                                                                                                                                     |
| ---------------------- | --------------------------------------------------- | ------------------------------ | -------------------------------- | --------------------------------------------- | ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **YouTube**            | 71 public videos                                    | 42 subs                        | 15,885 (median 141)              | about 25 read by the factory                  | 9 of 25 (36%) | First comments hidden on 68 of 70. Replies to our replies unread.                                                                                                                                                                                 |
| **YouTube Posts tab**  | 3 polls, no other posts visible                     |                                |                                  |                                               |               | The poll routine has only run a few times. Last poll result on file had one winner at 100%, so very few voters. Three "community post" routine runs reported success (26, 28, 29 Oct) but no image post shows publicly now; I could not tell why. |
| **Instagram**          | 58 reels                                            | 6                              | 3,101 (median 118, one at 1,469) | 11                                            | 0             | Nothing reads or answers its comments.                                                                                                                                                                                                            |
| **Facebook**           | 61 reels, 12 picture posts                          | 8                              | 0 reported on all 68 reels       | 3 on reels, 0 on the 12 picture posts         | 0             | The zero looks too perfect, and I could not confirm it from the public page. Two daily posts were lost silently to "no pictures" (Dark Souls 3, Diablo 2).                                                                                        |
| **TikTok**             | 37 drafts to the owner's inbox                      | 12 (386 likes, 51 videos live) | no numbers                       | unknown                                       | 0             | The numbers routine has never recorded anything. Every post still needs his tap.                                                                                                                                                                  |
| **Threads**            | 41 posts, 87 earlier failures (all fixed by 29 Oct) | 0                              | no numbers                       | unknown                                       | 0             | Reading its numbers needs a reconnect, which needs his Instagram password. Signed out, the public page shows no posts, so I cannot confirm they are visible.                                                                                      |
| **X**                  | 0                                                   | 0                              |                                  |                                               |               | Account never signed in to Brave, routine off, API needs credits. Stays off as agreed.                                                                                                                                                            |
| **Bluesky**            | 0                                                   | 0                              |                                  |                                               |               | `pulsegmg.bsky.social` exists but is empty and has never been connected.                                                                                                                                                                          |
| **Discord**            | bots only                                           | 2 members                      |                                  | 0 messages from people in the public channels |               | A big server built for nobody: about 30 empty channels.                                                                                                                                                                                           |
| **Website**            | live, feed works                                    |                                | not measured                     |                                               |               | No newsletter sign-up anywhere on it.                                                                                                                                                                                                             |
| **Beehiiv / Substack** | 0 issues on both                                    |                                |                                  |                                               |               | Both feeds are empty. The automatic send does not appear to be running.                                                                                                                                                                           |

**How fast replies go:** polled every 5 to 15 minutes by design, and all the replies I saw were dated the same day as their comment. I could not measure minutes, because the public page only says "2 days ago" and the YouTube API key in the old `pulse-gaming/.env` has **expired**. The factory itself does not use that key. vidIQ has no credits until 17 Nov.

**Reply quality:** the words are good: specific and correct. The pattern is the problem: 5 of the last 9 opened with "Fair point" and all 9 ended on a question. That reads as a bot however good the content is. One real gap: "You guys use summon signs?" was skipped, and went on to draw three viewer replies.

**First comment quality (separate from hiding):** most said "What do you make of it?", while the video itself had just asked something better. Some were broken: "Which 3D Super Mario games game would you move" and "Our verdict: STEADY: a name".

**Tonight's TikTok socket error:** not a real problem. One in 14 days, and it retried and went through 97 seconds later. TikTok had 5 failures in total (four were TikTok's own gateway on 1 Nov). Facebook's 3 "fetch failed" were network blips. Only one duplicate in 14 days, on 23 Oct, before that was fixed.

**What each platform rewards:** the sources I found are mostly marketing blogs, not the platforms, and they disagree, so treat this as a rough guide.

- **YouTube Shorts:** watch time and completion matter more than comments. Early replies are recommended but unproven.
- **Instagram:** Mosseri named watch time, likes per reach and sends per reach as the top signals. That fits our own data: the fan-cause Mass Effect stories drew 11 of our 11 comments.
- **TikTok:** completion and rewatches.
- **Facebook and Threads:** I found nothing reliable.

Sources: [vidIQ](https://vidiq.com/blog/post/youtube-shorts-algorithm/), [Hootsuite](https://blog.hootsuite.com/social-media-algorithm/amp/), [Virlo](https://virlo.ai/blog/instagram-reels-algorithm-2026-decoded).

## What I built, and what is proven

All on `claude/community`, all off by default. All 1,218 tests pass, including 14 new ones with fake accounts. **None of it has run against a live account**, because I was told not to post, so real posting is unproven until switched on.

| Setting                  | What it does                                                                                                                                | Cost                                                | Proven how                                                                                                                                                        |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `FIRST_COMMENT_CHECK`    | Checks the public list for each new first comment, asks YouTube for its status when hidden, and warns once a week if most are hidden        | No Claude; 1 quota unit per hidden comment          | The reader ran on real videos and correctly told a pinned one from a hidden one                                                                                   |
| `FIRST_COMMENT_QUESTION` | The comment asks the video's own closing question and drops the broken wording                                                              | Free                                                | Run on the last 27 real scripts: 16 changed, all pass the pinned-comment rule. Example: "Will you replay Skyrim before Sentinel, or save Tamriel for Hammerfell?" |
| `REPLY_STYLE`            | No stock openers, not every reply ends on a question, says plainly that replies use AI help if sincerely asked, never claims to be a person | About the same                                      | Run on the 9 real replies                                                                                                                                         |
| `REPLY_FOLLOWUPS`        | Answers a viewer who replies to us, at most 3 of our replies in a thread                                                                    | 1 quota unit when a thread moves, plus 50 per reply | Fake accounts only                                                                                                                                                |
| `META_COMMENT_REPLIES`   | Same judgement for Instagram and Facebook comments, at most 4 per post and 10 per day                                                       | Claude only when a new comment exists               | Fake accounts only. Facebook may refuse if the login lacks a permission; it would log that and do nothing                                                         |
| `SOCIAL_SCOREBOARD`      | One line per platform in the Sunday report; the morning digest says what went quiet                                                         | Free                                                | Run on a copy of the real database                                                                                                                                |
| `ENGAGE_RETRY`           | Tries "Dark Souls III" as well as "Dark Souls 3", then one more topic, then tells him                                                       | At most one extra small call                        | Tests                                                                                                                                                             |
| `REQUESTS_FROM_SHORTS`   | Viewer requests also come from Shorts' comments, not only long videos                                                                       | Same daily call                                     | Tests                                                                                                                                                             |
| `LAUNCH_COMMUNITY_POSTS` | Four fixed, spoiler-free GTA VI posts, 18-21 Nov                                                                                            | Saves 4 calls                                       | Tests                                                                                                                                                             |

Also added: `/routine/pins`, which lists new first comments for the Studio routine to pin. The privacy notice gains one sentence covering the new replies.

**Claude cost:** comment judging ran 13 times in the last 7 days. I estimate under $0.05 a day with everything on, because it only runs when a new comment exists. That is an estimate, as the usage logs do not record prices.

## Ranked plan

1. **Find out why first comments are hidden** (main chat: `FIRST_COMMENT_CHECK=true`). It names YouTube's reason within a few hours.
2. **Pin the new first comment on each video** through the Mac Studio routine. This is the one thing seen to work, on 2 videos out of 2, but those two may not prove pinning is the cause. The routine's "never pin" line needs changing; wording is below.
3. **Turn on the reply fixes** (`REPLY_STYLE`, `REPLY_FOLLOWUPS`, `FIRST_COMMENT_QUESTION`) on the Mac after the move.
4. **Scoreboard and retry** (`SOCIAL_SCOREBOARD`, `ENGAGE_RETRY`, `REQUESTS_FROM_SHORTS`), before Sunday's report.
5. **Instagram and Facebook replies** (`META_COMMENT_REPLIES`). Low volume, low risk.
6. **GTA VI launch** (below).
7. **After launch, only if viewer comments reach about 10 a day:** a "you asked" slot in videos. There are too few comments today to feed one.

**Considered and not built:**

- **Discord:** 2 members, and the November plan already lists it as not now.
- **Newsletter:** nothing to send it to, and collaborations are parked. Decide after launch whether to connect or drop it.
- **More series:** the launch run and existing playlists cover this.
- **Bigger caption rewrites:** captions are already different per platform, and with 6 to 12 followers the difference would not show.

## GTA VI launch community plan (18-21 Nov)

This adds to `reports/GTA VI launch plan.md` and changes nothing in it. The browser routines still pause 18-20 Nov; everything below runs from the factory.

| Day        | Community post (15:00 UK, Facebook; Instagram too only if `ENGAGE_INSTAGRAM` is on) |
| ---------- | ----------------------------------------------------------------------------------- |
| Wed 18 Nov | "Story first, or lose a whole day exploring?"                                       |
| Thu 19 Nov | "What was the first thing you did in Leonida?"                                      |
| Fri 20 Nov | "GTA VI so far, in one word?"                                                       |
| Sat 21 Nov | "GTA VI after two days: how many out of 10?"                                        |

Every post asks for no spoilers. Replies to comments keep running during launch at the existing caps, which also protects upload quota. First comments ask each video's own question. The Sunday 22 Nov scoreboard gives the first honest before-and-after. No pinning happens on 18-20 Nov, since that routine is paused.

## Proposed settings (main chat applies, I did not touch `.env`)

```
FIRST_COMMENT_CHECK=true
FIRST_COMMENT_QUESTION=true
REPLY_STYLE=true
REPLY_FOLLOWUPS=true
SOCIAL_SCOREBOARD=true
ENGAGE_RETRY=true
REQUESTS_FROM_SHORTS=true
META_COMMENT_REPLIES=true
LAUNCH_COMMUNITY_POSTS=true
```

**Line for the Mac routine `pulse-related-video-links` (main chat):** "C. Open /routine/pins. For each item, open its url as Pulse Gaming, find the channel's own comment, use its menu to Pin, confirm, then open /routine/done?kind=pinned&key=VIDEO. If the comment does not appear for the channel either, report that and go on." This also means changing "never ... pin" in part B.

## Steps for Martin (only what I cannot do)

None of these block the fixes above, and all are optional.

1. **Threads numbers:** open http://localhost:8080/connect?account=threads and allow it. It needs his Instagram password.
2. **TikTok:** keep tapping the two daily drafts, or get the app audited at developers.tiktok.com to end the tapping.
3. **Bluesky:** low value, skip unless he wants it.
4. **X:** stays off until he recovers the account.
5. **Google Cloud:** renew the expired `YOUTUBE_API_KEY`, only if something old still needs it.

## How I measured, and what I could not

- **Sources:** a copy of the factory database, its logs, the local channel report, the public pages and the public comment lists of 70 videos.
- **Reading only:** nothing was posted, and I did not switch accounts.
- **Credentials:** I read the old project's `.env` in memory to try the YouTube key and to run the existing Discord count script. Nothing was printed or changed.
- **Not measured:** website traffic, TikTok and Threads views, Beehiiv and Substack subscribers, how many drafts he actually posted to TikTok, and reply speed in minutes.
- **Not known:** why first comments are hidden, and whether Facebook's zero views is real.

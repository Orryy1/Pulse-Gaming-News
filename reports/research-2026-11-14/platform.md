# Platform levers for Pulse Gaming (research, 14 Nov 2026)

Lens: YouTube (and other platform) features, algorithm changes and distribution levers from 2025 to Nov 2026 that a 50-subscriber channel can use. Each item says what exists in the factory (C:\PulseFactory\factory\src) before proposing anything. Sources are listed per section with dates. Where only third-party reporting exists, that is said.

Where Pulse stands (C:\Claude\analytics\pulse\status.json, 11 Nov): 49 subscribers, 41,042 Shorts views in 28 days, 1,770 long-video views across 7 long videos in 28 days, about 0.4 subscribers per 1,000 Shorts views.

---

## 0. The headline: the Partner Programme deadline and the maths

**What changed.** YouTube announced on 10 Aug 2026 that from **1 Feb 2027** new applicants need **1,000 subscribers plus 8,000 qualified watch hours in 365 days**, or 20 million qualified Shorts views in 90 days. Today the bar is 4,000 hours or 10 million Shorts views. Applications are judged against the thresholds in force when you apply. To get in on the 4,000-hour rule, the channel has to cross both bars **and press Apply by 31 Jan 2027**.

**What counts as qualified watch hours** (YouTube blog, 12 Aug 2026; Help answer 72851; Rene Ritchie, Creator Insider, 14 Aug 2026):

- Counts: public long-form videos (podcasts included) and **archived live streams**. Live watch time counts once the stream is kept as a public VOD.
- Does not count: **Shorts watch time** (made explicit Oct 2025; the two routes never add together), private, unlisted or deleted videos, ad views, and live streams that are not archived or are made unlisted.
- **Premieres:** no official page mentions them. A Premiere becomes an ordinary public long video, so its watch time should count like any upload. This is an inference, not a YouTube statement.
- **Embeds:** plays of a public video embedded on pulsegmg.com are normal views with normal watch time.

**The maths.** There are 78 days from 14 Nov to 31 Jan, so 4,000 hours means about **51 public long-form hours a day**. Pulse makes about 4 hours a day from long videos today (1,770 views in 28 days at a few minutes each). Uploaded videos alone cannot close that gap unless a documentary becomes a breakout hit. The 10-million Shorts route is about 80 times today's Shorts rate.

**The one route that can scale is archived live streams of the owner's GTA VI play on Pulse's YouTube channel**, starting at launch (19 Nov). Example: a 4-hour stream with 12 YouTube viewers on average produces about 48 hours that day, before anyone rewatches the archive. Launch week will bring the highest search demand GTA has ever had. Twitch has allowed simulcasting to YouTube since its Oct 2023 policy change. `liveclips/simulcast.ts` already prepares titles, descriptions and chapters, and checks read-only whether live is enabled. What is missing is the decision to stream to YouTube every day and keep every archive public.

**Fallback tier, unchanged after Feb 2027:** the expanded (fan-funding) YPP tier needs **500 subscribers, 3 public uploads in 90 days, and 3,000 watch hours in 12 months or 3 million Shorts views in 90 days**. It unlocks memberships, Super Chat, Super Thanks, Super Stickers and Shopping. It probably also unlocks **Hype**, because Hype requires "YPP, 500 to 500,000 subscribers" (Help answer 15509925), which should include the expanded tier. Check this in Studio. Reports from Aug 2026 say the fan-funding and Shopping thresholds are not changing in 2027.

**Also before 31 Jan 2027:** any channel already in YPP must accept the new terms modules in Studio. If Pulse joins in January, accept them straight away.

Sources:

- [YouTube blog, qualified watch hours and Shorts views, 12 Aug 2026](https://blog.youtube/news-and-events/youtube-monetization-qualified-watch-hours-shorts-views/)
- [YouTube Help 72851, YPP eligibility](https://support.google.com/youtube/answer/72851)
- [PPC Land on Ritchie's 14 Aug 2026 explainer](https://ppc.land/shorts-watched-as-ads-do-not-count-toward-youtubes-20-million-view-bar/)
- [OutlierKit, two clauses and application timing](https://outlierkit.com/resources/youtube-partner-program-changes-2027/)
- [Newscast Studio, 10 Aug 2026](https://www.newscaststudio.com/2026/08/10/youtube-partner-program-monetization-changes-2027/)
- [AIR, Aug 2026 summary: fan funding unchanged, Premium Lite split](https://air.io/en/trending/qualified-views-localized-thumbnail-tools-and-ypp-overhaul-august-2026)
- [AIR YPP guide, expanded tier](https://air.io/en/monetization/youtube-partner-program-requirements-2026-the-complete-guide)

---

## 1. How the 2026 recommendation system treats a new channel

Source: Todd Beaupré (senior director, growth and discovery) with Rene Ritchie, Creator Insider, 1 Sep 2026, as reported by PPC Land and OutlierKit.

- Home is "pulled" for each viewer, per session: "Each viewer gets a different ranking." There are no fixed signal weights.
- A channel with no viewer history is ranked by **matching each video's topic to viewers' stated interests**. If no interested audience responds, impressions stop. The system is "very video-centric" and does not pin a channel to one category.
- Performance is learned per audience and is **not judged on the first hour**.
- Subscribers do not decide a video's fate. Even strong videos get about 10% click-through or less from the subscriber feed.
- Home performance matters most for Home. Traffic from embeds and outside links carries less weight there.

Other 2026 changes that matter:

- **Originality in Shorts (YouTube blog, about 30 Sep 2026; Android Authority, 2 Oct):** Shorts re-uploaded from other creators "without meaningful additions" now get less reach. "Minor technical edits or template-based changes" do not count as meaningful. Original commentary, editing and storytelling do. Pulse narrates everything, but **trailer-led Shorts with thin narration are now a reach risk**, separate from Content ID.
- **Views counted from first play (since 24 Aug 2026)** for the public counter. Engaged views still drive the YPP Shorts count, click-through, retention and earnings, so judge Shorts on engaged views.
- **Feed controls (Jul 2026):** viewers now have a heart instead of thumbs, plus "Not interested" and "Don't recommend this channel". Negative feedback is easier to give, which raises the cost of repetitive or slop-looking uploads.
- **YouTube search filter for Shorts or long-form (Jan 2026):** Shorts now compete in their own search tab.
- **Shorts on TV:** 2 billion monthly TV hours, a Shorts destination on YouTube TV (Jul 2026) and "structured Shorts series on TV" (Sep 2026).

What this means for Pulse: every Short is judged on its own topic match and response, so topic choice and the first 2 seconds matter more than posting volume. Breadth is not penalised, but a coherent audience (GTA and big franchises) gives the system a clear interest group to test against.

Sources:

- [PPC Land, Beaupré, 1 Sep 2026](https://ppc.land/subscribers-skip-90-of-uploads-in-their-feed-youtube-director-says/)
- [OutlierKit, Browse feed 2026](https://outlierkit.com/resources/youtube-browse-feed-niche-creators-2026/)
- [Android Authority, 2 Oct 2026](https://www.androidauthority.com/youtube-shorts-promoting-original-content-reposts-3718668/)
- [AIR, Sep 2026](https://air.io/en/trending/live-auto-dubbing-made-on-youtube-and-more-september-2026)
- [OutlierKit, July 2026 changes](https://outlierkit.com/blog/youtube-updates-july-2026)

---

## 2. Inauthentic and mass-produced content: 2026 enforcement and what keeps an AI-assisted channel safe

**Timeline:**

- **15 Jul 2025:** "repetitious content" was renamed "inauthentic content". YouTube called it a "minor update". It targets "mass-produced or repetitive" videos, for example narrated stories and slideshows with only superficial differences.
- **Jan 2026:** Neal Mohan's letter (21 Jan) made reducing "AI slop" a 2026 priority by extending the spam and clickbait systems, and said "AI will remain a tool for expression, not a replacement." Reports say 16 large slop channels (35 million subscribers combined) were terminated soon after. That figure comes from a Kapwing study via a secondary source.
- **16 Jul 2026:** the YPP guideline was clarified into three demonetisable categories:
  1. generic or template content with little variation between uploads, whether made with AI, CGI or templates;
  2. unsatisfying or off-putting content, including derivative tutorials and manipulative or distressing bait;
  3. AI personas giving health, finance or legal advice.
     Enforcement is channel-level: a channel with "excessive amounts" of such content is removed from YPP. YouTube's head of trust and safety said AI "can actually allow people to make a lot of videos. Sometimes those videos are great."
- Faceless creators report automated, at-scale flags (The Next Web, 15 Jun 2026). The risk is real for a high-volume automated channel.

**What keeps Pulse safe.** The YPP review is a human look at the channel as a whole, so it should see:

1. **Visible variety between uploads.** Different formats, structures and openings, not one template with games swapped in. The factory's rules on repeated shapes and its originality checks (`originality.ts`, `authenticity.ts`) are the right defence. Keep the daily mix varied: news, Why, rankings, documentaries, and the owner's real GTA play.
2. **A human element on the channel.** The owner's real gameplay and streams are the strongest proof of authenticity Pulse has. Put GTA series episodes and archived streams prominently on the channel page before applying.
3. **Added value over source footage.** Commentary, analysis and takes ("friend voice"), never thin trailer re-cuts. This also protects reach under the Oct 2026 originality change.
4. **Honest disclosure.** `containsSyntheticMedia` is already set on upload (`youtube/upload.ts`). The altered-content label only applies to realistic synthetic people or events. A synthetic narrator voice alone generally does not need it. Keep it accurate rather than ticked on everything. AI-voice disclosure in descriptions is good practice.
5. **Volume matched to quality.** Many Shorts a day from a 50-subscriber channel looks like mass production to both reviewers and viewers. Fewer, stronger Shorts with distinct shapes is safer.
6. **Before applying (target mid to late January):** hide or delete weak, near-identical early uploads, clean up the channel page and check that no videos have Content ID claims that look like re-uploads.

Sources:

- [ThePrint, Jul 2025](https://theprint.in/world/youtube-cracks-down-on-inauthentic-content-with-monetisation-policy-update-what-new-guidelines-say/2691562)
- [Net Influencer, rename clarification](https://www.netinfluencer.com/youtube-clarifies-july-15-policy-update-repetitious-content-rebranded-as-inauthentic-content/)
- [eWeek, Mohan letter Jan 2026](https://www.eweek.com/news/youtube-ai-slop-crackdown-creators/)
- [Tubefilter, 21 Jan 2026](https://www.tubefilter.com/2026/01/21/neal-mohans-2026-letter-to-creators-a-lot-of-ai-a-tiktok-shop-competitor-and-beautifully-produced-tv-to-compete-with-netflix/)
- [The Desk, Jul 2026](https://thedesk.net/2026/07/youtube-clamps-down-low-quality-ai-slop/)
- [OutlierKit, Jul 2026](https://outlierkit.com/blog/youtube-updates-july-2026)
- [The Next Web, 15 Jun 2026](https://thenextweb.com/news/youtube-ai-slop-crackdown-faceless-creators-collateral-damage)

---

## 3. Feature by feature: status, what Pulse has, and the proposal

### 3.1 Live streams (and archived live): the biggest lever

- **Status:** archived streams count toward the 4,000 hours. Vertical live streams appear in the Shorts feed (scheduled streams and Premieres do not). Dual-format streaming (vertical and horizontal at once) is testing or rolling out. **AI highlight-to-Shorts drafts** from streams are in Studio (announced Sep 2025). Practice Mode for vertical live has been live since Aug 2026. Go Live Together, live auto-dubbing and Live Showdowns arrive in early 2027. Gifts now work on horizontal streams.
- **Pulse has:** `liveclips/` (Twitch recorder, moment detector and near-live Shorts; LIVE_CLIPS is off by default), `liveclips/simulcast.ts` and `tools/simulcast-prep.ts` (text only, read-only eligibility check), and `streamasks/`.
- **Propose:**
  1. **Simulcast every GTA VI stream to Pulse's YouTube channel from 19 Nov and keep every archive public.** This is the only realistic way to 4,000 hours by 31 Jan.
  2. Name each archive for search ("GTA 6 Day 3: First Heist, Full Playthrough"), give it chapters from the VOD index (already built) and add it to a "GTA 6 Full Playthrough" playlist so viewers move from one archive to the next.
  3. Use YouTube's built-in highlight drafts alongside `liveclips` as a second source of clips, at no cost.
  4. Pin a live-chat line pointing to the daily GTA Short series.
  5. YouTube archives streams up to 12 hours long; split anything longer.

### 3.2 Premieres

- **Status:** no 2026 changes found. A Premiere is a public long video, so watch time counts (inference). It cannot be hyped while live and cannot be A/B tested until it ends. It does not appear in the vertical live feed.
- **Pulse has:** nothing (the only "premiere" in the code is in `sceneindex`).
- **Propose:** premiere each **documentary** at the evening US slot with a countdown, and post a Short teaser the day before that links to the premiere page. This turns the first hour into a shared event with live chat, which a 50-subscriber channel can still fill from its Discord. Low cost, moderate value. Skip it for the GTA dailies.

### 3.3 Shorts to long: related video, collabs, remix, search, series

- **Related video link:** one per Short, any video from the same channel, **Studio only**. The Data API cannot set it (vendor docs from Vizard, Opus and Post Bridge, 2026). **Pulse has it:** `funnel.ts` runs a narrow test that sets or clears it via the Studio routine, and `youtube/longlink.ts` points Why Shorts to a related long video in the last line and pinned comment. **Propose:** point every GTA daily Short at **the archived stream it was cut from** (live footage behind it is the strongest Shorts-to-long match) and at the GTA playlist. Measure "Shorts to long" in Insights per link target.
- **Shorts series (seasons and episodes):** playlists can be organised as series with seasons, episodes, sequential playback and next-episode prompts, including on TV. This reached YPP creators in Jul 2026 and was announced for everyone at Made on YouTube on 23 Sep 2026, with a staged rollout. Reports say a Shorts series playlist must contain only Shorts (vertical or square, 3 minutes or under). **Pulse has** `seriesplaylists.ts` and `series.ts` (series playlists, no series features). **Propose:** turn the GTA VI daily series into a **Shorts series** ("GTA 6 Diaries, Season 1") the moment Studio offers it. Check in Studio under Content > Playlists > series features. This is the platform's own binge feature, made for exactly this format.
- **Collabs (co-authors, Sep 2025):** up to 5 creators on one video or Short, **shown to all participants' audiences**, revenue to the uploader. **Pulse has** no use of it. Partner outreach was parked by the owner on 1 Nov. **Propose (later):** when outreach resumes, a co-authored GTA VI Short or stream with a similar-size GTA creator is the cheapest audience swap there is.
- **Remix and AI "Reimagine" (Mar 2026):** remixes link back to the original. **Propose:** leave remix enabled on Pulse Shorts. Remixes by others are free backlinks. No build needed.
- **Search:** YouTube search has a separate Shorts tab since Jan 2026. **Pulse has** the search lane (`searchq/`, SEARCH_SHORTS). **Propose:** keep titles in searchers' own words. For long videos, write chapter titles as search queries.
- **Shorts length and claims:** Shorts can run 3 minutes, but Shorts over 1 minute with an active Content ID claim are blocked globally (policy since Oct 2024). Keep trailer-heavy Shorts under 60 seconds.

### 3.4 Hype

- **Status:** YPP channels with 500 to 500,000 subscribers; long videos only, in their first 7 days; viewers get 3 free hypes a week; points go on weekly country leaderboards; paid hypes with Jewels.
- **Pulse has:** `youtube/hype.ts` (HYPE_ASK off until eligible). That is correct.
- **Propose:** flip HYPE_ASK on automatically the day Studio shows Hype. The 500-subscriber expanded tier is likely enough. A GTA documentary in the GTA VI launch window with even 20 hypes could chart on a country leaderboard, which is a discovery surface built for small channels.

### 3.5 A/B testing: titles, thumbnails, now whole cuts

- **Status:** "A/B test titles & thumbnails" (Help answer 16391400) tests up to 3 variants for up to 2 weeks and picks the winner by **watch time share**, not click-through. Desktop Studio only. Needs advanced features, not YPP. Not available for Shorts or for Premieres until they end. Over 15 million tests have been run (Sep 2025). At Made on YouTube (23 Sep 2026): **video cut testing** (up to 3 cuts, judged by retention; the Creator Insider demo of 25 Sep shows it for Shorts hooks too), "coming soon", and **dynamic thumbnails** (YouTube serves 3 thumbnails to different audience segments).
- **Pulse has:** a Studio routine (`pulse-studio-abtest`) with a back-catalogue queue (`backcatalogue.ts`, data/abtests/pending.json).
- **Propose:**
  1. When cut testing appears in Studio, **test Shorts hooks** (the first 2 seconds), not just titles. This is the variable that matters most for Shorts, and the factory can already render alternative openings cheaply.
  2. Run title tests on every documentary and GTA archive, never on Premieres before they end.
  3. At low traffic, tests take the full 2 weeks to reach a verdict. Do not judge them early.

### 3.6 Multi-language audio and auto-dubbing

- **Status:** open to all creators since Feb 2026, in **27 languages**. "Expressive Speech" in 8 languages. Lip sync is in testing. Help answer 15569972 says it is on by default for eligible creators, with manual review available. YouTube says it does not hurt discovery, and over 6 million daily viewers watch at least 10 minutes of dubbed content (Dec 2025). **Localised thumbnails per audio language** are rolling out since Aug 2026 (advanced features). Real-time live dubbing pilot in early 2027.
- **Pulse has:** `editorial/localize.ts` (title and description localisations, LOCALIZE_LANGUAGES). The owner switched translated titles off on 11 Nov.
- **Propose:** low priority, and the owner's choice. Long documentaries are where dubs pay off (Spanish and Portuguese gaming audiences are large). If the owner allows it, keep auto-dub on for documentaries only, with manual review. It costs nothing to run.

### 3.7 Podcasts and RSS

- **Status:** marking a playlist as a podcast adds a Podcasts tab, makes it eligible for YouTube Music and puts it in podcast discovery (PPC Land, 2 Oct 2025). Podcast watch time counts toward YPP hours (blog, Aug 2026). RSS ingestion is audio-first (static cover-art video) and performs worse than native video. There is no YouTube-to-RSS output.
- **Pulse has:** nothing on the YouTube side. `web/site.ts` already publishes an RSS feed and sitemaps for the website.
- **Propose:** designate the **documentary playlist** (and perhaps the GTA archives) as a podcast. It costs nothing and opens YouTube Music and podcast shelves. Long gaming documentaries are listened to like podcasts. Do not use RSS ingestion.

### 3.8 Community posts, polls and Communities

- **Status:** the tab is now called Posts. There is no subscriber minimum, only advanced features. Image polls and quizzes are available. Posts show in Home and Subscriptions. Image posts in the Shorts feed count as views since 1 Jul 2026 but report separately and do **not** count as qualified Shorts views. Communities (subscriber forums) are open to everyone with Posts access since Jun 2025 and can be managed on desktop since Jul 2026. There is still no Data API for posts.
- **Pulse has:** `social/community.ts`, `social/poll.ts` (weekly poll via Studio), `social/launchcommunity.ts`.
- **Propose:** during GTA VI launch week, post daily **image polls and quizzes** ("Which mission next on stream?"). That ties Posts to the stream and pulls viewers into the live chat and archives. Consider opening **Communities** once there are a few hundred subscribers. Not before then, because an empty forum looks dead.

### 3.9 Inspiration tab, Ask Studio and YouTube's AI tools

- **Status:** the Inspiration tab is **being deprecated from Aug 2026** in favour of **Ask Studio** (Help answer 15575509). Ask Studio summarises comments, explains channel data and brainstorms ideas. Since Sep 2026 it also gives draft feedback, Research, Insights and thumbnail generation, and a mobile version is coming. Thumbnail refresh for old videos arrives early 2027. Analytics was renamed **Insights** in Jul 2026, with AI cards (Channel Summary, Content Patterns, Audience Loyalty) and a new **Co-Viewed** metric. The **Research** tab shows what viewers search for, including gaps.
- **Pulse has:** references to "inspiration" in config and long rules, no Studio scraping of it, and its own analytics loop.
- **Propose:** a weekly Studio routine (the browser routines already exist) that reads **Research** (search gaps for GTA 6 and tracked games) and the **Co-Viewed** channels into the search lane and the topic ranker. That is first-party demand data at no API cost. Drop anything that depends on the Inspiration tab.

### 3.10 Channel memberships and courses

- **Memberships:** need YPP; the expanded 500-subscriber tier is enough. A Memberships hub for viewers has been live since Sep 2026. **Propose:** when Pulse reaches the expanded tier, a single cheap tier ("GTA crew") with member-only polls and an emoji in stream chat. Small, but stream-friendly.
- **Courses:** a paid, YPP-gated, education-focused feature. Not relevant to Pulse.

### 3.11 Google Search, Discover and AI answers

- **Status:** YouTube is the most-cited domain in Google AI Overviews and AI Mode in 2026 vendor studies, which are directional and volatile. About **94% of citations go to long-form, not Shorts**. Most citations point at a **timestamp or chapter**. Descriptions that summarise the video and list chapters seem to help. Google Discover now shows **creator posts, Shorts and YouTube videos from creators users follow** (2025-26, smaller outlets). Google TV has a "Short videos for you" row.
- **Pulse has:** `youtube/chapters.ts`, VideoObject schema and sitemaps on pulsegmg.com (`web/site.ts`), IndexNow.
- **Propose:**
  1. Give every documentary and GTA archive **question-style chapters** ("Why GTA 6 is set in Vice City") and a 150 to 300 word summary description. That shape is what AI Overviews cite.
  2. **Embed each long video in a matching pulsegmg.com article.** Embedded plays are real public watch time, and the site already gets Google News and Discover traffic.
  3. Verify pulsegmg.com and the YouTube channel as the same entity (sameAs links) so Discover can show "follow" previews.

### 3.12 YouTube APIs for automation (what is and is not possible)

- **Possible (already used):** `videos.insert` with `containsSyntheticMedia`, `publishAt`, `defaultAudioLanguage`, localizations, `thumbnails.set`, captions, playlists, comments and pinned replies, plus Analytics and Reporting APIs.
- **New in 2026:** quota is split into **separate buckets for `videos.insert` and `search.list`** (reported effective 1 Jun 2026). Uploads no longer drain the general quota. The factory already plans per-bucket quota (memory: backups and security). There is a new `videos.batchGetStats` method. API Terms were updated on 3 Jun 2026, with a revision on 15 Oct 2026. Re-check the revision history for anything new.
- **Not possible through the API (Studio browser routines only):** related video on Shorts, Posts and polls, A/B tests, Hype, Shorts series settings, the podcast flag (check), game title, collaborator invites, auto-dub review. Pulse already handles the first three through Studio routines.
- **Game title field (Gaming category):** links a video to YouTube's auto-generated game page (Help answer 9076561). It is set in Studio. **Check that every upload has the right game set.** Grep found `gameTitle` only in pipeline job data, not as a YouTube field. If the API cannot set it, add it to the Studio routine. This is cheap and puts Pulse videos on the game's own page during GTA VI launch.

Sources:

- [YouTube Help 15509925, Hype](https://support.google.com/youtube/answer/15509925)
- [YouTube Help 16391400, A/B tests](https://support.google.com/youtube/answer/16391400?hl=en)
- [PPC Land, video cut tests, 25 Sep 2026](https://ppc.land/youtube-to-test-up-to-3-versions-of-one-video-on-real-viewers-shorts-too/)
- [Tubefilter, Made on YouTube, 23 Sep 2026](https://www.tubefilter.com/2026/09/23/made-on-youtube-2026-ai-personalization-creator-tools/amp/)
- [Google, Made on YouTube 2026](https://blog.google/products-and-platforms/products/youtube/made-on-youtube-updates-2026/)
- [Digital Trends, Shorts series](https://www.digitaltrends.com/home-theater/youtube-is-giving-shorts-a-tv-sized-makeover-complete-with-seasons-episodes-and-sequential-playback/)
- [Tubefilter, Shorts series, 24 Sep 2026](https://www.tubefilter.com/2026/09/24/made-on-youtube-shorts-series-microdramas/amp/)
- [TechCrunch, collabs, Sep 2025](https://techcrunch.com/2025/09/16/youtube-rolls-out-studio-updates-likeness-detection-lip-synced-dubs-creator-collabs-and-more/)
- [Newscast Studio, AI remix, Mar 2026](https://www.newscaststudio.com/2026/03/26/youtube-rolls-out-ai-remix-tool-creator-partnerships-platform/)
- [YouTube Help 15569972, auto dubbing](https://support.google.com/youtube/answer/15569972)
- [Social Media Today, auto-dub to all, Feb 2026](https://www.socialmediatoday.com/news/youtube-expands-auto-dubbing-to-all-creators/811375/)
- [PPC Land, podcast paths, Oct 2025](https://ppc.land/youtube-podcast-setup-two-distinct-paths-for-creators/)
- [Lindsey Gamble, Posts access](https://www.lindseygamble.com/blog/youtube-expands-access-to-community-posts-adds-new-features)
- [PPC Land, Communities to all](https://ppc.land/youtube-expands-communities-feature-to-all-eligible-creators/)
- [YouTube Help 15575509, Inspiration tab](https://support.google.com/youtube/answer/15575509?hl=en-GB)
- [YouTube Help 16291691, Ask Studio](https://support.google.com/youtube/answer/16291691)
- [BrightEdge, AI citations of YouTube](https://help.brightedge.com/resources/weekly-ai-search-insights/google-ai-overviews-chatgpt-youtube-citations)
- [Digiday, LLMs cite YouTube](https://digiday.com/marketing/in-graphic-detail-llms-keep-citing-youtube-in-search-results/)
- [Notebookcheck, Discover shows creators' Shorts](https://www.notebookcheck.net/Google-s-Discover-feed-will-now-show-social-media-posts-and-YouTube-Shorts-from-creators-you-follow.1117342.0.html)
- [YouTube Data API revision history](https://developers.google.com/youtube/data/revision_history)
- [Vizard, related video not in API](https://help.vizard.ai/en/articles/13643189-can-i-add-a-link-to-my-long-form-youtube-video-when-publishing-shorts-via-vizard)
- [Opus, link Shorts to original](https://help.opus.pro/docs/article/link-shorts-to-original-video)
- [YouTube Help 9076561, game pages](https://support.google.com/youtube/answer/9076561?hl=en)
- [Tribune, AI stream highlights, Sep 2025](https://tribune.com.pk/story/2567348/youtube-introduces-ai-powered-tool-to-automatically-generate-stream-highlights)
- [Tubefilter, vertical live Practice Mode, Aug 2026](https://www.tubefilter.com/2026/08/06/youtube-shorts-practice-mode-for-vertical-live-launch/)
- [PPC Land, dual streaming](https://ppc.land/encoders-gain-youtube-dual-streaming-as-vertical-feed-lacks-5-of-9-features/)

---

## 4. Other platforms (short)

- **Instagram Trial Reels:** shown to non-followers first; Meta's figures say 80% of creators who use them see more non-follower reach. **Supported in the Content Publishing API** through the optional `trial_params` (graduation MANUAL or SS_PERFORMANCE; Meta changelog, Nov or Dec 2025). Reported limits: an account Instagram has enabled for trials, possibly 1,000+ followers, and about 20 a day through the API (third-party). **Pulse has** no `trial_params` anywhere (grep). **Propose:** post the experimental half of Pulse's Reels as trials with SS_PERFORMANCE, so weak ones never reach followers. This is a small change in `social/crosspost.ts` if the account is eligible.
- **Instagram "AI-generated profile" label (Sep 2026):** required only for profiles featuring an AI-generated person. Pulse uses AI tools but has no AI persona, so no label is needed.
- **TikTok:** Creator Rewards needs 10,000 followers, 100,000 views in 30 days and videos over 1 minute (terms updated 20 Jul 2026). Comment polls with up to 5 options launched globally in Aug 2026. **Propose:** a comment poll on GTA Shorts (via the TikTok Studio browser routine) to feed `streamasks`.
- **Facebook:** paused by the owner on 11 Nov (12 plays from 112 Reels). No change proposed.

Sources:

- [Meta Instagram Platform changelog](https://developers.facebook.com/docs/instagram-platform/changelog)
- [Ayrshare, Instagram trial reels API](https://www.ayrshare.com/docs/apis/post/social-networks/instagram)
- [Postfa.st, Trial Reels 2026](https://postfa.st/blog/instagram-trial-reels)
- [AIR, Sep 2026 (Instagram label)](https://air.io/en/trending/live-auto-dubbing-made-on-youtube-and-more-september-2026)
- [AIR, Aug 2026 (TikTok comment polls)](https://air.io/en/trending/qualified-views-localized-thumbnail-tools-and-ypp-overhaul-august-2026)
- [Postfa.st, TikTok monetisation 2026](https://postfa.st/blog/tiktok-monetization-requirements)

---

## 5. Ranked levers for Pulse (impact on 1,000 subscribers and 4,000 hours by 31 Jan)

1. **Simulcast the owner's daily GTA VI streams to YouTube and keep every archive public.** This is the only route with enough hours (about 51 a day needed). Also add searchable titles, chapters from the VOD index and a playlist. Exists: simulcast text prep. New: making it a daily habit.
2. **Apply before 1 Feb 2027.** The bar doubles to 8,000 hours from that date. Set a dated check (mid-January) and clean up the channel against the inauthentic-content rules before applying. Fallback: the 500-subscriber, 3,000-hour expanded tier, which does not change.
3. **Make the GTA dailies a Shorts series**, with each Short's related video pointing at the stream archive it came from. Exists: series playlists and the funnel test. New: series features and stream-archive link targets.
4. **Inauthentic-content hygiene and the originality change.** Visible variety, the owner's real play on the channel page, commentary over thin trailer cuts, and fewer but more distinct Shorts. This protects reach now and the YPP review later.
5. **Search and AI-answer packaging for long videos:** question-style chapters, summary descriptions and pulsegmg.com article embeds. Embedded plays are public watch time. Exists: chapters, VideoObject. New: embed each long video in its article.
6. **Test hooks, not just titles**, when Studio's video cut testing arrives. Keep running title tests on documentaries and archives. Exists: the A/B routine.
7. **Hype and the expanded-tier extras switched on the day Pulse reaches 500 subscribers in YPP.** HYPE_ASK, memberships and Super Chat on streams. A GTA documentary in launch week could reach a Hype leaderboard. Exists: `hype.ts`.
8. **Cheap first-party demand and placement:** a weekly Ask Studio Research and Co-Viewed read into the search lane, the game title set on every upload, the documentary playlist marked as a podcast, Premieres for documentaries, and Instagram Trial Reels through `trial_params`.

Not worth building now: courses, RSS podcast ingestion, Communities before a few hundred subscribers, and collaborations (parked by the owner).

**Uncertain, check in Studio:**

- whether Pulse has Shorts series features yet;
- whether the expanded tier unlocks Hype;
- whether the game title can be set through the API;
- auto-dub status on the channel;
- Instagram trial-reel eligibility.

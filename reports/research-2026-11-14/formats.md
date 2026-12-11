# Format innovation research, 14 Nov 2026

Lens: which formats broke out in 2025 to 2026, especially faceless and small gaming channels, and which of them Pulse Gaming should adopt. Pulse has 50 subscribers. Its "why" Shorts convert about 6x better than news Shorts. GTA 6 Day N, made from the owner's own streams, starts 19 Nov.

Sources: vidIQ outliers, channel search and channel videos (pulled 14 Nov 2026), plus web search. Most web results were vendor blogs, so claims from them are marked as opinion. The vidIQ numbers are measured.

---

## 1. What the factory already has (checked in C:\PulseFactory\factory\src)

I didn't want to propose things that already exist, so here is what is there:

| Innovation area               | Already built                                                                                                                                                                                                                  | Gap                                                                                                                                                  |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Serial and cliffhanger Shorts | `series.ts` (The Why, The GTA File, Buy Wait or Skip, news control, GTA Daily tags), `nextpart.ts` (a spoken next-part line only when the next part is already planned), `seriesplaylists.ts`, `seriesstrip.ts`                | No running tally or scoreboard across episodes. Each episode stands alone, so there is nothing to collect.                                           |
| Myth-busting                  | `streamasks/` gathers questions, claims and myths from press, Reddit and comments, and the miner marks them proved or disproved from the owner's VODs. `gtadaily.ts` says Day N covers systems, map, tests, secrets and myths. | No verdict design (PROVED or BUSTED stamp), no fixed title shape, and no comparison with older GTA games.                                            |
| Audience-driven formats       | `social/poll.ts` runs a weekly poll that picks the next long ranking. `commentreply.ts` makes "You asked..." Shorts with the comment card on screen, but **COMMENT_REPLY_SHORTS is off**.                                      | The poll steers a weekly long video, not a fast Short. Nothing links a viewer's comment to the owner's next stream and then to a Short the next day. |
| Maps and visual explainers    | `render/places.ts` + `MapMoment.tsx` show real-world places for documentaries                                                                                                                                                  | There is no map of Leonida, the GTA 6 game world. Nothing draws a route or shows a measurement on the game map.                                      |
| Data from gameplay            | None. Grep found no "measured", stopwatch, telemetry or counter format.                                                                                                                                                        | The whole data-from-gameplay area is missing.                                                                                                        |
| Persona                       | `editorial/voice.ts` has the "friend" voice, which uses "I" for takes                                                                                                                                                          | No named recurring segment or character identity.                                                                                                    |
| Speed                         | Hunt cadence, breaking lane, newsroom miss report                                                                                                                                                                              | Speed is about news. Nothing tests a patch or a viral claim on the owner's stream the same night.                                                    |
| Prediction and receipts       | `voice.ts` uses "we" for things Pulse said before                                                                                                                                                                              | No ledger that grades predictions or leaks against what really happened.                                                                             |

---

## 2. What broke out, with examples

### A. "What happens if... in every GTA game": test plus comparison Shorts (the strongest pattern found)

**The GTA Scientist** (@thegtascientist): faceless, channel created 16 Jun 2026, now **78,000 subscribers and 99.8M views across 298 Shorts in 5 months**, +24% subscribers in the last 30 days (vidIQ). Its top Shorts:

- "What Happens If You Jump Off a Bike RIGHT Before Hitting a Cop in Every GTA Game?" 10 Aug 2026, **14.5M views**, 215x breakout
- "...Enter a Car Across a Small Gap Between Buildings in Every GTA Game?" 12 Jul, **10.5M**
- "What Happens If Car Doors Crash Into Each Other in EVERY GTA Game?" 19 Jun, **8.5M**, 147x
- "What Happens When You Crouch Inside a Pool in Every GTA Game?" 12 Aug, **5.1M**
- "Can The Flash Really Run on Water in GTA Games?" 24 Jun, **4.7M**

The pattern:

- every title has the same shape: "What happens if [specific action] in every GTA game?"
- one physical experiment, run in each game in order (III, VC, SA, IV, V), so you watch for the result and for how each game compares
- about 60 to 80 s long, posted 2 to 3 times a day
- the persona is the channel name ("Scientist"), so nobody has to appear on camera

Other myth and test Shorts that broke out:

- **Blakifur**, "R6 Siege Myth Busting pt. 4", 29 Aug 2026: 3.9M views on 114K subscribers, 20x. It is a numbered series.
- **NightCityShorts**, "Busting WILD Myths in Cyberpunk 2077", 31 Oct 2026: 1.5M views on 21K subscribers, 11x.
- **NukeSnippets**, "Busting Fallout 4 Myths": 940K. **GameShortsSphere** ran three Skyrim myth Shorts at 265K to 488K each. Both are faceless channels that keep one game per channel.
- Small GTA 6 channels are already doing tests: **FJK | GTA** (111 subscribers), "Why Was This GTA 6 Street So Much Busier The Second Time?", 11 Nov: 15.7K, 8.5x. **TmarTn2**, "GTA 6 Storms Can Actually DAMAGE Your Plane!": 277K.

**For Pulse:** this is the GTA 6 Day N format, sharpened. The owner owns GTA VI. If he also streams GTA V, every test becomes "GTA 6 vs GTA 5", a comparison that sells itself. A spoiler-free systems test fits the Day N rule.

### B. "I measured every X": data journalism from gameplay

vidIQ's long-form outliers show that small channels that measure something get huge breakout scores:

- **Sgrigz** (1.4K subscribers), "Which Duck Life Skill is the Least Important?", Aug 2026: **161.6K views, 390x**
- **Exiled_Shade** (8.6K), "Old SARY NEVER CLEAR with Frame Windows Counter", Apr 2026: **172.9K, 202x**
- **Pants** (2.2K), "How Many Controls Does ULTRAKILL Require?", Sep 2026: **98.8K, 123x**
- **FastKlingy** (2.5K), "How Stats ACTUALLY Work In CrossWorlds", Dec 2025: **137.9K**
- **Stelmo98**, "How Long is the Sonic vs Shadow Boss Fight?", Oct 2026: 67.9K
- **Bombin** (24K, GB), "How Much Difference Does +1 +2 in Attribute Actually Make?": 45.4K, 9.9x
- Outside gaming: Joel Hunter's "Will I lose money doing DoorDash if I accept every order?", Nov 2026: 639K, and "How much does $30 do to an empty Hellcat" at 688x. In both, one measured question carries a whole Short.

The pattern:

- the question can be answered with a number
- the method is shown on screen (a stopwatch, a counter, a frame counter)
- the answer arrives as a reveal at the end, which holds retention

People subscribe because the channel becomes the place where the answers come from.

**GTA 6 ideas** (all systems, no story spoilers):

- how long it takes to drive across Leonida
- how many NPCs are on Ocean Drive at 2am versus 2pm
- how long the cops search after you lose them
- how many hits a car takes before it explodes, GTA 6 against GTA 5
- how far you can swim

The factory would need an on-screen meter, counter and timer graphic, plus a result card.

### C. Maps and visual explainers

- **Glooby** (39K subscribers), "The GTA 6 Map Is Impossible", 25 Oct 2026: **1.7M views**, 5.6x, about 1,000 views an hour
- **ABTW** (8.3K), "The Entire GTA 6 Map Explained (All Locations)", 1 Nov 2026: **452K**, 50x
- **Side Quest Theories** (403 subscribers), "GTA 6's Map vs EVERY open-world game", 30 Oct: 13.7K, 132x
- **Saukko505** (24.6K), "How Big is the Leaked GTA 6 map?": 251K
- **RoddyGames** (14.1K), the Short "GTA 6 Looks So Real Rockstar Had to Change Time Itself", 8 Nov: **1.3M, 32x**. A "why" explainer about a game system, which is exactly Pulse's best-converting shape.

The pattern: a "why" or "how big" question answered with a map you can see. Demand for the map peaks at launch. Pulse's map component only knows real-world places. If it learned Leonida, routes from the owner's footage could be drawn onto the game map, which ties formats B and C together.

### D. Audience-driven: "you voted, I did it"

- **Ivy de Boon** (3.3K subscribers), "You voted how much to cut off... Here's what I did", Sep 2026: **486K, 33x**. She repeated it on 10 Nov.
- **deme** (99K), "I Let Chat Vote For My Next Vtuber Model": 768K
- **Actions TV Show** (1.5K): "You vote what happens next, I create it!": 45K, 31x

The pattern: the vote happens in public (a community poll or the comments), and the result is delivered fast and named back to the voters. Viewers come back to see their choice play out, and that is a reason to subscribe. Pulse has a weekly poll, but it feeds a long ranking days later. For GTA 6 Day N, a "you pick tomorrow's test" poll whose winner the owner streams that night closes the loop in 24 hours. Comment-reply Shorts, with the commenter's handle on screen, do the same at the level of one viewer.

### E. Serials, numbered counters and lore

- Numbered series compound: **Brooksy**, "Did You Know That in Valorant? Part 45", 405K. **Blakifur**'s myth busting is on "pt. 4". **Mr Wonder**'s "Did you know? #3" got 241K on 9.3K subscribers.
- Lore Shorts with a "why" question: **TanjiroLore**, "Why is Daisy's face split into two halves...", 857K, 21x. **Pezz - Tale Teller**, Final Fantasy X lore at 3:00 long, 207K, 19x. **CelebFunTrack**: 1.8M, 75x.
- Practitioner guides (opinion, not data) say consistent episode names ("[Niche] Myth #N") build a habit of coming back, and that cliffhanger Shorts convert better. I found no hard data behind the cliffhanger claim.
- Pulse already has the series and the next-part line. What is missing is a **visible running tally**, such as "Leonida myths: 9 proved, 6 busted" or "Day 12". It makes the series feel collectible and gives late arrivals a reason to binge.

### F. Persona for faceless channels

The faceless channels that grew fastest use a persona-as-brand rather than an animated character: The GTA Scientist, "The Los Santos Loop" (SN Gaming Zone, +32% subscribers in 30 days), "Syrax" (Minecraft facts). Web sources describe a 2026 shift from one-off AI clips to recurring characters and worlds (vendor opinion). The same sources say YouTube is tightening rules on templated mass-produced content, so the persona must carry real testing, not just a logo.

**For Pulse:** a named recurring segment, such as "The Pulse Lab" for tests or "Receipts" for graded leaks, with its own sting and verdict card. The friend voice stays the narrator. That gives viewers something to name, and subscribing is a bet on that named thing coming back.

### G. Speed as a moat

**Reforge Gaming** (74K subscribers, +7% in 30 days) runs a daily live talk show at 9am ET plus about 50 Shorts a month. Its Shorts drew **8.0M views in 30 days**, for example "GTA 6: 210GB and a Media Lockdown" (148K) and "The GTA 6 120Hz Leak is Hiding the PSSR Story" (146K). The pattern is first with a take, every weekday at a fixed time.

The Reuters Institute's Digital News Report 2025 (17 Jun 2025) found social video news use rose from 52% (2020) to 65% (2025), and US weekly video news viewing from 55% to 72%. Creators are taking news share from outlets.

**For Pulse:** speed already exists for news. The new edge is speed with proof. When a GTA 6 patch, a viral clip or a "you can do X" claim breaks, the owner tests it on that night's stream and the Short goes out the next morning. Big outlets can't test on stream that fast, and news-only rivals have no footage.

### H. Receipts and prediction ledgers (an open niche found by its absence)

There are many "everything we know" and leak videos (Saukko505's leaked-map videos, Pooborama's "GTA 6's LEAKED Map Is Absolutely MASSIVE" at 41K). From 19 Nov they can all be checked. I found no channel grading pre-launch leaks against the real game. Pulse's GTA File and stream asks already hold the leak claims, each labelled as a rumour. "Every GTA 6 leak, graded on stream" turns those labels into payoffs, and building trust is how a news channel earns subscribers.

---

## 3. Why people subscribe to small gaming channels (synthesis)

1. **They can name what they will get next.** A named series, a fixed title shape, a numbered episode. The invideo FAQ (Jul 2026) and other practitioners say the same, and every breakout above shows it: GTA Scientist, Blakifur pt. 4, Brooksy Part 45.
2. **They had a part in it.** Their vote, their comment, their question answered (Ivy de Boon, deme).
3. **The channel owns a question type.** "What happens if" (GTA Scientist), "How long / how many" (the measurement channels), "Why" (Pulse's own data: 6x).
4. **Payoff in later episodes.** Running tallies, receipts and "Day N" give returning viewers a reason to come back.
5. **Consistency.** Daily or several times a day at fixed times (Reforge at 9am ET, GTA Scientist 2 to 3 a day).

Pulse's own number fits: "why" Shorts convert 6x because they own a question type. News is interchangeable.

---

## 4. Ranked format innovations for Pulse

| #   | Format                                                                                                                        | Builds on                                                                            | New work                                                                       |
| --- | ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------ |
| 1   | **"What happens if... GTA 6 vs GTA 5"** test Shorts inside Day N, with a fixed title shape and a two-game split-screen result | gtadaily, streamasks                                                                 | Title template, split-screen layout, verdict card. Owner streams GTA V too.    |
| 2   | **"Receipts": every GTA 6 leak and preview claim graded on stream** (proved, busted, half true)                               | GTA File, streamasks rumour labels, miner                                            | Grading card and a "graded" status. The window is launch weeks only.           |
| 3   | **"I measured it"** data Shorts with on-screen timer, counter or meter and a number reveal                                    | gameplay lane, owner footage                                                         | Meter, counter and timer graphic, measurement fields in the stream-asks schema |
| 4   | **"You asked, I tested" in 24 h**: a comment or poll picks tonight's stream test and the Short credits the handle             | commentreply.ts (turn on COMMENT_REPLY_SHORTS), poll.ts, streamasks "viewers" source | A daily Short-level poll, and comment asks fed into tonight's stream list      |
| 5   | **Running season tally** on every series Short ("Myths: 9 proved, 6 busted", "Day 12")                                        | seriesstrip, nextpart                                                                | A counter in the series strip and a playlist cover                             |
| 6   | **Leonida map explainers**: "why" and "how big" answered with routes drawn on the game map                                    | MapMoment, The Why                                                                   | A Leonida map layer, and route lines from footage                              |
| 7   | **Named segment persona** ("The Pulse Lab" sting and look) for tests and receipts                                             | brand kit, friend voice                                                              | A sting and a lab-style card system                                            |
| 8   | **Proof-speed**: a patch or viral claim tested on that night's stream, Short out next morning                                 | breaking lane, streamasks                                                            | A fast-track flag from the breaking lane to tonight's stream list              |

Guardrails:

- the spoiler window stays in force
- rumours keep their labels
- the friend voice stays, with no invented experiences: the owner really plays, so "I tested" is true only for footage from his own streams
- the format trial in `formats.ts` judges each format on its own results, and should also track subscribers per 1,000 views, not just 24-hour views

## Sources

- vidIQ outliers, channel search and channel videos, 14 Nov 2026 (credits used: about 60)
- [vidIQ: faceless channel ideas 2026](https://vidiq.com/blog/post/youtube-channel-ideas-without-showing-your-face/)
- [invideo FAQ: why viewers watch but never subscribe](https://invideo.io/faq/why-do-most-youtube-viewers-watch-your-videos-but-never/)
- [Lilach Bullock: why channels ask you to subscribe](https://www.lilachbullock.com/why-youtube-channels-ask-you-to-subscribe/)
- [Reuters Institute DNR 2025 summary (reporterzy.info)](https://reporterzy.info/en/5101,influencers-and-social-video-rule-information-digital-news-report-2025)
- [Tubefilter: YouTube Gaming 8.8bn watch hours in 2025](https://www.tubefilter.com/2026/03/05/youtube-gaming-hit-8-8-billion-hours-of-watchtime-in-2025/)
- [OpenArt: AI channel ideas (recurring characters)](https://openart.ai/blog/ai-youtube-channel-ideas/)
- [Overseeros: AI character bible](https://www.overseeros.com/blog/ai-character-bible-faceless-youtube)
- [fluxnote: Shorts to subscribers 2026](https://fluxnote.io/guides/youtube-shorts-to-subscribers-strategy-2026)
- [CapCut: serialised cliffhanger Shorts](https://www.capcut.com/create/serialized-cliffhanger-shorts-multi-part-video-series)
- [vidIQ: Shorts algorithm 2026](https://vidiq.com/blog/post/youtube-shorts-algorithm/)

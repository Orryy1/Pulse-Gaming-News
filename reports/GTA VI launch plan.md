# GTA VI launch plan

Written Wednesday 4 November 2026. All times are UK (GMT) unless marked. Code is on branch `claude/gta-launch`, head `4039ec1f0`: not live until the main chat merges it. Nothing here has been uploaded, scheduled or changed on any live account.

## The top lines

1. **New Zealand midnight is real, on Xbox too.** Rockstar says the game unlocks at local midnight in every region, on both consoles. So 11:00 UK on Wed 18 Nov stands, but only if the Xbox's location is set to New Zealand. Neither Rockstar nor Microsoft mentions doing that, and it may lock the setting for three months. Fallback: UK midnight, 00:00 on Thu 19 Nov.
2. **Why the Maze Bank stunt was skipped: nobody tapped.** The reviewer liked it (7 out of 10), it was rendered and posted to Discord at 10:36 on 27 Oct, with no phone alert, in a busy alerts channel (Discord's tab shows 828 unread today). After 48 hours it expired. The same happened to two other clips. It was not rejected on quality.
3. **The reviewer is not too strict.** 19 clips were really 11 different moments (one bug doubled eight of them). Three were kept and the other eight, when I looked at the frames, were rightly dropped: maps, walking, taxis, a quad ride. Lowering the bar from 7 to 6 would have added none. The real faults were elsewhere and are fixed on the branch.
4. **Those kept Shorts had two faults nobody had seen:** 2.5 to 4.7 seconds of black from a stream teleport (the rooftop Short opened on it) and an ending cut before the payoff. Fixed: on the Maze Bank clip the new cut has zero black frames and now reaches the fall past the tower.
5. **Twenty planned Shorts and two long videos are ready to run** in `factory/launch_run.json`. A plain calendar entry could not do this: the factory refuses the same game twice in 14 days. The fix is built and tested, and it is off until the main chat sets it.
6. **The rule that needs care:** Rockstar's policy allows gameplay uploads but describes that permission as non-commercial, and reserves the right to take anything down. Pulse is not yet monetised, so it fits today. It will need a decision before monetisation.

**Not proven yet:** the New Zealand trick for this game (only tried on the day); how GTA VI behaves with Xbox capture (only known on the day); a real clip going through the changed lane to Discord (needs the merge, then the rehearsal below); the 21 Nov long video using test results (the fact check needs a change, see "The long videos"). vidIQ has **0 credits until 17 Nov**, so demand evidence comes from YouTube's search page, autocomplete and our own numbers.

## Facts, checked against sources

| Fact            | What the source says                                                                                                                                                                                                         | Source                                                                                                                                                                                                                                                                                                                                            |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Launch          | Thu 19 Nov 2026, PS5 and Xbox Series X\|S, midnight local in all regions on both consoles                                                                                                                                    | [Rockstar Support, 3 Nov](https://support.rockstargames.com/articles/29jV3Cv2cCgvwM1XgtMO5o/grand-theft-auto-vi-regional-pre-load-and-release-times-on-playstation-5-and-xbox-series-x-or-s)                                                                                                                                                      |
| Pre-load        | Xbox: one moment worldwide, 00:00 GMT Tue 10 Nov (7 p.m. ET on 9 Nov). PS5: midnight local on 10 Nov. Digital pre-orders pre-load at once                                                                                    | [Rockstar Newswire, 3 Nov](https://www.rockstargames.com/newswire/article/k4ak9okk485712/grand-theft-auto-vi-pre-load-begins-on-november-10), [Kotaku](https://kotaku.com/gta-6-pre-load-times-install-size-and-global-release-times-confirmed-2000752787)                                                                                        |
| Size            | Up to 212 GB depending on device; no per-console figures. About half an Xbox Series S's storage                                                                                                                              | Newswire, Kotaku                                                                                                                                                                                                                                                                                                                                  |
| Boxed copies    | From 12 Nov, a download code and no disc                                                                                                                                                                                     | Newswire; [Rockstar, June](https://www.rockstargames.com/newswire/article/5171972o3ak5oa/pre-order-grand-theft-auto-vi-on-june-25)                                                                                                                                                                                                                |
| Order of unlock | NZ 11:00 on 18 Nov, Australia 13:00, Japan and Korea 15:00, India 18:30, CET Europe 23:00, UK 00:00 on 19 Nov, US East 05:00, Mexico 06:00. Kotaku's table; its clock figures read as UTC, and Rockstar itself says only midnight local | Kotaku                                                                                                                                                                                                                                                                                                                                            |
| Online and PC   | Rockstar calls it a single player experience; no online mode or PC date announced                                                                                                                                            | Rockstar June; [Hitmarker on Zelnick](https://hitmarker.net/news/take-two-ceo-comments-on-why-gta-vi-was-not-announced-for-pc-903138)                                                                                                                                                                                                             |
| Price           | $79.99 and $99.99 Ultimate (secondary outlets; I did not read Rockstar's store page)                                                                                                                                         | [Pure Xbox](https://www.purexbox.com/news/2026/06/gta-6-costs-usd80-described-as-a-single-player-experience)                                                                                                                                                                                                                                      |
| Frame rate      | Rob Nelson reportedly said consoles run at 30 fps, with 60 undecided; Rockstar has announced no 60 mode                                                                                                                      | [Kotaku](https://kotaku.com/gta-6-will-be-30fps-at-launch-rockstar-reportedly-not-sure-about-60fps-performance-mode-2000729032), [Tom's Hardware](https://www.tomshardware.com/video-games/grand-theft-auto-6-will-run-at-only-30-fps-on-consoles-at-launch-no-performance-mode-promised-even-the-souped-up-ps5-pro-might-not-get-60-fps-support) |
| Free map        | Printable poster and Leonida map on the official site on 19 Nov; all purchases before 20 Nov get the Vintage Vice City Pack                                                                                                  | Rockstar Newswire, Nov and June                                                                                                                                                                                                                                                                                                                   |

**The New Zealand route on Xbox.** Unofficial, in two guides: Settings, System, Language & location, set New Zealand, restart ([Insider Gaming, 4 Nov](https://insider-gaming.com/how-to-play-gta-6-early-xbox-new-zealand-trick/), [BGR, 15 Sep](https://www.bgr.com/2259294/xbox-series-x-get-early-access-gta-6/)). BGR says Microsoft limits location changes to one every three months, so he may not be able to switch back until February. Pure Xbox has reported the same habit on past games ([2023](https://purexbox.com/news/2023/02/xbox-owners-are-moving-to-new-zealand-again-for-hogwarts-legacy)). [GTA Boom](https://www.gtaboom.com/gta-6-release-times-when-it-unlocks-in-your-region-and-how-to-play-early-da2c) warns that the PlayStation windows do not prove Xbox follows them, and that was before Rockstar's 3 Nov statement. **Decision:** he sets it at 10:30 on 18 Nov, not before. Pulse never tells viewers to do this.

**Review scores.** Reported for 18 Nov, about 6 to 7 a.m. ET, so 11:00 to 12:00 UK; Rockstar has not confirmed it ([Dot Esports](https://dotesports.com/gta/news/gta-6-review-embargo-date), [Beebom](https://beebom.com/gta-6-review-embargo-date-revealed/)). The news lane handles it. Take-Two's results are in our calendar for 9 Nov at 4:30 p.m. ET; **I could not confirm that date** from a search.

## Rockstar's and YouTube's rules

From [Rockstar's policy page](https://support.rockstargames.com/articles/200153756/Policy-on-posting-copyrighted-Rockstar-Games-material), last updated January 2025. It is general, not written for GTA VI; I found nothing GTA VI-specific and no separate Take-Two creator policy.

| Rule (paraphrased)                                                                                                                                                                             | What Pulse does                                                                                                                                                                                                                                                                                                        |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fans may upload gameplay, but the permission is described as non-commercial (no money through the footage, no promotion of a product or service), and Take-Two can remove anything at any time | **Today Pulse is under the Partner Programme bar, so it fits.** Before monetisation, the main chat raises it with the owner. The Leonida contract's line "Rockstar allows monetised gameplay videos" is not what this page says; the owner should know. **Decision: no affiliate links on any Short with his footage** |
| Footage from leaked copies before the official release date comes down, whatever the source, including early unboxings                                                                         | No leaks ever. No boxed-copy opening before launch                                                                                                                                                                                                                                                                     |
| Spoilers: the ending, edited cutscene compilations, big story reveals; isolated cinematics come down. Cutscenes are fine inside a full play-through                                            | Mechanics only; the reviewer rejects cutscenes and plot. Unsure cases go nowhere; the address for asking is copyright@take2games.com                                                                                                                                                                                   |
| In-game TV and comedy shown alone                                                                                                                                                              | Not posted alone                                                                                                                                                                                                                                                                                                       |
| Cheating: glitches for money, exploits, mod menus                                                                                                                                              | Never a money-glitch topic, though "gta 6 money glitch" tops autocomplete                                                                                                                                                                                                                                              |
| Unauthorised mods and ports                                                                                                                                                                    | None                                                                                                                                                                                                                                                                                                                   |

**Is an 18 Nov clip "pre-release"?** His copy is a retail copy and New Zealand is an official release, so I read it as not a leak. But "official release date" is not defined and he is in the UK. **Decision:** first own footage goes public at the **21:00 slot on 18 Nov**, ten hours after New Zealand, when US viewers are at 4 p.m. ET and cannot yet play. The main chat runs a go or no-go at 20:30: if big NZ and Australian uploads are being taken down, or Rockstar says anything, hold to 00:05 on 19 Nov (UK release).

**YouTube.** Since 17 Nov 2025 gaming videos with realistic human characters in mass violence against non-combatants, or torture, can be age-restricted, which ends monetisation and reach ([Mondaq](https://www.mondaq.com/unitedstates/gaming/1700392/youtube-tightens-age-restrictions-on-violent-and-gambling-related-gaming-content), [Vice](https://www.vice.com/en/article/gta-6-videos-might-get-demonetized-under-youtubes-new-policy-update/)). How it applies to GTA VI is unclear. Duration and zoom reportedly matter. The reviewer now passes over such clips.

**Licensed music.** The radio can trigger Content ID. GTA VI's radio and album have been promoted heavily by Rockstar, and I have no evidence of how claims will behave. The card warns when radio is heard; he records with the radio off or on talk.

## What viewers are asking

GrandGecko's 36-minute guide reached 1.66M views by midday today. The forensic section is in `scratchpad\inspo_work\sec_gecko.md`.

| Theme in 833 comments (keyword count, rough) | Comments           | Note                                                                                     |
| -------------------------------------------- | ------------------ | ---------------------------------------------------------------------------------------- |
| Launch date and times                        | 101                |                                                                                          |
| Online                                       | 98 to 99           | Second biggest, 505 likes; the argument itself is the engagement                         |
| Story and characters                         | 94                 | We avoid plot                                                                            |
| Price, editions                              | 58 to 70           | Regional complaints                                                                      |
| PS5 or Xbox                                  | 65                 | Includes "do I need online on Xbox to play the story?", unanswered by any source I found |
| Cars, money, PC, cops, map                   | 44, 41, 35, 33, 32 |                                                                                          |
| Length                                       | 21                 | No source I could read for an hours figure, so no Short yet                              |

Specific questions worth a test: what happens when a car runs out of fuel; what happens to the weapons in a car you wreck; how long you survive at six stars. Its own pinned question, what will you do first, drew 41 personal answers.

## Demand evidence (measured today)

Top 5 videos' views uploaded this week for the search term, plus whether YouTube autocomplete offers it. **Read these as rough:** one big video (T5G's 1.27M) matches many terms, and the page favours long videos. Shorts-only results were thin, and most big GTA 6 Shorts this week are about the South Park gameplay.

| Term                            | Top 5 this week | Autocomplete                                    |
| ------------------------------- | --------------- | ----------------------------------------------- |
| gta 6 pc release                | 4.79M           | yes, many                                       |
| gta 6 map size                  | 4.34M           | yes, including "vs rdr2"                        |
| gta 6 online                    | 4.31M           | yes                                             |
| gta 6 reviews                   | 4.29M           | yes                                             |
| gta 6 before you play           | 2.56M           | near, "when can you play", "everything we know" |
| gta 6 xbox series s             | 2.39M           | yes, "vs ps5", "vs x"                           |
| gta 6 release time              | 2.19M           | yes, "launch time live"                         |
| gta 6 file size                 | 1.94M           | yes                                             |
| gta 6 60fps                     | 1.43M           | yes, with one 292K Short                        |
| gta 6 preload                   | 1.29M           | yes                                             |
| gta 6 first thing to do         | 1.21M           | yes                                             |
| gta 6 price                     | 1.16M           | yes                                             |
| gta 6 wanted system cops        | 659K            | yes                                             |
| gta 6 ultimate edition worth it | 162K            | yes                                             |
| gta 6 new zealand trick         | 67K             | yes                                             |

**Our own record:** GTA news Shorts have done 7 to 709 views; the two GTA long videos 87 and 435. "Why Rockstar Never Made a San Andreas Sequel" remains our best (83% watched, most subscribers). Being honest: this plan aims for subscribers and one real shot, and nothing here promises GrandGecko's numbers.

## The run of Shorts, day by day

All are Why Shorts in the existing slots, written and fact-checked as usual, in `launch_run.json`. From 6 to 9 Nov the 12:00 slot stays with the editor and other games. Rockstar footage stays at about 10 seconds a Short. Hooks are the suggested openers; the writer may reword them.

| Date           | Slot  | Topic                                                                                                                     | Hook                                                   | Why this one                                              |
| -------------- | ----- | ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ | --------------------------------------------------------- |
| Fri 6          | 18:30 | The map size Rockstar never gave                                                                                          | Rockstar never told you GTA 6's map size.              | 4.34M; GrandGecko's long payoff                           |
| Sat 7          | 18:30 | No online on day one                                                                                                      | You won't get a new GTA Online on day one.             | 4.31M; 98 comments                                        |
| Sun 8          | 18:30 | Why PC waits, in Take-Two's words                                                                                         | Take-Two says PC can be half the sales.                | 4.79M                                                     |
| Mon 9          | 18:30 | Xbox pre-load starts tonight in the US                                                                                    | If you're on Xbox, your GTA 6 download starts tonight. | 1.29M; only true today                                    |
| Tue 10         | 12:00 | Will 212 GB fit?                                                                                                          | GTA 6 could take half your Xbox Series S.              | 1.94M                                                     |
| Tue 10         | 18:30 | Series S: what is known                                                                                                   | You bought a Series S. Should you worry about GTA 6?   | 2.39M                                                     |
| Wed 11         | 18:30 | 30 fps, as reported                                                                                                       | Rockstar hasn't promised you 60 fps in GTA 6.          | 1.43M                                                     |
| Thu 12         | 12:00 | The box has no disc                                                                                                       | Open your GTA 6 box and there's no disc.               | Boxes today; 18 comments                                  |
| Thu 12         | 18:30 | Why $80                                                                                                                   | You'll pay more for GTA 6 than any GTA before it.      | 1.16M; 58+ comments                                       |
| Fri 13         | 18:30 | Five claims checked (points to tonight's video)                                                                           | Half of what you've heard about GTA 6 is unconfirmed.  | The trailer for the long video                            |
| Sat 14         | 18:30 | Ultimate: your extra $20                                                                                                  | Your extra $20 in GTA 6 buys you this.                 | 162K, clear buying intent                                 |
| Sun 15         | 18:30 | Why New Zealand goes first                                                                                                | New Zealand plays GTA 6 hours before you do.           | 2.19M                                                     |
| Mon 16         | 12:00 | The cops, as reported                                                                                                     | Your GTA 5 escape habits may not work in GTA 6.        | 659K; sets up a test                                      |
| Mon 16         | 18:30 | Money, as confirmed                                                                                                       | Your first GTA 6 money could disappear fast.           | "gta 6 money" 3.1M; never glitches                        |
| Tue 17         | 12:00 | Five things before you press start                                                                                        | Do these 5 things before you start GTA 6.              | 1.21M                                                     |
| Tue 17         | 18:30 | Guard your feed from spoilers                                                                                             | Someone will spoil GTA 6 for you tomorrow.             | 175K video on the same point                              |
| Wed 18         | 12:00 | It is out in New Zealand; your time                                                                                       | GTA 6 is already out somewhere on Earth.               | 2.19M, at peak                                            |
| Wed 18         | 18:30 | Tonight's exact times, US first                                                                                           | You can play GTA 6 in hours. Here's exactly when.      | Same                                                      |
| Thu 19         | 12:00 | The free map                                                                                                              | Rockstar is giving you GTA 6's map for free.           | TGG's "free map" video 746K. Check the page is live first |
| Thu 19         | 18:30 | The pack stops tonight                                                                                                    | Buy GTA 6 tomorrow and you miss this.                  | A true deadline                                           |
| Fri 20, Sat 21 | both  | Open on purpose: the editor and hot topics take them, using what players are finding (calendar.md's hidden-details push). |                                                        | Cannot be planned in advance                              |

**Weak spot:** the 16 Nov cops and money entries rest on the thinnest sources, and a Short that says the reason is unknown is sent back. If one fails, the slot goes to the editor with no harm done. Better sources welcome; `data/smoke/run_sources.mts` checks them all with no model call (all readable today but one of the two PC sources).

**News and deals** carry on: 17:00 and 22:00 news, 16:30 deals, weekly Sunday 20:00. News takes the review scores on 18 Nov and record claims after.

### His own gameplay Shorts

From the 21:00 slot on 18 Nov (Plan B: 00:05 on 19 Nov), **at most 4 a day**, only what he approves. Format: question on screen, attempt, answer. Priority list, from `docs/GTA6_EXPERIMENT_SHORTS.md` and the comments: outswim the police; six stars, how long; change clothes to lose the police; run out of fuel; an alligator and a jet ski; the highest fall; the first sunset as a pure moment. Anything that is not a real test goes out as a "moment", which keeps it off Leonida Intel's automatic articles.

## The long videos

The forensic study's advice is that Pulse cannot win on "everything" and should use what only launch can supply: which pre-launch claims turned out true. But that can only be finished after he has played, and the brief wants the PC free in launch week. So there are two parts, doing different jobs.

### Part 1: rendered ahead. Friday 13 Nov, 20:00

- **Topic:** 30 claims about GTA VI, each with a verdict: confirmed, reported or busted. Organised as the viewer's first day.
- **Length:** about 20 minutes (the documentary lane's own timing decides, not GrandGecko's 36).
- **Titles:** "30 GTA 6 Claims Checked Before Launch: Confirmed, Reported or Busted" (working); "We Checked 30 GTA 6 Claims. Half Aren't Confirmed" (only if the count holds); "What's Actually Confirmed in GTA 6 (Before You Play)".
- **Thumbnail:** one word, BUSTED or CHECKED, huge, on a Leonida scene from Rockstar's press stills, one hero, nothing else. Passes the small-size test.
- **Why this day:** the PC is free; the Friday slot's own lead time is already there; 6 days of download-time viewers; Part 2 needs it out first. It stands in for that week's Friday explainer or round-up.
- **How it's made:** planned documentary entry starts on Thu 12 at 00:00 and is finished and scheduled well before Friday. Its angle already carries the forensic section's lessons: first-day structure, taught verdicts, a source named with every claim, every planted loop paid, each chapter ending in a job. Cards over dimmed footage do the work. Pulse's voice settings and footage caps stay; GrandGecko's 206 words a minute and 64% full-screen Rockstar footage are not copied.

### Part 2, the launch-week video: Saturday 21 Nov, 17:00

- **Topic:** "We tested GTA 6's biggest claims on launch day". Mechanics only; each claim gets true, wrong or not known yet, shown with his Xbox footage.
- **Length:** 10 to 15 minutes. Honest length depends on how many tests he captured.
- **Titles:** "We Tested GTA 6's Biggest Claims on Launch Day" (working); "GTA 6 Is Out. Here's What Everyone Got Wrong"; "6 GTA 6 Claims We Tested on Xbox".
- **Thumbnail:** the best frame of his own, one word: TESTED, or WRONG if that is what it found.
- **Why this day:** the Saturday slot, after 48 hours of play, when almost nothing else on YouTube can check last month's claims with footage. It takes the Saturday ranking's place.
- **How it's made, and the PC:** his clips first, by the rule already in the factory. The main chat fills in the evidence on Friday 20 Nov evening; production starts at 01:00 on Saturday, so the PC stays clear for gameplay clips on 18 to 20 Nov.
- **Fact check, built and proven on GTA V clips (4 Nov, `DOC_TEST_EVIDENCE`, off until set):** the entry lists approved clips and the claim each tests. A clip counts only if a person approved its Short, it is a real test and it shows this game. The records join the source for this video alone. A check that never ran loses its chapter, a line still unsupported is cut, and a "we tested" sentence needs a record whatever the model says. In a real check, backed lines and a Wikipedia fact passed; an invented test, an overreach from a record and a false fact were flagged. **Set `DOC_TEST_EVIDENCE=true` and fill the entry's `evidence` on Fri 20 Nov. With under six usable tests the entry does not run**, says why once on Discord, and the ranking runs if `LONGFORM_SKIP` was left alone. Voice and render with his footage were not part of this proof.

## Links between them

- **Short to long:** Why Shorts' last line already points to the newest long video on the same game, so from 13 Nov they lead to Part 1. Related-video links: set by the routine by 17 Nov, as it pauses 18 to 20 Nov. Shorts made on those days get theirs on 21 Nov, to Part 2.
- **Pinned comments:** drafted automatically. Pinning is manual or by routine; the API cannot pin. Part 1: "What's the first thing you'll do?" (a different question from the closing argument about online). Part 2: "What should we test next?" Reply and heart heavily in the first days, as GrandGecko did.
- **Part 1 to Part 2:** Part 1 promises the test. Part 2 opens on one busted claim from Part 1.
- **Leonida Intel:** Pulse links to it, not the reverse; see below.

## Leonida Intel (gap filled from its chat, 4 Nov)

- **Schedule:** nothing new before 11 Nov (code freeze on the 10th); live blog from 11 to 17 Nov; 18 to 20 Nov live blog on every run, from 11:00 UTC on the 18th to 05:00 UTC on the 19th, then written guides; 21 Nov to 14 Dec guides, map and a daily round-up while there is news.
- **Who owns what:** Leonida has written reference (guides, map, trackers, patch notes, server status, reviews); Pulse has video. Pulse avoids no topic and links out for detail.
- **Caveat:** its live blog, Discord and database features are off until Martin copies its settings after its Cloudflare move. **Pulse's copy must not promise them until then.**
- **Links** (200 today; keep the trailing slash). General: [launch hub](https://leonida-intel.com/gta-6-launch-live/). Topic: [unlock times](https://leonida-intel.com/gta-6-release-time/), [pre-load](https://leonida-intel.com/gta-6-preload-guide/), [map](https://leonida-intel.com/map/), [guides](https://leonida-intel.com/guides/), [server status](https://leonida-intel.com/gta-6-server-status/), [patch notes](https://leonida-intel.com/gta-6-patch-notes/), [reviews](https://leonida-intel.com/gta-6-review/). Individual guides are drafts: check for a 200 first. Discord and launch-room links wait for the caveat above.
- **Manifest:** same format. **Fixed on the branch:** its script publishes "We tested it" articles, marked as reviewed, from any manifest with a question and a result. The lane used to write both on every published Short, GTA V included. It now writes them only when the clip is a real test (a new field from the reviewer) of GTA VI itself. Tested.

## Fit with the slots

| Setting                                          | Decision                                                                                                                                                                         |
| ------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Why 12:00, 18:30                                 | The run takes them as above                                                                                                                                                      |
| News 17:00, 22:00; deals 16:30; weekly Sun 20:00 | No change                                                                                                                                                                        |
| Friday 20:00                                     | 13 Nov: Part 1 holds the slot, so the weekly lane stands down by itself. 20 Nov: short recap, not the long one, to keep the PC free                                              |
| Saturday 17:00                                   | 14 Nov ranking as usual; 21 Nov Part 2, or the ranking if Part 2 is dropped                                                                                                      |
| `SHORTS_PER_DAY_MAX=4`                           | Stays, except 5 on 18 to 20 Nov, so a breaking review story does not push out the 22:00 news. Gameplay never counts                                                              |
| `BREAKING_PER_DAY=1`                             | Stays; a very big second story is already allowed by its higher score                                                                                                            |
| `REPEAT_MAX`                                     | **An exception, built:** for a run topic "GTA 6" and "VI" count as the game's own words. Other repeated phrases are still sent back                                              |
| Two-week freshness rule                          | Does not apply to run topics; still applies to everything else                                                                                                                   |
| `GAMEPLAY_SLOTS=21:00,23:30`                     | Unchanged until 21:30 on 18 Nov, which enforces the go or no-go by itself. Then `00:05,05:05,13:30,21:00,23:30` to 21 Nov. 05:05 is just after US East midnight. Back afterwards |

## What the factory needs (for the main chat)

**Built on `claude/gta-launch`** (`npx tsc` clean, all 1,008 tests pass, 13 of them new for this):

- `src/shortrun.ts`, `launch_run.json`, `SHORT_RUN_FILE`: Why slots take planned topics; planned documentaries start early and hold their slot. No file, no change.
- Gameplay lane: `cleanWindow` (black out, payoff in), HDR tone map, notice buzzes the phone (`ping`) and is retried if Discord fails, one reminder with fresh links, longer expiry, a rehearsal mode that cannot publish, an own bar for Xbox clips, a truthful-result rule and the bystander-violence rule in the reviewer's prompt, the manifest fix.
- `src/tools/gameplay-rehearsal.ts`, `data/smoke/run_sources.mts`.

**To apply in `.env`** (needs a factory restart at a quiet moment):

```
SHORT_RUN_FILE=launch_run.json          # merge by Thu 5 Nov evening; first topic is Fri 6 Nov 18:30
GAMEPLAY_REHEARSAL_UNTIL=2026-11-17     # until then every clip rehearses and cannot publish
GAMEPLAY_MIN_SCORE_OWN=6                # clips he saved on purpose; Twitch cuts stay at 7
GAMEPLAY_APPROVAL_HOURS=70
GAMEPLAY_REMIND_HOURS=4                 # 12 is the default; 4 for launch
```

Dates to change: `LONGFORM_SKIP` add `2026-11-21` when Part 2 is confirmed; `RECAP_LONG=false` on 19 to 21 Nov; `SHORTS_PER_DAY_MAX=5` on 18 to 20 Nov; `GAMEPLAY_SLOTS` at 21:30 on 18 Nov; all back on 22 Nov.

**Also needed, not built:**

1. Fact-check evidence for Part 2: built, see above.
2. Ask the Leonida chat: run its hourly highlight finder every 15 minutes on 18 to 20 Nov, and add the OneDrive folder to what it watches (below). Its 10-minute "still being written" wait stays. That finder is theirs, so I did not touch it.
3. Ask the Master orchestrator chat to keep room for Pulse's short renders on 18 to 20 Nov.
4. Refill `launch_run.json` sources for the cops and money entries if better ones appear.
5. On 17 Nov, when vidIQ refills (150 credits; use up to 50): check what's actually rising and change the 18 to 19 Nov topics if needed.
6. Read Discord for #pulse-gaming alerts: the Mac's Short job failed this morning and fell back to the PC ("Mac job short ended with 1"). If it is still failing by launch, every launch Short renders on the PC.

## Part 2 of the brief: the gameplay lane

### Those 19 clips, looked at

The 19 were 8 windows of the 26 Oct stream cut twice (a half-downloaded copy was treated as a second recording; the finder was fixed on 27 Oct) plus 3 from "GTA V 100%" on 2 Nov. I looked at frames of all 11 different moments.

| Moment                                     | Score | Verdict in the data                         | What the frames show                                                                   | Was that right?            |
| ------------------------------------------ | ----- | ------------------------------------------- | -------------------------------------------------------------------------------------- | -------------------------- |
| Maze Bank bike jump                        | 7     | Kept, expired                               | A real stunt with a real payoff; black gap, ending cut off                             | **Yes.** Good clip         |
| Parachute onto a moving train (two copies) | 7, 7  | Kept: one expired, one rejected by a person | Landing on the orange wagon is visible                                                 | **Yes.** Best of the set   |
| Rooftop parachute                          | 7     | Kept, expired                               | Nice jump, but the Short claimed "right on the target" with the chute still in the air | Clip yes, answer **false** |
| Helicopter skydive tutorial (two windows)  | 5, 5  | Dropped                                     | Same jump twice, tutorial prompts                                                      | Yes                        |
| Quad bike on a trail                       | 4     | Dropped                                     | Ordinary ride, pretty bridge                                                           | Yes                        |
| Helicopter in fog                          | 4     | Dropped                                     | Map, then cruising                                                                     | Yes                        |
| Taxi on a slope (2)                        | 3, 3  | Dropped                                     | Stuck taxi, jogging                                                                    | Yes                        |
| Empty helipad                              | 2     | Dropped                                     | Standing still                                                                         | Yes                        |
| Map menus (2)                              | 2, 3  | Dropped                                     | Pause-menu map                                                                         | Yes                        |

**On the thresholds.** At 6, nothing extra passes. At 5, only the same tutorial jump. So I am not lowering the bar for Twitch cuts. The finder picks loud moments, so most of what it cuts is ordinary. What improves launch week is **clips he saves on purpose**: the reviewer now knows when a clip was saved on purpose, a first look counts as a moment, and the bar for those is 6. **That 6 is a judgement, not evidence:** there has never been an Xbox clip in the inbox. The 12 Nov test gives the first data point, and the 7s all being exactly 7 suggests the score is coarse.

A side note: on 28 Oct something rewrote the reasons in several clip files ("Passed over... game filled in later"), including the kept ones. The database kept the originals, which is what I used.

### The Maze Bank clip

Kept at 10:14 on 27 Oct, rendered by 10:36 (22 minutes), posted to Discord (I found the post), expired at 10:44 on 29 Oct with no answer. Causes and fixes:

| Problem                                                      | Fix on the branch                                                                                                        |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| The notice did not alert his phone and sat in a busy channel | It now pings; a second ping with fresh links after the set hours                                                         |
| The expiry message went to the evening summary               | Now posted at once                                                                                                       |
| A manual notice that fails to send was never retried         | Now retried                                                                                                              |
| Black gap 5.7 seconds into the Short                         | Found and cut. Now 16.2 to 40 s of the clip: 23.8 s, **checked: no black at full frame rate** on it and on the other two |
| The Short stopped as the bike left the roof                  | An ending within 5 s of the clip's end now runs on. The contact sheet shows the bike going over and the fall             |

### The rehearsal

Nothing here publishes. A rehearsal posts to Discord with a preview link and no Approve link, and ends itself there. Tested end to end with a fake Discord and upload; **not yet run for real.**

1. **Main chat, by Fri 6 Nov, after merging:** `npx tsx src/tools/gameplay-rehearsal.ts gp_9aedcbbfac` from `factory\` (a fresh copy of the Maze Bank clip; one vision call). Check the card arrives with an @everyone ping, the preview opens on a phone, the reviewer sets `real_test`, and the render has no black (full-frame-rate ffmpeg) and ends on the fall. If the owner still likes it, it can then be offered for real once rehearsal mode ends; as a GTA V clip it no longer creates a Leonida article.
2. **Owner, by Thu 12 Nov:** one test clip from Xbox of any game, on the how-to page below. It goes through in rehearsal mode by itself.
3. **Main chat checks:** how long from saving to Discord (target under 90 minutes), resolution, colour (HDR or not), audio, and whether he can watch the preview.

### How a clip gets from the Xbox to the inbox

From [Xbox Support](https://support.xbox.com/en-AU/help/friends-social-activity/share-socialize/capture-game-clips-and-screenshots) ([backing up](https://support.xbox.com/en-CA/help/games-apps/my-games-apps/back-up-game-clips), [4K HDR](https://support.xbox.com/en-GB/help/games-apps/game-setup-and-play/game-clips-captured-only-4K-HDR)): the guide and X saves the last 30 seconds, and the View button reaches up to the last 2 minutes. Starting a recording runs up to 10 minutes internally and 1 hour on external storage. Some games force 4K HDR, capped at 30 seconds internally; switching off HDR10 lifts that. Automatic uploads can go to OneDrive (Videos, XBOX Game DVR); free accounts have 5 GB.

| Route                                                                                         | Delay                           | Verdict                                                                                                                                                                                                                                                                                                                        |
| --------------------------------------------------------------------------------------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Automatic upload to OneDrive**, synced to the PC's `OneDrive` folder, watched by the finder | Minutes, plus the finder        | **Main route.** He does nothing after pressing X. Needs the Leonida chat's watch change, "always keep on this device" on that folder, enough OneDrive space (a 1-minute 1080p clip is about 100 MB by his past captures, so 5 GB is about 50 clips) and the same Microsoft account as the PC's OneDrive: **not yet confirmed** |
| USB drive, copy into `Videos\Pulse Gameplay\Drop clips here`                                  | When he gets up                 | Fallback, also for long recordings                                                                                                                                                                                                                                                                                             |
| Twitch stream, VOD download at 04:30                                                          | Next morning unless run by hand | Keep streaming if he wants; it gives more cuts, later. Stream chat and muted audio are unknown for this game                                                                                                                                                                                                                   |

The inbox stays on the PC. `MAC_GAMEPLAY` stays off and the full Mac move does not happen before 22 Nov. A clip under 75 s is taken whole; longer ones are cut by loudness.

### The owner's one page

**Before launch, about 10 minutes**

- **By Tue 10 Nov:** start the download. Up to 212 GB, available at midnight on the 9th to 10th. Clear the space first.
- **Xbox settings, once:** Settings > Preferences > Capture & share. Clip resolution 1080p, automatic uploads to OneDrive. Then General > TV & display options > Video modes, untick Allow HDR10.
- **By Thu 12 Nov:** play anything, press Xbox then X. Later Discord buzzes with a [REHEARSAL] card. Open the preview and tell the chat if it looks wrong. That's it.

**Launch day**

- **10:30 on Wed 18 Nov:** Settings > System > Language & location > New Zealand, restart. This may lock for three months. Your choice; otherwise it starts at midnight.
- **11:00:** play. If it hasn't unlocked by 11:15, tell the chat and don't change anything else.
- **When something good happens:** Xbox button, X. It saves the last 30 seconds. That's the whole job. Radio off or on talk.
- **Worth saving:** a test with an answer; something new in the world. **Don't bother with:** cutscenes, anything about the story, menus, shooting bystanders.
- **When Discord buzzes:** watch, then tap Approve or Reject. A reminder follows. You can do these in a batch whenever you stop. Nothing posts without your tap.

## Risks

| Risk                                             | What happens                                                                                                                | Answer                                                                                                                                                                                                                                                                                                 |
| ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Take-Two claim or takedown on Rockstar footage   | A strike at the worst moment                                                                                                | The 10-second cap stays; first dial to turn back. Any claim: stop and tell the main chat. Never dispute without reading it. Official footage only, never leaks                                                                                                                                         |
| Claim on his footage (radio)                     | Claim, usually no strike                                                                                                    | Card warning; radio off. **Unknown:** how Rockstar's Content ID behaves on GTA VI gameplay; the first public clips will tell. If claims are heavy, pause the slots                                                                                                                                     |
| Policy reading on the 18 Nov clip                | A takedown                                                                                                                  | Go or no-go at 20:30; mechanics only; hold to 00:05                                                                                                                                                                                                                                                    |
| The New Zealand switch fails or is blocked       | No play until UK midnight                                                                                                   | Plan B: same plan shifted 13 hours. Why Shorts and news don't depend on it                                                                                                                                                                                                                             |
| Location locked for three months                 | Store prices, payment oddities for him                                                                                      | His choice, told up front                                                                                                                                                                                                                                                                              |
| Xbox capture restricted in GTA VI, or forced HDR | No clips, or short ones                                                                                                     | Unknown until the day. HDR is tone-mapped. Twitch stream as backup. No clips: Part 2 is dropped and nothing else changes                                                                                                                                                                               |
| Factory or PC fails on launch day                | No renders, no clips                                                                                                        | Everything through 17 Nov is out by then. Part 1 scheduled on YouTube runs anyway. Why Shorts for 18 to 19 Nov would be late or missed. Plan: Mac renders Shorts when working; clips wait safely in the inbox, nothing is lost; main chat restarts it. A factory restart is the only change on the day |
| RAM clash with Orryy                             | Live Orryy renders outrank Pulse (priority 100 and 60). Clips wait. PC free RAM was under 9 GB today, heavy jobs ask for 12 | Tell the Master chat the dates now. Clip renders are short, and waiting is the right behaviour. **Don't fight it**                                                                                                                                                                                     |
| Mac Short job failing (seen this morning)        | Shorts fall back to the PC, so more RAM pressure                                                                            | Fix before 17 Nov; helper list                                                                                                                                                                                                                                                                         |
| Owner doesn't tap                                | Clips expire after 70 hours                                                                                                 | Two pings; the clip stays in the inbox and can be re-offered                                                                                                                                                                                                                                           |
| Browser routines paused 18 to 20 Nov             | No related links, pins or community posts                                                                                   | Do all that by 17 Nov and on 21 Nov                                                                                                                                                                                                                                                                    |
| Budget                                           | Claude ≤ $2.50 a day for Pulse                                                                                              | Run topics cost the same as normal Why Shorts. Clips: one vision call each, capped at 30 a day. Watch the 19 to 20 Nov total                                                                                                                                                                           |
| A wrong fact in a Short                          | Credibility on the biggest week                                                                                             | The fact check stays; sources named. Anything unconfirmed is labelled                                                                                                                                                                                                                                  |

## Day by day: who does what

| Date             | Main chat                                                                                                                                               | Owner                                         |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| Thu 5 Nov        | Merge `claude/gta-launch`, set the five settings, restart. Ask Leonida and Master chats (above)                                                         |                                               |
| Fri 6            | Rehearsal with the Maze Bank clip. Watch the first run Short at 18:30                                                                                   |                                               |
| Sat 7 to Mon 9   | Check each run Short's fact check. Read Take-Two results if they land                                                                                   |                                               |
| Tue 10           | Check pre-load Shorts went out                                                                                                                          | **Start the download. Xbox settings**         |
| Wed 11           | Fact-check evidence change for Part 2                                                                                                                   |                                               |
| Thu 12           | Part 1 starts at 00:00; check progress. Read the test clip's results                                                                                    | **Test clip by today**                        |
| Fri 13           | Part 1 out at 20:00. Related-video links from now                                                                                                       |                                               |
| Sat 14 to Mon 16 | Proof Part 2's method on GTA V clips. Fix anything from the rehearsal                                                                                   |                                               |
| Tue 17           | Mac job checked. vidIQ refill after 20:00, up to 50 credits. Last browser-routine pass. Set `SHORTS_PER_DAY_MAX=5`. Confirm rehearsal date ends tonight |                                               |
| Wed 18           | 11:00 confirm unlock with owner. Reviews to the news lane. 20:30 go or no-go. 21:30 new gameplay slots. Watch RAM and Discord                           | **10:30 location, 11:00 play, tap when free** |
| Thu 19           | 00:05 and 05:05 slots. Check the free map page before 12:00. Watch for claims on first clips                                                            | **Tap when free**                             |
| Fri 20           | 18:00 count tests, fill Part 2's evidence or drop it. Recap stays short                                                                                 | **Tap when free**                             |
| Sat 21           | Part 2 at 17:00 if on. Browser routines back: links to Part 2. Close out, read the numbers                                                              |                                               |
| Sun 22           | Settings back to normal. Report to the owner in plain words                                                                                             |                                               |

## Honest unknowns

- Whether Xbox's New Zealand switch works for GTA VI (reported only; Rockstar's rule implies it can).
- Whether the three-month limit is current (one source).
- Whether GTA VI on Xbox needs an online check for the story; I found no source.
- How Rockstar will treat gameplay Shorts once a channel is monetised, and whether 18 Nov footage from a UK viewer's console draws attention.
- Whether capture works everywhere in the game, and at what quality.
- Xbox performance on Series S and any official hours figure.
- The review date (reported, not confirmed); Take-Two's results date.
- Whether either long video can perform: our record is low and GrandGecko's channel history is one video. This plan gives the best shot I can justify, not a promise.

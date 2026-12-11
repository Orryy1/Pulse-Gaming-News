# Film slate, November 2026

Written Thursday 5 November 2026. Branch `claude/launch-ceiling`. Nothing here is live, scheduled or uploaded, and the launch run's dates are untouched (Part 1 on 13 Nov, Part 2 on 21 Nov).

## The short version

1. **The picker does steer to surveys.** On a copy of today's database, 3 of its top 5 and 9 of its top 14 were series surveys. Its second choice was "Tomb Raider, game by game". Its first was Fallout 76, a subject Internet Historian holds at 39.6M views. None of its 26 stories is a person or a hunt in the Sewsh mould.
2. **Fixed behind two settings, both off.** `DOC_PICK_SINGLE_SUBJECT` removes surveys and weighs each story by its shape. `FILM_SLATE_FILE=film_slate.json` puts the eight films below ahead of the score, in order. With both on, the real picker on the same database chose film 1 (tested with no model call). A sequel to a winning Why Short still goes first.
3. **Wikipedia alone will not carry these films.** Most need named sources in a planned run entry (see "Before any of these is made"). This is the main work left. **No film here has been through the writers yet.**
4. **The first-minute rules work, with one gap.** They removed the date opener and named a kept promise, but a rewrite still passed with only 4 "you" in its first 165 words. I added `LONG_HOOK_YOU_MIN`; a rewrite then reached 7. Settings are listed at the end.

## How to read the evidence

- **vidIQ has 0 credits until 17 Nov.** Demand comes from YouTube search listings and autocomplete, read 5 Nov. Re-check the top three then.
- **Views are today's totals,** not views at the same age. Old videos have had longer.
- **"x subs"** is views divided by the channel's subscribers today. A high figure means the subject did the work, not the channel's audience. Giants such as penguinz0 (18.3M) show interest in a subject but say little about what a small channel can get.
- **Comments per 1,000 views** is my rough measure of argument. It varies with age and comment settings.
- **Survivorship:** I searched for these subjects because they looked promising and read the winners. Nothing here is a forecast. The audit's plain expectation stands: 10k to 100k is plausible for a very good film, and 100k+ is not something to plan on.

## The slate

Dates are proposals, fortnightly on the Saturday slot after Part 2, with PC room to be agreed. Rank weighs demand first, then the GTA audience we should hold until January (growth research, 26 Oct), then how little anyone has done a long version.

| #   | Film (working title)                                                   | Shape and mould                                                                                                                                  | Evidence of demand                                                                                                                                                                | Argument                                                       | Pictures we may legally use                                                                                             | Proposed date |
| --- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- | ------------- |
| 1   | **The Teenager Who Hacked GTA 6 From a Hotel Room**                    | A person and a hunt. Sewsh's withheld person: open on the footage everyone saw and who could have done it                                        | Crumb 2.18M (31 min, 5.1x subs); penguinz0 3.37M. Autocomplete: "gta 6 hacker", "gta 6 hacker leak", "arion kurtaj gta 6 leaks". Peak interest is launch week                     | Medium to high: 2.5 per 1,000 on penguinz0                     | Rockstar's official trailers under the existing cap, press cards, court reporting. **None of the stolen footage, ever** | Sat 28 Nov    |
| 2   | **The Man Who Built GTA Then Tried to Beat It**                        | A person and a failure. CRG's full story of one thing                                                                                            | Mujin 1.33M; penguinz0 2.10M; DarkViperAU 1.68M. Autocomplete "leslie benzies mindseye"                                                                                           | High: who was right, Rockstar or Benzies. 1.5 to 1.6 per 1,000 | MindsEye's official trailers, GTA under the cap, press cards                                                            | Sat 12 Dec    |
| 3   | **One Player Fixed What Rockstar Missed for 7 Years**                  | A person and a hunt, and it is about **your** six minutes on a loading screen. Ink Explainer's lesson: the subject touches the viewer's own life | Coding with Lewis 636k; The PrimeTime 270k. Both are programming channels, and **I found no gaming long version**. Autocomplete shows "gta online loading screen", "loading time" | High: seven years, and whose fault? 0.9 to 1.6 per 1,000       | His own public write-up, Martin's GTA V captures, licensed gameplay                                                     | Sat 26 Dec    |
| 4   | **The 10-Year Hunt Rockstar Never Ended** (Mount Chiliad)              | A hunt, closest to Sewsh. Peg: does Leonida have one?                                                                                            | EpicNate 7.83M (60 min, 5.3x); Gator Keys 2.40M (8 min, Aug 2025, 16x); Madd Carl 3.88M. Autocomplete "mount chiliad mystery solved"                                              | Medium to high: 2.2 per 1,000 on EpicNate                      | Martin's own GTA V captures, licensed gameplay                                                                          | Sat 9 Jan     |
| 5   | **The Boy Who Won Peter Molyneux's Cube and Got Nothing**              | A person, a hunt and a failure                                                                                                                   | Joeseppi 8.62M (15 min, 7.4x); slow start "Project Milo" 2.24M (7.3x); Larry Bundy Jr 413k. Autocomplete "peter molyneux cube", "fable lies"                                      | High: 5.1 per 1,000 on Bundy, 2.3 on Milo                      | Official Curiosity and Milo material, press cards. The app itself is gone, so cards do most of the work                 | Sat 23 Jan    |
| 6   | **The Demo Konami Tried to Erase** (P.T.)                              | A person and a mystery                                                                                                                           | KazzaGamesTV 1.80M (**Sept 2026**, 89.8k subs, 20x); ThatGuyGlen 1.30M (5.2x). Autocomplete "kojima pt konami", "kojima left konami"                                              | High: 3.9 per 1,000 on ThatGuyGlen                             | The official P.T. trailer, licensed captures. **Konami's music is a claim risk**, so keep our own beds                  | Sat 6 Feb     |
| 7   | **The Boy Who Stole Half-Life 2 Then Called Gabe Newell**              | A person and a hunt, ending in a sting                                                                                                           | Nello 408k (**only 9 min**, 7.4x); Modern Vintage Gamer 214k (12 min). **I found no long version.** Autocomplete "half life 2 leak 2003"                                          | Medium: 1.4 to 3.9 per 1,000                                   | Valve's official trailers on Steam, press cards                                                                         | Sat 20 Feb    |
| 8   | **Who Is the Man Who Beat Elden Ring for Everyone?** (Let Me Solo Her) | A person, in the warmest register on the list                                                                                                    | evanf1997 3.83M (15 min, Apr 2022, 10x); Lessons in Meme Culture 660k                                                                                                             | Low: a warm story, not a fight. It brings a new audience       | Elden Ring official trailers, licensed gameplay with credit                                                             | Sat 6 Mar     |

**Reserves:**

| Subject                        | Evidence                                                                                          | Why it is not in the eight                                                   |
| ------------------------------ | ------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| Jack Thompson against Rockstar | **Best argument measured:** 6.1 to 6.7 per 1,000 on all three videos, but only 147k to 238k views | Lower demand, and the subject sits close to the advertiser rule              |
| Flappy Bird's creator          | Nello 4.34M (8 min, 78x), wavywebsurf 5.40M                                                       | Strong, but off the GTA and console audience. Next in if one above falls out |
| The Day Before                 | big boss 3.97M                                                                                    | Footage largely withdrawn; big boss has it well covered                      |
| Gary Bowser and Nintendo       | wavywebsurf 2.23M                                                                                 | Nintendo footage risk                                                        |

**Left out on purpose:**

- **Fallout 76** (Internet Historian 39.6M), which today's picker would choose first.
- **Cyberpunk 2077**, already strongly covered.
- **Tetris** (aGameScout 20.7M): huge, taken, and the licence holder is strict.
- **GTA history in general** (Nick930 11M, Explorist 3.4M): the survey shape the audit warns against.

## Angle and first minute for each

Each opening below is a brief for the writer, not a script. All follow the same order: stakes for you, named surprises, a trust line, a promise kept for the end.

1. **The hacker.** You have seen the footage, or heard about it. Withhold who took it. Promise: how he was traced, what he did from the hotel, what the court decided. Kept for the end: what it changed at Rockstar, only if a source says so.
2. **Benzies.** You are playing the game he ran for years. Promise: why he left, what the lawsuit claimed, what MindsEye spent and sold. Kept for the end: what each side has said since. Attribute every allegation.
3. **The loading screen.** You spent hours of your life watching that loading bar. Promise: the one mistake, how an outsider found it with no source code, what Rockstar did next. Kept for the end: how much time it had cost you, worked out in front of you. **Probably 12 to 15 minutes**, so don't pad it.
4. **Chiliad.** You walked past it. Promise: the mural, the people who searched, what was actually found. Kept for the end: whether anything like it has turned up in Leonida, which only launch can answer.
5. **The cube.** You are told one winner's life will change. Promise: what was inside, who won, what he got. Kept for the end: where he is now, from public reporting only.
6. **P.T.** You could once download this for free, and then you could not. Promise: what the demo was, what players dug out, what was pulled. Kept for the end: what Kojima and Konami have and have not said. **Neither has given a full account, and the film must say so.**
7. **Half-Life 2.** You waited an extra year for this game, and a teenager is part of why. Promise: how he got in, the phone call, the job offer that wasn't one. Kept for the end: what Valve's boss said to him.
8. **Let Me Solo Her.** You got stuck on that boss, and a stranger in a jar helmet came and beat it for you. Promise: who he is, how many times, what he did with the fame. Kept for the end: one thing he has said about why.

## Before any of these is made

**Sources are the real work.** The picker's path researches one Wikipedia title, and the fact check grounds on what it reads. I measured what that returns:

| Title                              | Characters read                                     | Enough?                                          |
| ---------------------------------- | --------------------------------------------------- | ------------------------------------------------ |
| Lapsus$                            | 2,203                                               | No, a start only                                 |
| Leslie Benzies                     | 521                                                 | **No**                                           |
| Grand Theft Auto Online            | 24,501                                              | Yes for the game; the fix needs his write-up too |
| Curiosity: What's Inside the Cube? | 4,301                                               | Thin                                             |
| P.T. (video game)                  | 12,655                                              | Yes, as a base                                   |
| Half-Life 2                        | 12,381 (the leak section was not in what came back) | **No**                                           |
| Mount Chiliad, MindsEye            | No article under those titles                       | **No**                                           |
| Let Me Solo Her                    | One entry in a list                                 | **No**                                           |

So each film should go in as a **planned entry with its own named sources**, as Part 1 did (`src/shortrun.ts`), and `film_slate.json` is the fallback order. Likely sources, **none read yet**: UK court reporting (BBC and others) for film 1; trade press on the lawsuit and on MindsEye for 2; his blog and Rockstar's published response for 3; Eurogamer's interview with the Half-Life 2 thief for 7.

**Care needed:**

| Film | Rule                                                                                                                                                                                                                 |
| ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1    | He is a real, young person, reported as having a serious health condition. Court reporting only, no mockery, no method detail anyone could copy. Treat this as sensitive, and the owner should see the outline first |
| 1    | No leaked material, including stills from articles about it. Our hard rule, and Rockstar's policy                                                                                                                    |
| 2    | Allegations stay attributed. I did not check how the lawsuit ended, so the writer must source it or leave it out                                                                                                     |
| 5    | The winner is a private person: public reporting only                                                                                                                                                                |
| All  | Our Rockstar footage cap applies to any GTA film. Rockstar's gameplay permission is described as non-commercial, so Martin's captures in a film need the same decision before monetisation as the Shorts do          |

## The picker

Measured with `data/smoke/film_slate_pick.mts` on a copy of the database, with live Steam and Wikipedia reads and no model call.

|                            | Today                      | `DOC_PICK_SINGLE_SUBJECT=true`     |
| -------------------------- | -------------------------- | ---------------------------------- |
| 1st                        | Fallout 76                 | Cyberpunk 2077                     |
| 2nd                        | Tomb Raider (survey)       | Fallout 76                         |
| 3rd                        | Cyberpunk 2077             | Tango Gameworks                    |
| 4th                        | Doom (survey)              | Xbox under Phil Spencer            |
| 5th                        | The Elder Scrolls (survey) | Hytale                             |
| Surveys in the top 5       | 3                          | **0**                              |
| With `FILM_SLATE_FILE` too |                            | **Film 1**, Cyberpunk as runner-up |

**Why the slate is needed as well as the setting:** the setting alone only reorders a list with no people or hunts in it. It also has a known blind spot: `BIG_CHANNEL_COVERAGE` does not know about Fallout 76. I left that for now because the slate goes first.

**The shape score is a text rule on the angle,** not a judgement of the story. It is simple on purpose and can be fooled by wording.

**Turn on from Sun 22 Nov, after Part 2:** `DOC_PICK_SINGLE_SUBJECT=true`, `FILM_SLATE_FILE=film_slate.json`. Planned entries for dated films override both.

## The first minute

Measured on our five published long videos with no new voice (`data/smoke/first_minute.mts`).

| Video                                      | First sentence opens on a date?     | "You" in first 165 words | "You" per 1,000, whole video |
| ------------------------------------------ | ----------------------------------- | ------------------------ | ---------------------------- |
| FFXIV                                      | Yes (Nov 11, 2012)                  | 1                        | 9                            |
| Vice City                                  | Yes (April 4, 1995)                 | **0**                    | 4                            |
| Why GTA 6 Took Thirteen Years              | Yes (Sept 17, 2013)                 | **0**                    | 3                            |
| Halo ranking                               | No                                  | 3                        | 14                           |
| Call of Duty ranking                       | No, but opens "Pulse is ranking..." | 3                        | 15                           |
| GrandGecko, for scale (Inspiration report) | No                                  | 13 by 60 s               | 40                           |

**Then I rewrote only the opening, from the published chapters.** No voice was made. The chapters were rebuilt from the published script, so the writer had less detail than it would in production.

| Vice City opening                                      | "You" | Date opener | Named surprises | Promise kept for the end | Writer attempts |
| ------------------------------------------------------ | ----- | ----------- | --------------- | ------------------------ | --------------- |
| As published                                           | 0     | Yes         | 0               | No                       |                 |
| Rules on (`LONG_HOOK_STACK=5`, `LONG_YOU_PER_1000=25`) | 4     | No          | 4               | Yes                      | 1               |
| Plus new `LONG_HOOK_YOU_MIN=6`                         | **7** | No          | 3               | Yes                      | 2               |

**Verdict: the rules do what the audit asks, on the checks.** The date moved to the eighth sentence, and the promises are named and checked against later chapters. **The prose is correct rather than good:** a line such as "You find Grand Theft Auto Vice City's developers considering a mission pack" is "you" added to a fact. A count cannot fix that. It needs the surprises to be better chosen, and that comes more from the subject than from the rule. The whole-video figure stayed at 5 only because I rewrote the opening and not the chapters; `LONG_YOU_PER_1000` acts on chapters during writing, which this test did not exercise. `claude/showcase` is testing Part 1's own opening, which is the check that matters for 13 Nov.

**One gap the listed settings leave:** `hookStack` is off for the Friday explainer format, so these rules do not reach its first minute.

### What to turn on before Thu 12 Nov

| Setting                                                   | Recommendation                                | Evidence                                                                                                           |
| --------------------------------------------------------- | --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `LONG_HOOK_STACK=5`                                       | **On**                                        | Date opener gone, promises checked, 1 attempt in the test                                                          |
| `LONG_HOOK_YOU_MIN=6`                                     | **On, new** (needs this branch merged)        | 4 to 7 "you" in the opening. Costs at most one more writer call. If not merged by the 12th, the others still stand |
| `LONG_YOU_PER_1000=25`, `GUIDE_YOU_PER_1000=35`           | **On**                                        | Published films at 3 to 15, rivals at 40. Revisions are capped at 3 a video                                        |
| `LONG_GUIDE_FORMAT`, `GUIDE_CHAPTER_ACTION`               | **On**                                        | Part 1 is the guide. Needed for the format itself                                                                  |
| `LONG_OPEN_LOOPS_MAX=8`, `LOOP_NAME_PAYOFF`               | **On**                                        | From the forensics report. Not tested by me                                                                        |
| `LONG_SENTENCE_GATE=14`                                   | **On**                                        | Halo averaged 23 by my split (19.6 in the forensics report's). Applies to guides and rankings only                 |
| `LONG_VERDICT_STAMPS`                                     | **On only after someone looks at the stills** | The stills job was still queued at the orchestrator when I checked at 00:33                                        |
| `LONG_SAME_PICTURE_MAX_SECONDS=12`, `LONG_CARD_SHARE=0.3` | Not about the first minute; not tested here   | Keep as the earlier plan has them                                                                                  |
| `DOC_META_GUARD`                                          | Off                                           | `WRITER_NOTES_GUARD` already does the job (earlier decision)                                                       |

**Still needed:** the planned sandbox of Part 1's outline and one chapter before Tue 10 Nov. My test covers only openings.

**Cost of this work:** seven vision calls on Claude's API (some repeated while I fixed my test script) and about 800 characters of ElevenLabs for the gameplay Shorts. **The six opening rewrites did not use Claude.** My test loaded the live settings, which route `doc.bookends` to Codex, so all six ran through the Codex runner. The helper rules say not to launch Codex. I did not intend it and only noticed from the log afterwards. Codex's week read 56% before and 60% after, though other jobs were also using it.

**Second opening, Why GTA 6 Took Thirteen Years:** with all the settings on, 8 "you" (published: 0), no date opener, 3 named surprises, a kept promise, 2 attempts. Same caveat: it passes the checks, and several lines are "you" added to a fact. It also ends on an Ultimate Edition promise taken from thin material, so check that a real chapter pays it.

# Voice study, November 2026

Asked for by Martin on 11 Nov 2026: learn from the voice and style of the biggest, most viral and fastest-growing gaming creators, so Pulse feels "like a viewer's friend rather than a journalist or corporate company, with hot takes, a bit of edginess, a bit of humour".

This study is about voice only. Hooks, topics and titles were covered by the 26 Oct niche study and are not repeated here. Nothing from any transcript is reused; a few words are quoted in places to show a pattern.

## The short version

1. **"You" is the strongest voice signal there is.** The best-viewed quarter of narrated Shorts says "you" 3.6 times per 100 words; the worst quarter says it 1.5 times. It holds on every test, including inside a channel's own hits.
2. **A personal narrator beats a faceless one in news Shorts by a wide margin.** Independent news Shorts where the narrator says "I" have a median of 284,000 views. The ones with no "I" at all have a median of 2,800.
3. **But more opinion words do not make a hit.** Inside the same channel, the hits carry fewer "I think" and "honestly" lines than the misses (fewer in 26 of 43 channels). The winning shape is a flat verdict with one owned line, not a string of hedged feelings.
4. **Short sentences win in Shorts.** Top quarter: 10.9 words a sentence. Bottom quarter: 13.4. Top tenth: 8.4.
5. **Documentaries work the other way.** The best-performing quarter of documentaries says "I" less than half as often as the worst quarter (0.6 against 1.4 per 100 words). This is the one place the evidence pushes against the 11 Nov rewrite, which asks for at least two takes and a couple of jokes in every chapter.

The proposed wording for the factory is in `reports/Voice study proposed voice.ts.txt`.

## Method and sample

**What was gathered**

- **2,281 narrated transcripts from 1,014 channels**: 1,639 long videos and 642 Shorts, 13.7 million words, about 1,276 hours of video.
- 2,190 of them come from the transcript set downloaded on 26 Oct for the niche study (YouTube captions via yt-dlp, with local Whisper for some Shorts). That study never measured voice, so the same transcripts were measured again for this one.
- 91 are new, fetched on 11 Nov from 78 channels to fill the gaps in essay, humour and personality voices (100 fetched, 91 with steady narration).
- 1,111 of the videos were uploaded in 2026 and 390 in 2025. 552 are under 90 days old.
- Median views: 286,000 for long videos, 142,000 for Shorts. 607 videos have over a million views.

**Why most of it is the October set.** YouTube rate-limited caption downloads on this PC on 11 Nov (HTTP 429, then a "sign in to confirm you're not a bot" prompt). I did not work around that. A slow one-at-a-time fetch got 100 transcripts before I stopped it. The target of 300 new downloads was not met; the 40-creator and 300-transcript targets are met only by counting the October set.

**Creators named and labelled by hand: 196**

| Group                 | Channels | Examples                                                                                                                                                                                |
| --------------------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Personality and news  | 65       | gameranx, Luke Stephens, Skill Up, Jake Baldino, Moon Channel, Kiwi Talkz, YongYea, MrMattyPlays, penguinz0, Asmongold, JorRaptor, TGG, Spawn Wave, Legendary Drops, Captain Eggcellent |
| Documentary and essay | 75       | LEMMiNO, Zenkai Goose, Nerdstalgic, Gaming Historian, Jacob Geller, GVMERS, Noclip, Summoning Salt, Raycevick, Whitelight, Game Maker's Toolkit, Any Austin, hbomberguy                 |
| Humour                | 16       | videogamedunkey, Scott The Woz, Caddicarus, Mandalore, Internet Historian, NakeyJakey, Max0r, Kurtis Conner                                                                             |
| Corporate and outlet  | 40       | IGN, GameSpot, GamingBolt, Kotaku, Eurogamer, GamesRadar, Game Informer, Polygon, WatchMojo, MojoPlays, PlayStation, Xbox                                                               |

The other 818 channels are unlabelled independents. They include **79 channels under 100,000 subscribers with a video over 500,000 views**, which is the nearest thing here to a "fastest-growing" set (for example Henreee, Captain Eggcellent But Shorter, GrandGecko, Double Dog).

**What was measured.** For every transcript: speaking pace, "I", "you" and "we" per 100 words, marked opinions per minute ("I think", "I'd", "honestly", "I love" and similar), judgement words per minute, sharp words and warm words per minute, hedges, spoken tics, mild and strong profanity, questions, sentence length, what the first 5, 10 and 15 seconds contain, and how the last 10 seconds end.

**How winners were told from the rest.** Four ways, because each has a weakness:

- raw views, in quarters;
- views per subscriber, in quarters (favours older videos on small channels);
- views against the channel's own median (Shorts only);
- the channel's own top Shorts against its other Shorts, counted channel by channel (43 channels). This is the strictest test, because a big channel's house style cannot pass for a winning habit.

**Limits to keep in mind**

- These are correlations. No rank correlation with views is stronger than 0.26. Topic and packaging matter more than voice; the niche study showed that.
- Humour cannot be counted by a script. Jokes were counted by hand on 64 excerpts (about 200 words each for long videos, whole Shorts), by one reader.
- A transcript cannot show whether a voice is synthetic. "Impersonal" below means no "I" in the script, which is how faceless AI-voiced channels read, but it is a stand-in.
- Pace for the October set is estimated from caption timings. The 91 new downloads have word-level timing and are the reliable pace figures.
- Some requested creators have only one transcript here (LEMMiNO, Zenkai Goose, videogamedunkey). They inform the close reading, not the statistics.

## Findings

### 1. What personalities do that corporate channels don't

Long videos, medians:

| Measure                                               | Personality | Humour | Documentary | Corporate |
| ----------------------------------------------------- | ----------- | ------ | ----------- | --------- |
| "I" per 100 words                                     | 2.0         | 4.2    | 0.85        | 0.6       |
| "you" per 100 words                                   | 1.8         | 3.1    | 1.1         | 1.3       |
| Marked opinions per minute                            | 1.27        | 1.57   | 0.44        | 0.27      |
| Judgement words per minute                            | 1.68        | 1.77   | 0.97        | 1.40      |
| Seconds to the first owned opinion                    | 46          | 28     | 116         | 172       |
| Hedges per minute ("reportedly", "seems", "probably") | 0.75        | 0.38   | 0.43        | 0.48      |
| Spoken connectives per 100 words                      | 1.12        | 1.40   | 0.53        | 0.57      |
| Words per sentence                                    | 16.9        | 11.8   | 17.5        | 19.4      |
| Speaking pace, words a minute (new downloads)         | 197         | 188    | 185         | 183       |

- **The gap is ownership, not adjectives.** Corporate channels use nearly as many judgement words as personalities (1.40 against 1.68 a minute). They just never say whose judgement it is: 0.27 owned opinions a minute against 1.27, almost five times fewer.
- **Personalities reach an opinion in 46 seconds. Corporate channels take nearly three minutes.**
- **Corporate channels talk about the audience; personalities talk to it.** "Players", "fans" and "gamers" appear 2.5 times per 1,000 words on corporate channels and 0.9 times on personality channels.
- **PR vocabulary is double** on corporate channels ("experience", "title", "franchise", "iconic", "content"): 3.7 per 1,000 words against 1.85.
- **Personalities admit doubt three times as often** ("I don't know", "I could be wrong", "who knows"): 0.79 per 1,000 words against 0.27. They also hedge more, not less. Sounding honest about uncertainty is part of sounding like a friend.
- **Corporate endings ask for things.** 31% of corporate long videos end on a subscribe or follow request and 22% on a question to the audience. For personalities it is 24% and 10%.

### 2. What separates hits from the rest

**Narrated Shorts (642, of which 513 independent)**

| Measure                                | Bottom quarter by views | Top quarter | Top tenth |
| -------------------------------------- | ----------------------- | ----------- | --------- |
| "you" per 100 words                    | 1.5                     | 3.6         | 4.7       |
| "I" per 100 words                      | 1.0                     | 2.3         | 5.2       |
| Words per sentence                     | 13.4                    | 10.9        | 8.4       |
| Share of sentences of 7 words or fewer | 20%                     | 35%         | 45%       |
| Spoken connectives per 100 words       | 0                       | 1.1         | 1.6       |
| "you" in the first 15 seconds          | 47%                     | 69%         | 66%       |

- **"You" survives every test.** Views per subscriber: 3.3 against 1.45. Views against the channel's own median: 2.9 against 1.8. Inside channels: higher in the hits for 63% of 43 channels. Small-channel breakouts: 3.1 against 1.5 for small-channel misses.
- **"I" does not survive the stricter tests.** It rises with raw views (big personalities have big audiences) but is flat on views per subscriber and inside channels. Read with the next point, it means: have a narrator, but don't lean on "I".
- **Personal against impersonal narration**, independents only:

| Shorts                                   | Number | Median views | Share over 1 million |
| ---------------------------------------- | ------ | ------------ | -------------------- |
| Personal (1.5 or more "I" per 100 words) | 237    | 333,000      | 44%                  |
| Impersonal (almost no "I")               | 154    | 31,000       | 27%                  |
| Corporate channels                       | 129    | 50,000       | 5%                   |
| News-like, personal                      | 91     | 284,000      |                      |
| News-like, impersonal                    | 72     | 2,800        |                      |

The impersonal news group is where the faceless, machine-sounding news channels sit, and they get almost nothing. The impersonal Shorts that do win are not news: they are mystery and secret explainers (Sam Explains Games, Henreee) that say "you" constantly and tell a story.

- **Inside a channel, more opinion words go with fewer views.** The hits have fewer marked opinions in 26 of 43 channels and more in 11. A marked opinion in the first 10 seconds goes with a median of 55,000 views against 213,000 without one.
- **Sentences are shorter in the hits inside 68% of channels**, and the first sentence is shorter too (9 words against 12).
- **Hits open on a number more often** inside 25 channels, less often in 9.

**Long videos (1,639)**

- Across everything, a more personal voice does not go with more views. The impersonal long videos here are mostly well-made documentaries, and they do fine (median 337,000 views against 237,000 for personal ones).
- **Inside the personality group** (261 videos), the top quarter by views per subscriber against the bottom quarter:
  - "I" in the first five seconds: 44% against 20%;
  - a judgement word in the first ten seconds: 33% against 23%;
  - ends on a subscribe or follow request: 17% against 30%;
  - ends on thanks and goodbye: 41% against 66%;
  - ends on an opinion: 30% against 14%.
- **Inside the documentary group** (309 videos), top quarter against bottom quarter:
  - "I" per 100 words: 0.6 against 1.4;
  - "you" per 100 words: 0.9 against 1.4;
  - marked opinions per minute: 0.3 against 0.7;
  - a judgement word in the first ten seconds: 27% against 21%.
- **Small-channel breakouts** (180 long videos from channels under 100,000 subscribers with over 200,000 views) against small-channel misses: fewer greetings (11% against 27%), less "I" (1.3 against 2.1), fewer end-of-video requests (61% against 71%). The chatty, greeting-first small channel is the one that stays small.

### 3. How they open (first five seconds)

- **No greeting.** Long independent videos that open with a greeting have a median of 154,000 views; those that don't, 314,000. In the top quarter by views per subscriber 11% greet; in the bottom quarter 26%.
- **In Shorts, a question opener goes with outperformance.** 41% of the top quarter (against the channel's own median) open on a question, against 19% of the bottom quarter. Inside channels it is even (16 up, 16 down), so it is a good shape, not a trick.
- **News wording in the first five seconds loses** ("announced", "confirmed", "revealed", "new update"): median 106,000 views against 233,000 without, and 15% of such Shorts reach the top quarter against 28%. This matches the October finding.
- **A judgement word in the first five seconds helps** in Shorts: median 687,000 views against 177,000.
- **A spoken first word is common in winners** ("So,", "Okay,", "Look,"): Shorts that start that way have a median of 1.3 million views against 156,000. It is a habit of confident personalities and does not move views inside a channel, so use it sparingly.
- From the close reading, the strongest openers do three things in one sentence: state the fact, show an attitude towards it, and put "you" in the picture. One fast-growing GTA channel (12,400 subscribers, 3.1 million views on one video) opens with "If you're anything like me" and has a joke in by the second sentence.

### 4. Opinions and hot takes

- Personalities voice a marked opinion about **1.3 times a minute** (a quarter of them over 2.1). By hand count, which also catches unmarked verdicts, it is nearer **3 a minute**.
- Rankings and reviews are the most opinionated formats: creators who rank a series say "I" 2 to 7 times per 100 words and give 2 to 4 marked opinions a minute.
- **Warm outweighs sharp by about three to one.** Personalities use warm words ("love", "great", "brilliant") 0.93 times a minute and sharp ones ("lazy", "mess", "embarrassing", "worst") 0.27 times a minute. The edgy friend is mostly an enthusiastic friend.
- Common shapes in the close reading: the verdict in the first sentence; "everyone says X, I don't"; fan first, then the criticism (the most-viewed essay on Rockstar's design opens by declaring the narrator a fan); quote the company, then translate it.
- **What the "I" is made of**: of 39,500 "I" statements by personalities, about 7 to 10% claim an experience ("I played", "I bought"). Around half are opinion, feeling or doubt; "I think" alone is 11%, "I mean" 4%, "I don't know" 3%. So an AI narrator can carry most of the friend voice honestly, without inventing a single experience.

### 5. Humour

Hand count on 64 excerpts:

| Voice                           | Jokes or dry asides                             |
| ------------------------------- | ----------------------------------------------- |
| Personality, long (22 excerpts) | about 1 a minute (range 0 to 3)                 |
| Humour channels (6)             | about 4 a minute                                |
| Documentary and essay (11)      | about 1 every 2 minutes                         |
| Corporate (7)                   | about 1 every 3 minutes, usually scripted quips |
| Narrated Shorts (18)            | about 1 per Short; 5 of 18 end on a joke        |

- **Shape**: one short line straight after a fact, then back to the story. Types seen most: dry understatement, translating company language, an exaggerated comparison, an honest groan at a price or delay, and a joke at the narrator's own expense.
- **Targets**: companies and their statements, the game's own absurdities, habits every player shares (the backlog, the unused wishlist), and the narrator himself. Almost never the audience.
- **Self-mockery is common** and does a lot of the "friend" work. It is nearly always about the narrator's opinions, optimism or habits, which Pulse can do, rather than about things he did.
- The highest-growth faceless Shorts with no "I" still use one dry line and a joke kicker.

### 6. Rhythm, pace, filler

- **Pace**: 183 to 197 words a minute across all groups on the word-timed downloads. Personalities are the fastest. Pulse's 120 to 150 words for 50 seconds is 144 to 180 words a minute, so the top of that range is nearer the field.
- **Sentence length**: 17 words for long personality videos with one sentence in five at 7 words or fewer; 11 words in top Shorts with one in three that short.
- **Tics that sound human**: "right", "well", "look", "of course", "okay", "yeah", "actually". The top quarter of Shorts uses each about twice as often as the bottom quarter. Personalities run at about 1.1 of these per 100 words, corporate channels at 0.57.
- **Tics that grate, and that the best voices edit out**: "um" and "uh" (0.04 per 100 words among personalities), "literally", "basically", "guys", filler "like", and doubled intensifiers ("very, very"). These are thick in the transcripts of mid-table news channels and thin at the top.

### 7. Facts and uncertainty

- The news personalities hedge **more** than anyone: gameranx 1.1 hedges a minute, TGG 1.2, Spawn Wave 1.5, JorRaptor 2.1, against 0.48 for corporate channels.
- They name the source and its record, then say what they personally make of it. Certainty and doubt sit side by side.
- A hedge in the hook does not help (hedging goes slightly with fewer views in Shorts), so the label belongs after the claim, not instead of it.

### 8. Endings, catchphrases, segment names

- **"Let me know in the comments" loses** in both formats: 12% of Shorts that end that way reach the top quarter against 27% of the rest; long videos 13% against 27%, with a median of 178,000 views against 317,000.
- A specific question at the end is neutral (slightly up inside channels, 17 against 12).
- **Sign-offs are common, fixed openers are not.** Of 176 channels with three or more videos here, 51 (29%) have a recurring sign-off and 9 (5%) a recurring opener, and most recurring openers are greetings. Good sign-offs are short and odd enough to be theirs. Pulse's own sign-off fits this.
- Several fast-rising Shorts channels use a **recurring frame** rather than a catchphrase: a "did you know that in..." opener, a "normally this happens, but what if" set-up, a "let's break it down" turn. The frame repeats; the wording inside it does not.

### 9. Edginess that stays advertiser-friendly

- **Strong profanity is zero** at the median in every group except humour. A quarter of personalities use none at all.
- **Mild words** ("damn", "hell", "sucks", "crap", "freaking") run at 0.6 per 1,000 words among personalities: about one every eight minutes.
- The edge comes from plain verdicts aimed at companies, about one sharp word every three to four minutes, not from swearing or from attacking people.

### 10. Where the evidence is thin or cuts the other way

- Documentaries: the best are the least personal. The friend voice should show there as judgement in the wording and one owned take per chapter, not as frequent "I" and jokes.
- Opinion volume: more is not better inside a channel. One committed verdict beats four hedged ones.
- "I" in Shorts helps a channel be a somebody, but "you" is what moves a given Short.
- Everything here is correlation on public view counts, with no retention data. Pulse's own retention lessons should overrule any of it.

## Top 25 rules, ranked by evidence

Grades: **A** holds across channels and inside channels. **B** holds on several cross-channel tests. **C** is a group contrast or a hand count. **D** is judgement from close reading.

| #   | Rule                                                                                                                     | Evidence                                                                                                     | Grade |
| --- | ------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------ | ----- |
| 1   | In Shorts, say "you" or "your" 3 to 5 times per 100 words, and in the first two sentences.                               | 3.6 against 1.5 by views; 3.3 against 1.45 by views per subscriber; higher in hits inside 63% of 43 channels | A     |
| 2   | In Shorts, average 9 to 12 words a sentence; one in three at 7 words or fewer; first sentence 10 or fewer.               | 10.9 against 13.4; hits shorter inside 68% of channels; first sentence 9 against 12                          | A     |
| 3   | Put a number or hard specific in the opening line.                                                                       | Hits open on a number more often in 25 channels, less in 9                                                   | A     |
| 4   | Keep news wording out of a Short's first five seconds. Lead with the cost, the oddity or the consequence.                | 15% reach the top quarter against 28%; median 106,000 against 233,000                                        | B     |
| 5   | News Shorts need a narrator with a view, never a neutral reader.                                                         | Median 284,000 against 2,800 views; 44% against 27% over a million                                           | B     |
| 6   | One flat verdict and one owned "I" line per Short. Never stack "I think", "honestly", "I feel".                          | Hits have fewer marked opinions inside 26 of 43 channels; opener hedge 55,000 against 213,000                | A     |
| 7   | Never end on "let me know" or a general "what do you think?".                                                            | 12% against 27% in the top quarter (Shorts); 13% against 27% (long)                                          | B     |
| 8   | Never greet.                                                                                                             | 154,000 against 314,000 median; 11% of top quarter greet against 26% of bottom                               | B     |
| 9   | A plain question the Short then answers is a good opener.                                                                | 41% against 19% in the top quarter against own median; even inside channels                                  | B     |
| 10  | Put a judgement word in the first ten seconds of every format.                                                           | Personality long 33% against 23%; documentaries 27% against 21%; Shorts 687,000 against 177,000              | B     |
| 11  | In rankings and commentary, the narrator's "I" arrives in the first lines and the first owned opinion inside 45 seconds. | "I" in the first five seconds 44% against 20%; personalities 46 s, corporate 172 s                           | B     |
| 12  | In documentaries, keep "I" under 1 per 100 words and marked opinions to about one a chapter.                             | Top quarter 0.6 "I" and 0.3 opinions a minute against 1.4 and 0.7                                            | B     |
| 13  | In rankings and recaps, give an owned opinion at least once a minute.                                                    | Personalities 1.27 a minute marked, about 3 by hand count; corporate 0.27                                    | C     |
| 14  | Be warm about three times as often as sharp.                                                                             | 0.93 warm against 0.27 sharp words a minute                                                                  | C     |
| 15  | One joke or dry aside a minute in long videos; one or two in a Short, the last one often the kicker.                     | Hand count: about 1 a minute; 1 per Short; 5 of 18 Shorts end on one                                         | C     |
| 16  | Aim jokes at companies, the game's absurdities, shared habits and the narrator's own opinions. Never at players.         | Close reading of 64 excerpts                                                                                 | C     |
| 17  | Say "you", never "players", "fans" or "gamers". Drop PR vocabulary.                                                      | Corporate 2.5 against 0.9 audience nouns per 1,000 words; PR words 3.7 against 1.85                          | C     |
| 18  | Label doubt every time and admit "I don't know yet" once.                                                                | Admissions 0.79 against 0.27 per 1,000 words; news personalities hedge 1 to 2 times a minute                 | C     |
| 19  | Allow spoken connectives at about one per 100 words.                                                                     | 1.12 against 0.57 per 100 words; Shorts top quarter 1.1 against 0                                            | B     |
| 20  | Ban "um", "uh", "literally", "basically", "guys", filler "like", doubled intensifiers.                                   | 0.04 per 100 words at the top; thick in mid-table transcripts                                                | C     |
| 21  | Keep the edge in plain verdict words. No strong profanity; a mild word at most once in a long video.                     | Strong profanity median 0; mild 0.6 per 1,000 words                                                          | C     |
| 22  | End on the kicker or an opinion, never on a request.                                                                     | Personality top quarter: requests 17% against 30%, opinion endings 30% against 14%                           | B     |
| 23  | Keep one fixed sign-off for long videos; never a fixed opener.                                                           | 29% of channels have a sign-off, 5% a fixed opener                                                           | C     |
| 24  | The narrator's "I" is opinion, feeling and doubt, never experience.                                                      | Only 7 to 10% of personalities' "I" statements claim an experience                                           | C     |
| 25  | Give each recurring series one recognisable frame, worded fresh each time.                                               | Seen in the fastest-rising Shorts channels in the sample                                                     | D     |

Rules 1, 2, 4, 6, 7, 9, 12 and 22 change the current voice text. The rest confirm what it already says or sharpen a number.

## 30 example lines in Pulse's voice

Written for this report; none comes from a transcript. The facts are placeholders to show rhythm, as in the factory's own examples. American spelling, because the scripts are US-first.

**News Shorts**

1. Hook: "Your Game Pass bill goes up $3 next month, and Microsoft would rather you didn't notice."
2. Hook as a question: "Why does a 12-year-old game need a 90GB patch? Rockstar finally answered."
3. Verdict: "That's a bad trade. I'd keep the disc."
4. Translation: "Ubisoft calls it 'a strategic realignment'. That's company for 'it's delayed again'."
5. Consequence for you: "If you bought the deluxe edition, you paid $30 for three days and a horse."
6. Honest doubt: "One outlet has this, nobody has matched it, and I don't know yet either."
7. Warm take: "I didn't expect to say this about a remaster, but this is how you do it."
8. Kicker: "Eleven years of waiting, and the first thing you'll do is get lost on purpose."

**Why Shorts**

9. Hook: "You've never finished Skyrim, and Bethesda built it that way."
10. Hook as a question: "So why did the best-selling console of its year lose money on every box?"
11. Turn: "Here's the part that annoys me. It worked."
12. Shared habit: "You know that map full of icons you never clear? One studio got sued over it."
13. Kicker: "Which means the most hated feature of 2014 is the reason your favorite game exists."

**Rankings**

14. The rule: "There's one rule here. If you wouldn't replay it this weekend, it's out."
15. Entry verdict: "Number 6 is Far Cry 3, and I'll say it, the villain is doing all the work."
16. Against the crowd: "Everyone puts this one last. I've got it at number 4, and I'm ready to be yelled at."
17. Concession: "Fair enough, the camera is a mess. It's still the best level Nintendo made that decade."
18. Transition: "Number 3 fixed all of that, and then it broke something worse."
19. Outro: "That's my order, and number 2 is the one I'm least sure of."

**Documentaries**

20. Cold open: "In March 2004, a studio of 40 people had nine months of money and a game nobody wanted to publish."
21. Judgement in the wording: "It was a reckless plan, and it was the only one they had."
22. The chapter's one owned take: "I think this is the moment the series stopped being theirs."
23. "You" at a chapter turn: "You already know how the launch went. What you don't know is who saw it coming."
24. Dry aside: "The fix was scheduled for six weeks. It shipped two years later, which in this industry counts as punctual."
25. Chapter kicker: "They got their sequel. It cost them the studio."

**Weekly recap**

26. Open: "This week had three delays, one surprise launch and a $100 controller, and somehow the controller was the good news."
27. Thesis: "The pattern this week is simple. Everyone's charging more and shipping later."
28. Real enthusiasm: "And then there's the one I can't stop thinking about, a free update that's bigger than most sequels."
29. Owning a miss: "We called this a non-story last week. We were wrong, and here's what changed."
30. Kicker: "So that's the week. Two price rises, one apology and a game about a goose that outsold them all."

## Files

- Proposed voice text: `C:\Users\MORR\gaming-studio\pulse-gaming\reports\Voice study proposed voice.ts.txt`
- Transcripts (analysis only, kept out of git): `C:\Users\MORR\gaming-studio\pulse-gaming\research\voice-transcripts-2026-11\`
  - new downloads as `.vtt` with `meta\`;
  - the October set in `niche-corpus-2026-10-26\`;
  - measurements in `derived\` (`metrics.csv`, `tables.txt`, `tables2.txt`, `catchphrases.md`).
- Scripts: `C:\Users\MORR\gaming-studio\pulse-gaming\research\voice-study-scripts-2026-11\` (`plan.py`, `fetch.py`, `analyse.py`, `tables.py`, `tables2.py`). `fetch.py` resumes where it stopped if more downloads are wanted on another day; several hundred candidates are still listed.

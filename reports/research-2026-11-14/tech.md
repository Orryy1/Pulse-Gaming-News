# Pulse Gaming: cutting-edge AI and media technology (research, 14 Nov 2026)

Lens: what 2025 to Nov 2026 technology Pulse could run to be best in class, on the PC (RTX 4090 24 GB, 32 GB RAM, shared through the orchestrator) and the Mac mini (Apple silicon, 16 GB). Paid APIs only where clearly worth it. Paid Anthropic API paused; ElevenLabs in use.

Method: I grepped the factory (`C:\PulseFactory\factory\src`) first so nothing below duplicates what is built, then searched the web for the current state of each technology. Many 2026 sources are secondary blogs or aggregators that disagree with each other. Where they conflict I say so. **Every licence below must be re-read on the official model card before shipping.** None of the "expected effect" figures are measured. They are hypotheses for the factory's existing A/B machinery (`experiments.ts`, `weeklytest.ts`) to test.

---

## 1. What the factory already has (so these are upgrades, not duplicates)

| Area                    | Already built (file)                                                                                                                                                | Gap this report targets                                                                                                                          |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Depth / parallax        | Depth Anything V2 **small** splits stills into 3 layers (`render/parallax.py`)                                                                                      | Stills only. No temporally stable depth on _video_ clips, no depth-aware text or focus pulls                                                     |
| Generative video        | Wan 2.2 TI2V 5B in ComfyUI turns sketch stills into about 5 s of motion, tagged ILLUSTRATION (`assets/localvideo.ts`); FLUX.1-dev sketches (`assets/illustrate.ts`) | Fine as it is. Generative upgrades carry the most policy risk (section 2)                                                                        |
| "Reconstructions"       | RECONSTRUCTION · IN-GAME shots picked from licensed clips by label, with no generation (`assets/recon.ts`)                                                          | No real 3D. The camera can only follow the path the footage already took                                                                         |
| Vision judge            | qwen3-vl:8b through Ollama on the PC, used for frame flags, VOD shot descriptions and clip scoring (`assets/localvision.ts`, `vodindex/build.ts`)                   | An 8B model, judging frames rather than the finished render. No first-7-seconds violence gate                                                    |
| OCR                     | Windows OCR and Apple Vision text (`assets/ocr.ts`, `macocr.py`), used for camera push-ins on written words                                                         | Reads signs. Does not read the **game HUD** (minimap, wanted stars, money, mission text); the HUD corners are masked out (`footagefirst.ts:381`) |
| Apple tools             | Subject lift, saliency smart crop, aesthetics, sound classifier (`assets/apple*.py`)                                                                                | Stills and classification only. No text-prompted **video** object tracking                                                                       |
| Speech                  | ElevenLabs v3 and v4 with delivery tags (`editorial/voice.ts` VOICE_TAG_RULE); VoxCPM 2 with WhisperX locally (`voice/local.ts`)                                    | One take per line. No take selection                                                                                                             |
| Music                   | Epidemic beds, music scored to the edit with drop-outs (`render/musicplan.ts`), soundscape v3                                                                       | No series-signature music. No stems generated to the cut                                                                                         |
| Game audio              | Game audio bed; Apple classifier skips clips that are mostly music (`assets/gameaudio.ts`)                                                                          | Clips with **licensed radio** are thrown away entirely (`assets/library.ts:56`, `gameplay.ts:303`)                                               |
| Live moments            | Loudness, chat and transcript detector (`liveclips/detect.ts`); VOD miner (`vodindex/`)                                                                             | No game-state signal (wanted level jumps, "WASTED", mission passed)                                                                              |
| Slow motion / upscaling | A minterpolate mention only (`render/components/localvideo/plan.ts`); a minimum-width rule rather than upscaling (`librarystep.ts:19`)                              | No AI interpolation for replays, no super-resolution for 9:16 crops of 16:9 footage                                                              |
| QA                      | gfxaudit, scenecheck, releaseGate, whisperwords, doc visual forensics                                                                                               | Most checks run on the _plan_. No critic that watches the finished MP4 end to end                                                                |

---

## 2. Guardrails that shape every recommendation

1. **YouTube's inauthentic content policy.** It was renamed from "repetitious" on 15 Jul 2025 and clarified in Jul 2026 into three non-monetisable buckets: generic or repetitive, unsatisfying or off-putting, and AI personas on sensitive topics. YouTube says AI use is not itself the trigger; mass-produced, near-identical videos are ([TechCrunch, 20 Jul 2026](https://techcrunch.com/2026/07/20/youtube-clarifies-policies-around-ai-slop-and-upsetting-videos/); [Tubefilter, 13 Jul 2026](https://www.tubefilter.com/2026/07/13/youtube-inauthentic-content-monetization-policy-update/)). Critics note enforcement leans on whether a human face appears, which hits faceless channels ([TNW, 15 Jun 2026](https://thenextweb.com/news/youtube-ai-slop-crackdown-faceless-creators-collateral-damage)). **Implication:** the most defensible tech is tech that makes the owner's _own_ footage and real game footage richer (reading, tracking, 3D from real captures). Tech that invents footage is the least defensible.
2. **Altered or synthetic disclosure.** Realistic AI content that could pass for a real person, place or event must be labelled. Since May 2026 the label sits under the player on long-form and as an overlay on Shorts, and YouTube auto-labels using classifiers and C2PA ([TechWyse, May 2026](https://www.techwyse.com/news/platform-updates/youtube-automatic-ai-labels-disclosure-may-2026); [MBW](https://www.musicbusinessworldwide.com/youtube-will-now-automatically-detect-and-label-ai-videos/)). A Gaussian splat flythrough of real footage is a re-render of real captured content, so keep it tagged on screen as the factory already does with RECONSTRUCTION.
3. **Graphic gaming violence (reported 4 Sep 2026).** Graphic gaming violence is ad-eligible only after second 7; in the first 7 seconds it is not. Compilations built to shock, such as killing groups of NPCs, can be fully demonetised ([Dexerto](https://www.dexerto.com/gta/youtube-updates-gaming-violence-monetization-rules-ahead-of-gta-6-launch-3405945/)). This matters for GTA 6 Day N from 19 Nov.
4. **Take-Two and Rockstar against AI GTA content.** In Jul 2026 there were waves of DMCA takedowns of AI-generated "GTA 6 gameplay" on YouTube and X, and in Apr 2026 a cease-and-desist to GTASixJoker over AI images. The reported stance is that AI content using Rockstar IP is "unauthorized, confusing, and actionable" ([GTABoom](https://www.gtaboom.com/the-gta-6-ai-fake-problem-just-got-its-latest-legal-takedown-779e); [AllThings.how](https://allthings.how/why-take-two-s-dmca-strikes-on-ai-gta-6-videos-have-fans-expecting-trailer-3/)). **Never generate GTA-looking footage, worlds or characters** with video models or world models.
5. **Rockstar's video policy** welcomes gameplay uploads but frames its permission as "occasional, non-commercial" fan use. It bars pre-release leaks and story-spoiler cutscene compilations and reserves takedown rights ([Rockstar support](https://support.rockstargames.com/articles/7bNaeoMFTV0iUDGhStTXvz)). This is a standing risk for the whole GTA series, not just for these tools. The factory's spoiler guard already covers the spoiler clause.
6. **UK territory exclusions.** Tencent Hunyuan community licences say they do not apply in the EU, UK or South Korea ([HunyuanVideo-Foley NOTICE](https://huggingface.co/tencent/HunyuanVideo-Foley/blob/main/NOTICE)). The owner is UK-based, so Hunyuan-licensed models are out.
7. **Orchestrator.** Every GPU step below must run through `orch.lease` / `orch.mjs` as class `gpu` (or `heavy` for splat training), with Pulse at priority 60, tests at 20, and `--est` always given.

---

## 3. Candidates by area

Each entry gives: what it is and its state; whether it runs locally; licence; the Pulse use (video type, which second, what viewers see); expected effect; build difficulty; risks.

### 3.1 Game HUD and minimap reading (computer vision)

**What:** Read the GTA VI HUD in the owner's own stream footage frame by frame. That means minimap position, wanted stars, cash, on-screen mission or "WASTED" text, and vehicle state. Then geolocate each clip on the map.

- **Minimap geolocation:** crop the minimap and match it against a reference map the factory builds itself. Feature matching uses LightGlue with DISK or ALIKED. LightGlue code and weights are Apache-2.0, ALIKED is BSD-3, and SuperPoint must be avoided because its licence is restrictive ([LightGlue repo](https://github.com/cvg/LightGlue); [DISK variant card](https://b-61j.pages.dev/ETH-CVG/lightglue_disk/blame/main/README.md)). Build the reference map by stitching the owner's own minimap crops over days, rather than lifting Rockstar's map art. That keeps the rights clean and it grows as he explores.
- **HUD text and numerals:** PaddleOCR-VL 1.5 (Jan 2026) and 1.6 (May 2026) is a 0.9B model with text spotting ([PaddleOCR](https://www.paddleocr.ai/v3.6.0/en/index.html)). dots.ocr (1.7B) is an alternative. None is benchmarked on game fonts, so test on real frames. Wanted stars and icons are better handled by template matching (OpenCV) than by OCR.
- **Runs locally:** yes. All of it is light on the 4090, and template matching even runs on CPU.
- **Pulse use:**
  - **GTA 6 Day N Shorts, seconds 0 to 2:** a minimap-style location pin animates in ("Vice Beach, east pier") the moment the clip starts. A viewer can recognise the place before the line lands.
  - **During the clip:** a wanted-level ticker that pulses when stars change; "0 to 5 stars in 14 seconds" becomes a measured fact on screen, not a guess.
  - **End card:** a "Day N map": every spot tested so far, pinned. This is a binge hook into the series playlist.
  - **Live clips:** HUD events become a fourth signal in `liveclips/detect.ts` (stars jump, "WASTED", mission passed), so the detector catches gameplay peaks that are quiet on chat.
  - **Docs and "why" Shorts:** "where in Leonida" maps for any owner clip.
- **Expected effect:** retention in the first 3 seconds (place recognition is an instant hook for GTA audiences who are learning the map); returning viewers through the cumulative map; better moment picking means more Shorts worth posting. Hypothesis: +3 to 6 points of 3-second hold on Day N Shorts; test it with an A/B of the pin on and off.
- **Difficulty:** medium. HUD layout per game is a one-off config. Map stitching from minimap crops is the hard part; LightGlue plus a homography and a running mosaic is about a week of build.
- **Risks:** low. It is the owner's footage and the factory's own graphics. Do not overlay Rockstar's logo or map art. The current HUD masking (`footagefirst.ts`, `reconplan.ts`) must stay for other uses.

### 3.2 Audio separation: rescue clips with licensed radio, and isolate character dialogue

**What:** Music-source separation models. The state of the art is the BS-RoFormer and Mel-Band RoFormer family ([Mel-RoFormer paper](https://arxiv.org/html/2409.04702v1)). Smule released an MIT checkpoint in late 2025 ([arXiv 2510.25745](https://arxiv.org/html/2510.25745v1)). The MVSEP community lists 2026.07 vocal models at 12.33 SDR, though its best models are paid-only ([MVSEP news](https://mvsep.com/news)). Separate "speech / music / effects" (cinematic DnR-style) models exist in the open `audio-separator` ecosystem.

- **Runs locally:** yes, a few seconds per minute of audio on the 4090. Mel-Band RoFormer also runs on the Mac's GPU (MPS).
- **Licence:** varies by checkpoint, from MIT to research-only. Pick an MIT or Apache checkpoint.
- **Pulse use:**
  - **GTA 6 Day N and gameplay Shorts:** at the moment any clip with radio audible is dropped (`assets/library.ts:56`). GTA VI driving clips will very often have the radio on. Instead: separate, drop the music stem, keep engine, police and dialogue, and lay the factory's own bed under it. Viewers hear the real game world, not a clip that was thrown away or played silent.
  - **Character quotes:** cleaner dialogue stems for `charquotestep.ts`, with no score under the line.
  - **Game audio bed:** effects-only stems let the bed run louder without music clashing with Pulse's music.
  - **Auto-dubbing:** Content ID claims block YouTube auto-dubbing ([YouTube blog](https://blog.youtube/news-and-events/youtube-auto-dubbing-expressive-speech/)), so clean audio keeps that door open if the owner ever turns localisation back on.
- **Expected effect:** more usable owner footage (likely a large share of driving clips), fewer Content ID claims, and stronger "real game sound" moments (the owner's 12 Nov ask).
- **Difficulty:** low to medium. Wrap a model in a Python step, then add a gate: re-run Apple's sound classifier and the existing lyrics/DJ transcript check on the residual, then upload privately and read YouTube's built-in copyright Checks before scheduling.
- **Risks:** separation is not perfect. Faint lyrics can leak and still match Content ID, so the private-upload Checks gate is mandatory. Removing music is not a licence: the clip's rights position is unchanged; this only avoids claims on the song.

### 3.3 Bigger local vision judge plus a first-7-seconds safety gate

**What:** The factory runs qwen3-vl:8b. On a 24 GB card, 2026 guides put Qwen3-VL 32B (quantised), Qwen3.x 30 to 35B-A3B MoE and Gemma 4 26B-A4B (released 2 Apr 2026, video input at all sizes) in reach ([insiderllm guide](https://insiderllm.com/guides/vision-models-locally/); [Roboflow compare](https://playground.roboflow.com/models/compare/gemma-4-26b-a4b-vs-qwen3-vl-30b-a3b-instruct); [MindStudio](https://www.mindstudio.ai/blog/gemma-4-vs-qwen-3-5-open-weight-comparison)). One guide warns that Ollama does not wire vision for some newer Qwen builds, so use llama.cpp or vLLM for those. Model names beyond Qwen3-VL in these sources are unverified, so check Hugging Face.

- **Paid option:** Gemini Flash video understanding, with timestamps to the second, up to about 90 minutes per call. A third-party estimate puts it at about $1.70 per analysed hour ([Vorp Labs](https://vorplabs.com/models/video-understanding-costs); [Google docs](https://ai.google.dev/gemini-api/docs/interactions/video-understanding)). One owner stream a day is roughly $50 a month. Worth a trial for the VOD miner only if the local model misses moments.
- **Runs locally:** yes, but a 30B-class MoE takes about 18 to 20 GB of VRAM, so it must lease the GPU and never run alongside Wan, FLUX or VoxCPM.
- **Licence:** Qwen is Apache-2.0 for most sizes (check the card). Gemma uses the Gemma terms, which allow commercial use.
- **Pulse use:**
  - **Every GTA Short and gameplay Short, seconds 0 to 7:** a dedicated gate samples frames at 4 fps through second 8 and flags graphic violence. Flagged clips are re-ordered so the payoff lands after second 8, or blurred. This follows YouTube's Sept 2026 rule and protects ad revenue in launch week, when GTA chaos clips are most likely.
  - **Spoiler gate second opinion** for the 4-week GTA spoiler window (`sceneindex/spoilers.ts`).
  - **Per-sentence picture-to-line scoring** for docs: the 29 Oct forensics found 0.74 to 1.22 out of 3, and a bigger judge scores more reliably.
- **Expected effect:** protects RPM (not views) and lifts doc visual-match scores. It is the cheapest insurance in this report.
- **Difficulty:** low. Swap the model behind `LOCAL_VISION_MODEL` and add one gate step.
- **Risks:** the VRAM contention needs the orchestrator. False positives could over-blur clips, so send borderline cases to the owner's Discord tap.

### 3.4 Text-prompted tracking and video depth: tracked callouts, text behind the subject, focus pulls

**What:**

- **SAM 3** (Meta, Nov 2025) detects, segments and tracks anything in video from a _text_ prompt ("the police car", "the player character"). It uses the custom SAM License: commercial use allowed, royalty-free, attribution in publications, no reverse engineering, and Meta can change the terms ([GitHub](https://github.com/facebookresearch/sam3); [Roboflow licence summary](https://roboflow.com/model-licenses/segment-anything-3)).
- **Video depth:** Video Depth Anything gives temporally stable depth for long videos ([arXiv 2501.12375](https://arxiv.org/html/2501.12375v1)). Depth Anything 3 (ByteDance Seed, Nov 2025) handles any number of views. Its code is Apache-2.0, but some checkpoints (Giant, Nested) are CC BY-NC ([DA3 aggregator](https://awesome.ecosyste.ms/projects/github.com%2FByteDance-Seed%2FDepth-Anything-3); [ComfyUI node notes](https://github.com/Ltamann/ComfyUI-DepthAnythingV3-TBG)). Use only Apache-licensed sizes, as the factory already does with V2 small.
- **Runs locally:** yes, both on the 4090. SAM 3 is about 1B parameters.
- **Pulse use:**
  - **Shorts hook, seconds 0 to 1.5:** the title word sits _behind_ the moving car or character, using the depth or SAM mask, on real footage rather than a still. This is the premium "text behind subject" look, currently only possible on stills through Apple subject lift.
  - **Rankings and "why" Shorts:** the hand-drawn circle or arrow (now only on OCR'd words, `assets/ocr.ts`) can lock onto a _moving_ object as it is named ("this truck", "the NPC on the left"), with a spotlight vignette following it.
  - **Docs:** depth-driven focus pulls and fog layers on trailer and gameplay clips, the video version of today's still parallax.
  - **Thumbnails:** clean subject cut-outs from any frame of a video, not just stills.
- **Expected effect:** stronger first-second visual novelty (Shorts swipe-away is concentrated in seconds 1 to 3, though benchmarks are vendor-quoted, around 70 to 80% hold at 3 s ([bytecap](https://www.bytecap.io/research/youtube-shorts-retention-benchmarks))). It also clarifies what the narration is pointing at, which the clarity-first rule asks for.
- **Difficulty:** medium. A mask cache per clip, plus Remotion components that take a mask video. Mask edges on fast motion need feathering.
- **Risks:** low. These are edits of real footage, so no synthetic-content label is needed. Keep it from becoming the same template every time (the inauthentic risk is repetition, not the tool): rotate the effect via `shortcraft.ts` rules.

### 3.5 3D reconstruction from footage: Gaussian splat flythroughs of real game locations

**What:** Rebuild a game location in 3D from video and fly a virtual camera through it.

- **Feed-forward route:** AnySplat (MIT, OpenRobotLab) turns unposed images or video into Gaussians and camera poses in one pass ([GitHub](https://github.com/thinhlpg/AnySplat); [review](https://www.themoonlight.io/en/review/anysplat-feed-forward-3d-gaussian-splatting-from-unconstrained-views)). Depth Anything 3 also does feed-forward 3DGS.
- **Optimised route (best quality):** COLMAP or GLOMAP for poses, then gsplat or nerfstudio training. These are open-source tools; a standard 2026 tutorial covers video to splat to flythrough ([markaicode](https://www.markaicode.com/3d-gaussian-splatting-video-to-3d-environments/)).
- **Rendering:** Spark 2.x (World Labs, **MIT**, three.js, streaming level of detail) renders splats in a browser context ([GitHub](https://github.com/sparkjsdev/spark); [Spark 2.0 blog](https://worldlabs.ai/blog/spark-2.0)). three.js r186 added native splats ([radiancefields](https://radiancefields.com/platforms/three-js)). Remotion already renders three.js through `@remotion/three`, so a splat camera move is just another composition.
- **Not usable:** Apple SHARP (single image to splat in under a second) has research-only, non-commercial weights ([apple/ml-sharp](https://github.com/apple/ml-sharp); [mirror card](https://huggingface.co/AEmotionStudio/sharp/blob/main/README.md)). World Labs Marble generates _invented_ worlds, with commercial rights on Pro and splat creation in beta since 30 Oct 2026 ([Marble docs](https://docs.worldlabs.ai/marble/export/gaussian-splat/index.md)). Inventing a GTA world breaks guardrail 4, so do not use it for game IP.
- **Runs locally:** yes. Optimisation is about 10 to 30 minutes per scene on the 4090 (class `heavy`). The Mac can render but should not train.
- **Pulse use:**
  - **Documentary chapter openers, first 5 seconds:** the camera rises from street level out of the real location, orbits a landmark and settles onto the first shot. This is the Noclip / Ahoy "impossible camera", made honestly from captured footage and tagged RECONSTRUCTION · IN-GAME like today's `ReconShot`.
  - **GTA 6 Day N, second 0:** a 1.5-second fly-in to the day's test spot, chained with the 3.1 location pin.
  - **"Every secret on this street" Shorts:** a frozen moment you can orbit (bullet-time) when built from a single still burst.
- **Best input:** ask the owner for 20 to 40 seconds of photo-mode or free-camera orbit footage per landmark, with a slow, steady motion and no moving traffic. Feeding gameplay clips in gives ghosting from moving cars and people.
- **Expected effect:** the strongest "nobody else does this" signature for docs. It also counts as clear human editorial input against inauthentic-content concerns, since it needs an owner capture plus an edit. Hypothesis: better retention on doc openings (the steepest drop on long-form) and more shares.
- **Difficulty:** high. Expect artefacts (floaters, smeared HUD), so the HUD must be masked out before training. The existing ffmpeg measurement gates need a splat-specific check (render 3 views and score sharpness and floaters with the VLM).
- **Risks:** a derivative of Rockstar's game assets, the same position as gameplay footage. It is not AI-invented, but keep it tagged and never present it as official. If a splat looks photoreal, consider ticking the synthetic disclosure box anyway.

### 3.6 Instant replay: AI slow motion and super-resolution for vertical crops

**What:**

- **Interpolation:** RIFE (open source, MIT, real-time on the 4090) and GIMM-VFI for more realistic motion ([RIFE](https://cdn.jsdelivr.net/gh/hzwer/eccv2022-rife@main/README.md); [REAL Video Enhancer](https://github.com/TNTwise/REAL-Video-Enhancer)).
- **Super-resolution:** FlashVSR (Alibaba, fast) and SeedVR2 (ByteDance, 3B open, more detailed but slower). On a 4090, a Sept 2026 test took 186 s (FlashVSR) against 647 s (SeedVR2 7B) for one 1440p clip ([ComfyUI upscaling handbook](https://blog.comfy.org/p/upscaling-in-comfyui); [Upsampler comparison](https://upsampler.com/blog/seedvr-vs-flashvsr-ai-video-super-resolution-2026); [ComfyUI docs](https://docs.comfy.org/tutorials/utility/video-upscale)).
- **Runs locally:** yes, both on the 4090.
- **Pulse use:**
  - **GTA 6 Day N and gameplay Shorts:** the "money moment" (a crash, a stunt, a glitch) replays at 0.25x with a REPLAY tag and a whoosh. This is a staple of human gaming editors that the factory lacks.
  - **Every 9:16 Short cut from 16:9 footage:** the crop from 1080p is about 607x1080 scaled to 1080x1920, a 1.78x blow-up. FlashVSR on the crop sharpens text, faces and car detail, so Shorts look native rather than cropped.
- **Expected effect:** replays add a second payoff beat and push Shorts towards a loop. Sharper crops lift perceived quality.
- **Difficulty:** low (RIFE) to medium (FlashVSR per clip, about 1 to 3 GPU minutes per 10 s; budget it per Short).
- **Risks:** artefacts on HUD and fast motion, so mask or skip clips where the HUD dominates. Super-resolution can hallucinate texture; an ordinary enhancement does not need disclosure.

### 3.7 A critic that watches the finished render

**What:** an agent that watches the _final MP4_ (frames at 2 fps plus a WhisperX transcript) and checks: does the picture match the line at each sentence; are graphics readable in time; is there dead air, black frames or a repeated shot. It emits timeline fixes (swap clip X at 00:41, extend card Y) for one automatic re-render. Open agentic editors such as OpenChatCut (AGPL), OpenCardboard (MIT) and Palmier Pro show the 2026 pattern of agents operating a real timeline ([OpenChatCut](https://www.producthunt.com/products/openchatcut?launch=openchatcut); [IndieHackers](https://www.indiehackers.com/post/i-built-an-open-source-video-editor-where-the-ai-actually-drives-the-timeline-d8d99de1c6)). The factory is already its own editor, so borrow the _loop_, not the tools (the AGPL code must not be pulled in).

- **Runs locally:** yes with the bigger VLM (3.3). Gemini Flash video is the paid option at about $0.03 per minute for whole-video passes on docs only.
- **Pulse use:** every long video and documentary before the release gate; Shorts get a 10-second spot-check on the hook. Viewers never see it, but they see fewer wrong-game pictures (the open 5 Nov director fault) and fewer misaligned graphics.
- **Expected effect:** better average quality; directly addresses the 12 Nov rule that graphics must earn their place and the 30 Oct "test everything generated" rule.
- **Difficulty:** medium. A timeline-op schema already exists implicitly in the plan files; add a diff-and-re-render step.
- **Risks:** a critic loop that over-edits; cap it at one revision pass.

### 3.8 Music: series-signature scores and stems generated to the cut

**What:**

- **ACE-Step 1.5 (StepFun):** official cards say MIT (changed from Apache), state that generated music may be used commercially, and describe the training data as licensed, royalty-free or public-domain. There is no independent audit of that claim ([HF card](https://huggingface.co/ACE-Step/acestep-v15-base/blob/main/README.md); [ComfyUI wiki](https://comfyui-wiki.com/en/models/ace-step/ace-step-v1-5)).
- **Eleven Music (paid, Aug 2025):** licensing deals with Merlin and Kobalt; commercial use from paid tiers; terms bar making music for commercial music libraries ([The Decoder](https://the-decoder.com/elevenlabs-launches-eleven-music-an-ai-music-generator-cleared-for-broad-commercial-use/)).
- **Runs locally:** ACE-Step yes, on the 4090. Eleven Music is an API on the existing ElevenLabs account.
- **Pulse use:**
  - **A sonic identity per series:** "GTA 6 Day N" gets its own 4-second sting at second 0 and a matching outro loop, the same every day, so repeat viewers recognise the series by ear.
  - **Docs:** cues generated to `musicplan.ts` section lengths, with separate stems (drums, pads), so a drop lands exactly on the key line rather than on the nearest loop point of an Epidemic bed.
- **Expected effect:** brand recall and a more film-like feel on docs. Smaller direct effect on CTR.
- **Difficulty:** medium. ACE-Step quality varies, so generate several, score them (loudness, key, Apple sound classifier) and keep a vetted library rather than generating per video.
- **Risks:** Content ID false matches from third parties who register AI music; fingerprint the library by private test upload. ACE-Step's training-data claim is self-reported. Keep Epidemic as the default and use generated cues for signature pieces.

### 3.9 Speech: voice direction, take selection, dubbing

- **State:** Eleven v4 and v4 Turbo launched 28 Sep 2026: more emotive, better audio-tag adherence, stackable tags, SSML breaks disabled, 90+ languages, 10-second clones ([ElevenLabs blog](https://elevenlabs.io/blog/eleven-v4); [The Decoder](https://the-decoder.com/elevenlabs-new-v4-speech-model-makes-ai-voices-more-expressive-and-consistent/)). The factory already uses v4 and delivery tags (`VOICE_TAG_RULE`).
- **Upgrade, take selection:** for the hook line (seconds 0 to 3) and each Short's loop line, render 3 takes, then score them on pace (WhisperX words per second against the target), pitch range, hesitation or artefacts (the existing breathcheck) and alignment to the cut. Keep the best take. Cost is about 3x on roughly 15 words per Short, which is trivial against the ElevenLabs surplus. Expected effect: a stronger opening line on every Short.
- **Local duration-controlled TTS:** IndexTTS2 can hit an exact duration with separate emotion control ([arXiv](https://arxiv.org/html/2506.21619v1); [GitHub](https://github.com/index-tts/index-tts)), but its commercial licence is unclear (the README says to contact bilibili). VoxCPM 2 is already local. Do not adopt IndexTTS2 until the licence is confirmed in writing.
- **Dubbing:** YouTube auto-dubbing reached all creators in Feb 2026; Expressive Speech covers 8 languages; lip sync is a pilot; Content ID claims and videos over 120 minutes block it ([YouTube blog](https://blog.youtube/news-and-events/youtube-auto-dubbing-expressive-speech/); [PPC Land](https://ppc.land/youtube-auto-dubbing-tops-6m-daily-viewers-expands-to-27-languages)). **The owner switched localisation off on 11 Nov**, so this is parked. Clean audio (3.2) keeps it possible later.
- **Risks:** none beyond existing practice. The voice is synthetic but not passed off as a real person.

### 3.10 Generative video (open and closed): keep narrow

- **Open:** the newest open Wan flagship is still Wan 2.2 (Apache-2.0); Wan 2.5, 2.6 and 3.0 are API-only ([HowAIWorks](https://howaiworks.ai/alibaba-wan-open-weights-stopped-at-2-2/)). LTX-2 and 2.3 (Lightricks; 19 to 22B; audio and video together; up to 4K with FP8 on 24 GB) use a community licence that allows commercial use under about $10M revenue; some sites claim Apache, so verify ([OpenSourceForU, Jan 2026](https://www.opensourceforu.com/2026/01/ltx-2-from-lightricks-delivers-native-4k-audio-video-with-fully-open-weights/); [DigitalApplied](https://www.digitalapplied.com/blog/ltx-2-3-open-source-ai-video-generation-synchronized-audio)). MiniMax H3 (33B, Aug 2026) needs about 134 GiB, so it is not local ([Programming Insider](https://programminginsider.com/minimax-h3-open-weight-release-gives-developers-a-33-billion-parameter-video-model-with-full-api-access/)). LingBot-Video (Apache-2.0, Jul 2026) is aimed at robotics ([ComfyUI wiki](https://comfyui-wiki.com/en/news/2026-07-09-lingbot-video-moe-open-source)).
- **Closed:** Veo 3.1 and Kling 3.0 lead; the Sora API was retired on 24 Sep 2026 ([tech-insider](https://tech-insider.org/veo-3-1-api-setup-sora-2-migration-2026/); [devtk pricing](https://devtk.ai/en/blog/ai-video-generation-pricing-2026/)).
- **Pulse use:** only the existing lane, ILLUSTRATION-tagged sketch motion for doc lines about real-world events (studio offices, people at desks). An LTX-2.3 trial could replace Wan 2.2 for better motion with the same look and the same tags. **Never** generate game-like scenes, characters or "gameplay" (guardrail 4), and never fake a real person.
- **Effect:** marginal. **Risk:** highest of any category (DMCA, misleading content, inauthentic content). Low priority.

### 3.11 World models: watch, do not use on game IP

Open interactive world models now run on consumer GPUs: Overworld Waypoint-1.5 (Apache-2.0, Apr 2026, 720p up to 60 fps on 3090 to 5090) ([HF blog mirror](https://good23hfaccelerating.pages.dev/blog/waypoint-1-5)), AMAP ABot-World-0 (5B, Apache-2.0, about 19 GiB) ([runtimewire](https://runtimewire.com/article/amap-abot-world-0-interactive-video-world-rtx-5090)) and LingBot-World 2.0 (14B) ([remio](https://www.remio.ai/post/ant-group-lingbo-open-sources-real-time-interactive-world-model-lingbot-world-2-0)). Genie 3 has no public weights.

- **Tempting use:** "walk into the trailer still". That would be AI-invented GTA footage, exactly what Take-Two strikes, and misleading under YouTube's rules. **Verdict: do not use on game IP.** Splats from real captures (3.5) are the honest version of the same wow.

### 3.12 Video-to-audio Foley: blocked for now

HunyuanVideo-Foley's licence excludes the UK ([NOTICE](https://huggingface.co/tencent/HunyuanVideo-Foley/blob/main/NOTICE)). MMAudio's code is MIT, but its weights are labelled CC-BY-NC on mirrors while the official card says MIT, which is unresolved ([mirror card](https://huggingface.co/AEmotionStudio/mmaudio-models/blob/main/README.md); [official](https://huggingface.co/hkchengrex/MMAudio)). **Verdict:** keep soundscape v3 and the ElevenLabs Sound Effects API for silent trailer or stock clips. Revisit MMAudio only if the official licence is confirmed MIT.

### 3.13 Relighting: low value

Light-A-Video, RelightVid and TC-Light are research-grade, IC-Light-based and prone to flicker ([Light-A-Video](https://arxiv.org/html/2502.08590v2); [TC-Light](https://ar5iv.arxiv.org/html/2506.18904)). Light-X (ICLR 2026) unifies camera and light control, but its code was listed as TBD. Game footage already has designed lighting. The only use worth a test is matching mood across thumbnail composites. Skip.

### 3.14 AI motion graphics

The factory already has Remotion packs, motifs and the Pulse universe, and the repo has HyperFrames modules (`lib/hyperframes-*`). The upgrade is **data-driven** graphics, not new tooling: graphics fed by 3.1 (HUD numbers, map pins), 3.4 (masks and tracks) and 3.5 (3D camera paths). That turns "templated overlays" into graphics no one else can make, because they come from Pulse's own measurements of the footage. This is also the best defence against the "generic or repetitive" bucket.

---

## 4. Ranked recommendations (impact, then feasibility)

| Rank | Idea                                                                                                                               | Where viewers see it                                 | Main win                                                    | Difficulty    | Risk          |
| ---- | ---------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- | ----------------------------------------------------------- | ------------- | ------------- |
| 1    | GTA HUD and minimap reader: location pins, wanted-level ticker, HUD events as a live-clip signal (3.1)                             | GTA 6 Day N, seconds 0 to 2 plus end map; live clips | Hook retention, binge, more good moments                    | Medium        | Low           |
| 2    | RoFormer separation to rescue radio clips and isolate dialogue, behind a private-upload copyright-Checks gate (3.2)                | All GTA and gameplay Shorts; character quotes        | Usable footage up, Content ID claims down                   | Low to medium | Low to medium |
| 3    | Bigger local VLM plus a first-7-seconds graphic-violence gate (3.3)                                                                | Every GTA Short                                      | Protects RPM in launch week; better doc picture matching    | Low           | Low           |
| 4    | SAM 3 and video depth: text behind the moving subject, tracked circles, focus pulls (3.4)                                          | Shorts seconds 0 to 1.5; rankings; docs              | First-second novelty, clarity                               | Medium        | Low           |
| 5    | Gaussian splat flythroughs from owner photo-mode captures, AnySplat or gsplat rendered with Spark in Remotion (3.5)                | Doc chapter openers; Day N fly-in                    | Signature "impossible camera"; strong editorial fingerprint | High          | Medium        |
| 6    | Instant replay: RIFE slow motion plus FlashVSR on 9:16 crops (3.6)                                                                 | Gameplay Shorts payoff; all crops                    | Second payoff beat, native-looking Shorts                   | Low to medium | Low           |
| 7    | A critic that watches the final MP4 and fixes the timeline in one pass (3.7)                                                       | Docs and long videos, invisible                      | Fewer wrong pictures and unreadable graphics                | Medium        | Low           |
| 8    | Series-signature music with ACE-Step 1.5 (MIT) and stems scored to the cut, plus 3-take hook selection on ElevenLabs v4 (3.8, 3.9) | Day N sting at second 0; doc cues; hook lines        | Recognition, polish                                         | Medium        | Low to medium |

**Do not build:** world models or video generation on game IP (3.10, 3.11); Hunyuan-licensed models (UK excluded); Apple SHARP or MMAudio weights until their licences are confirmed; relighting.

**Suggested order before 19 Nov:** 3 (one day) then 2 (two days) then the first half of 1 (HUD numbers and events; the minimap mosaic follows in week 1 of the series). 4, 6 and 7 next. 5 as a research spike once the owner can record photo-mode orbits after launch (spoiler-safe locations only).

---

## 5. Sources (all accessed 14 Nov 2026)

Policy: [TechCrunch, YouTube AI slop clarification](https://techcrunch.com/2026/07/20/youtube-clarifies-policies-around-ai-slop-and-upsetting-videos/) · [Tubefilter, inauthentic content update](https://www.tubefilter.com/2026/07/13/youtube-inauthentic-content-monetization-policy-update/) · [TNW, faceless creators](https://thenextweb.com/news/youtube-ai-slop-crackdown-faceless-creators-collateral-damage) · [TechWyse, AI labels May 2026](https://www.techwyse.com/news/platform-updates/youtube-automatic-ai-labels-disclosure-may-2026) · [MBW, auto AI labels](https://www.musicbusinessworldwide.com/youtube-will-now-automatically-detect-and-label-ai-videos/) · [Dexerto, gaming violence monetisation](https://www.dexerto.com/gta/youtube-updates-gaming-violence-monetization-rules-ahead-of-gta-6-launch-3405945/) · [GTABoom, Take-Two AI takedowns](https://www.gtaboom.com/the-gta-6-ai-fake-problem-just-got-its-latest-legal-takedown-779e) · [AllThings.how](https://allthings.how/why-take-two-s-dmca-strikes-on-ai-gta-6-videos-have-fans-expecting-trailer-3/) · [Rockstar video policy](https://support.rockstargames.com/articles/7bNaeoMFTV0iUDGhStTXvz) · [YouTube auto dubbing blog](https://blog.youtube/news-and-events/youtube-auto-dubbing-expressive-speech/) · [PPC Land, auto dubbing](https://ppc.land/youtube-auto-dubbing-tops-6m-daily-viewers-expands-to-27-languages)

Vision, 3D, depth: [LightGlue](https://github.com/cvg/LightGlue) · [LightGlue DISK card](https://b-61j.pages.dev/ETH-CVG/lightglue_disk/blame/main/README.md) · [PaddleOCR](https://www.paddleocr.ai/v3.6.0/en/index.html) · [SAM 3 repo](https://github.com/facebookresearch/sam3) · [SAM 3 licence summary](https://roboflow.com/model-licenses/segment-anything-3) · [Video Depth Anything](https://arxiv.org/html/2501.12375v1) · [DA3 project](https://awesome.ecosyste.ms/projects/github.com%2FByteDance-Seed%2FDepth-Anything-3) · [DA3 ComfyUI licence notes](https://github.com/Ltamann/ComfyUI-DepthAnythingV3-TBG) · [AnySplat](https://github.com/thinhlpg/AnySplat) · [AnySplat review](https://www.themoonlight.io/en/review/anysplat-feed-forward-3d-gaussian-splatting-from-unconstrained-views) · [Video to 3DGS tutorial](https://www.markaicode.com/3d-gaussian-splatting-video-to-3d-environments/) · [Spark](https://github.com/sparkjsdev/spark) · [Spark 2.0](https://worldlabs.ai/blog/spark-2.0) · [three.js splats](https://radiancefields.com/platforms/three-js) · [Apple ml-sharp](https://github.com/apple/ml-sharp) · [SHARP licence mirror](https://huggingface.co/AEmotionStudio/sharp/blob/main/README.md) · [Marble splat export docs](https://docs.worldlabs.ai/marble/export/gaussian-splat/index.md) · [Local VLM guide](https://insiderllm.com/guides/vision-models-locally/) · [Gemma 4 vs Qwen3-VL](https://playground.roboflow.com/models/compare/gemma-4-26b-a4b-vs-qwen3-vl-30b-a3b-instruct) · [MindStudio, Gemma 4 vs Qwen 3.5](https://www.mindstudio.ai/blog/gemma-4-vs-qwen-3-5-open-weight-comparison) · [Gemini video docs](https://ai.google.dev/gemini-api/docs/interactions/video-understanding) · [Vorp Labs video cost](https://vorplabs.com/models/video-understanding-costs)

Video generation, world models, enhancement: [HowAIWorks, Wan open weights](https://howaiworks.ai/alibaba-wan-open-weights-stopped-at-2-2/) · [LTX-2](https://www.opensourceforu.com/2026/01/ltx-2-from-lightricks-delivers-native-4k-audio-video-with-fully-open-weights/) · [LTX-2.3](https://www.digitalapplied.com/blog/ltx-2-3-open-source-ai-video-generation-synchronized-audio) · [MiniMax H3](https://programminginsider.com/minimax-h3-open-weight-release-gives-developers-a-33-billion-parameter-video-model-with-full-api-access/) · [LingBot-Video](https://comfyui-wiki.com/en/news/2026-07-09-lingbot-video-moe-open-source) · [Sora API retirement and Veo](https://tech-insider.org/veo-3-1-api-setup-sora-2-migration-2026/) · [Video API pricing](https://devtk.ai/en/blog/ai-video-generation-pricing-2026/) · [Waypoint-1.5](https://good23hfaccelerating.pages.dev/blog/waypoint-1-5) · [ABot-World-0](https://runtimewire.com/article/amap-abot-world-0-interactive-video-world-rtx-5090) · [LingBot-World 2.0](https://www.remio.ai/post/ant-group-lingbo-open-sources-real-time-interactive-world-model-lingbot-world-2-0) · [ComfyUI upscaling handbook](https://blog.comfy.org/p/upscaling-in-comfyui) · [ComfyUI video upscale docs](https://docs.comfy.org/tutorials/utility/video-upscale) · [SeedVR vs FlashVSR](https://upsampler.com/blog/seedvr-vs-flashvsr-ai-video-super-resolution-2026) · [RIFE](https://cdn.jsdelivr.net/gh/hzwer/eccv2022-rife@main/README.md) · [REAL Video Enhancer](https://github.com/TNTwise/REAL-Video-Enhancer) · [Light-A-Video](https://arxiv.org/html/2502.08590v2) · [TC-Light](https://ar5iv.arxiv.org/html/2506.18904) · [FLUX.1-dev licence](https://open.windriver.com/info/uni-license-list/licenses/flux-1-nc.html)

Audio and editing: [Eleven v4](https://elevenlabs.io/blog/eleven-v4) · [The Decoder, v4](https://the-decoder.com/elevenlabs-new-v4-speech-model-makes-ai-voices-more-expressive-and-consistent/) · [IndexTTS2 paper](https://arxiv.org/html/2506.21619v1) · [IndexTTS repo](https://github.com/index-tts/index-tts) · [ACE-Step 1.5 card](https://huggingface.co/ACE-Step/acestep-v15-base/blob/main/README.md) · [ACE-Step wiki](https://comfyui-wiki.com/en/models/ace-step/ace-step-v1-5) · [Eleven Music](https://the-decoder.com/elevenlabs-launches-eleven-music-an-ai-music-generator-cleared-for-broad-commercial-use/) · [Mel-RoFormer](https://arxiv.org/html/2409.04702v1) · [Smule RoFormer, MIT](https://arxiv.org/html/2510.25745v1) · [MVSEP news](https://mvsep.com/news) · [HunyuanVideo-Foley NOTICE](https://huggingface.co/tencent/HunyuanVideo-Foley/blob/main/NOTICE) · [MMAudio mirror licence](https://huggingface.co/AEmotionStudio/mmaudio-models/blob/main/README.md) · [OpenChatCut](https://www.producthunt.com/products/openchatcut?launch=openchatcut) · [Agent-driven editor](https://www.indiehackers.com/post/i-built-an-open-source-video-editor-where-the-ai-actually-drives-the-timeline-d8d99de1c6) · [Shorts retention benchmarks](https://www.bytecap.io/research/youtube-shorts-retention-benchmarks)

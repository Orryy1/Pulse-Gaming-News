# Pulse GPU ideas (20 Nov 2026)

These are the things the PC's tools could add to Pulse videos. The tools are the RTX 4090, Blender 5.2, FLUX, Wan 2.2, ACE-Step, qwen3-vl, Real-ESRGAN, depth, Demucs, Whisper and VoxCPM. Every one goes behind a switch, is proven on real episodes and is trialled on half the videos before it is switched on fully.

## Being built now

| Idea                                                                                                                                                                                               | Helper branch        | What viewers get                                                                      |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- | ------------------------------------------------------------------------------------- |
| Blender 3D scenes: ranking podium, 3D sales charts, documentary evidence desk, 3D title cards, globe flyovers, Pulse ident                                                                         | claude/blender       | Premium 3D moments no other faceless gaming channel has                               |
| Depth 3D moves on still pictures (orbit, pop-out), plus a test of every built-but-off visual feature                                                                                               | claude/visual-extras | Stills that move like camera shots                                                    |
| Real game sound under the narration (Demucs keeps the sound effects, drops the soundtrack); original Pulse theme and era-matched music (ACE-Step)                                                  | claude/gpu-audio     | Videos that sound like the game, without Content ID claims; a sound viewers recognise |
| Frame filling instead of blurred bars; sharp upscaled retro pictures; several thumbnails per video ranked by the vision model; one GPU-only format (frame-matched comparisons or pixel-peep zooms) | claude/gpu-visuals   | Clean full frames, crisp retro footage, more clicks                                   |

## Next, once those are proven

1. **Animated archive photos (Wan 2.2).** Old press photos and concept art get gentle, labelled motion in documentaries. Never fake gameplay, and synthetic media is flagged on upload.
2. **The viewer's choice Short.** The vision model finds the funniest or most surprising moment in Martin's stream VODs every day, and the GPU makes a Short of it with zooms and captions.
3. **"Spot the difference" Shorts.** Two frames from a remaster and the original, aligned by the vision model, with a wipe. It invites comments ("I didn't notice the lighting").
4. **Live data visuals.** Steam player counts and price history drawn as Blender charts, refreshed for each video.
5. **Per-game colour grade.** The vision model reads a game's palette and the grade and graphics take its colours, so every video feels made for that game.
6. **Speech-timed captions with the game's own fonts.** Only where the font licence allows; otherwise styled to match.
7. **A recurring original mascot or host character** for the brand (FLUX plus Blender). Only with Martin's yes, after the desk-voice experiment ended badly.

## Rules

- No game assets beyond rights-cleared footage and stills.
- No AI pictures passed off as real games, and no named songs in music prompts.
- Every GPU job goes through the orchestrator queue; tests run at priority 20.
- A feature that fails or is late falls back to the normal graphic and never holds up a video.

# Pulse handover, 3 Dec 2026, 08:50 UTC

## State

- Mac runs release 8e8e8694c (healthy). Live since 06:30: pre-render swap fix (`claude/prerender-swaps`), release-check limits and recut (`claude/release-gate-limits`). `PRE_RENDER_GATE=false` in the Mac's `.env` (backup `.env.bak-20261203-prerender`) until the co-op ranking is through; then `true` and `bash mac/deploy.sh --restart`.
- Why nothing long went out after 29 Nov: commit c2965c811 allowed no wrong and no generic shot (unattended). Now 3% wrong (`RELEASE_GATE_MAX_ZERO`), 10% generic (`RELEASE_GATE_MAX_WEAK`), no shot unsafe for advertisers, two recuts. `POST /admin/retry?id=..&recut=1[&slot=ISO]` brings back a film the check itself rejected, script and voice kept.
- `ELEVENLABS_RESERVE=300` on the Mac (backup `.env.bak-20261203-reserve`): remove the line after the 4 Dec 02:04 UTC reset (default 10000).
- `SCRIPT_ROOM=on`: no proof in the log yet that it ran. Footage scoring time of a first Short still to be timed.
- Dashboard: `C:\Claude\analytics\pulse\refresh_status.mjs` runs daily from the PC task "Pulse Mac backups to Drive". A session edits only `needs_improving`, `needs_you`, `planned_by_session`, then runs it.

## Open work

1. Co-op ranking ep_20261202_8148516d, slot 19:00 today: rendered 07:48, release check running at 08:42 (ChatGPT batches time out at times). If rejected, it has one automatic recut; after that use recut=1. My look at the render: blank cards at 2:40, 3:00, 5:35, 6:50, 10:45; a medieval dungeon clip credited to Deep Rock Galactic at 13:00 and 13:45; Borderlands 2 art under the winner's banner at 14:00.
2. `claude/bare-lines` (0ddf2775f, reviewed twice, worktree D:\pulse-data\scratch\barelines-wt): fixes the blank cards, the closing picture and the banner. A background gate in this chat waits behind PC work (`$TEMP\gate-bare.txt`), then tries the deploy. If it is lost: run the gate again (below).
3. Half-Life ranking ep_20261203_617090fe (17:00 today) and Cyberpunk documentary ep_20261202_c59c3b05: written, waiting for a voice (Liam needs a GPU turn; credits reset 4 Dec 02:04). Read the Cyberpunk one whole before it goes out (2022-sales open loop, title, description); its twin ep_20261202_98565933 stays dead.
4. Queue: `reports/Pulse upgrade queue.md`, items 61-100 as open; 97 and 99 are in bare-lines, 98 (dungeon clip's source) and 100 (QA drops the wrong clip by number) are not started.
5. Checks owed: Early story free window closed 3 Dec 00:00; abtest run 11:21; daily review 09:43; community 16:38.
6. Worktrees to remove (unlink node_modules junctions first): pregate-wt (its node_modules is a real copy), gatelimits-wt, barelines-wt, srcchip-wt, trimlook-wt, reask-wt, arcclip-wt, sponsor-wt, narrwait-wt, wt-watchrename, wt-relayguard, wt-gtaguide, versus-wt. Scratch videos: D:\pulse-data\scratch\coop.

## How

- Gate: `cd /c/PulseFactory/factory && MERGE_GATE_STAGE=<stage> C:\Claude\orchestrator\orch.cmd run --class cpu --project pulse --job "merge gate X" --priority 20 --est 15 -- node --import tsx src/tools/merge-gate.ts claude/X`, one at a time, after a real code-reviewer pass ("code-reviewer reviewed" in a commit). Later deploy: same tool with `--deploy-only`. Stage: `C:/Users/MORR/AppData/Local/Temp/claude/C--Users-MORR-gaming-studio-pulse-gaming/1752ea3a-7250-428c-86c7-997c40c09a52/scratchpad/stage-engine`.
- Events: on the Mac `bash /tmp/ev3.sh` (last four hours); health `ssh pulse-mac 'curl -s localhost:8080/health'`; logs `~/PulseFactory/factory/data/logs/`.
- Edit factory files with node scripts written by Write (heredocs lose backslashes; the Edit tool reformats whole files). Keep line endings.

## Rules

- Memory index: `MEMORY.md` (never ask, report; no em dashes; name the machine; prove before saying done).
- No passwords typed, no CAPTCHA, no permanent deletes, no private video made public, merge gate never bypassed, never force push.
- Codex is over its pace (32% on day 2): add no Codex calls. Save Claude usage: scripts and Sonnet for routine steps (Martin, 3 Dec, via the orchestrator).
- Only Martin can do: on the Mac mini, sign the download account in to its Brave profile, then `bash ~/PulseFactory/factory/mac/ytcookies.sh` (PASS). Already told; say it once only.

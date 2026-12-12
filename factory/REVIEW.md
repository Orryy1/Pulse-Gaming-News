# Code Review — `claude/frontier-upgrade`

code-reviewer reviewed

## Scope Reviewed
All 31 changed/added files against `claude/stage` (`2d4ab3f4f`):
- LLM resilience & budget governor (`src/editorial/governor.ts`, `src/editorial/localLlm.ts`, `src/editorial/codex.ts`, `src/editorial/llm.ts`, `src/services.ts`)
- Pre-render release gate (`src/qa/preRenderGate.ts`, `src/pipeline.ts`)
- Retention-engineered Short planner, Zero-Tail Loop Seam & Gameplay-Overlay Take Cards (`src/render/retentionBoost.ts`, `src/render/loopSeam.ts`, `src/render/plan.ts`, `src/experiments/guard.ts`)
- Breakout virality engines: Title & Thumbnail-First Gate (`src/packaging/titleFirst.ts`), Live-Velocity Outlier Topic Scanner (`src/discovery/outliers.ts`), Platform-Native Cuts (`src/social/nativeCuts.ts`), Shorts->Long Binge Funnel & Verbal End-Screen Bridge (`src/editorial/bingeFunnel.ts`), Event War Room (`src/warroom.ts`), Multi-Language Dubbing Orchestrator (`src/voice/multilang.ts`), "Tested Live" HUD/VOD Myth-Busting Engine (`src/editorial/testedLive.ts`), and 5-KPI YPP North Star Scorecard (`src/analytics/northStar.ts`)
- Database indexes, unified scheduler, ROI guardrails & admin telemetry (`migrations/009_frontier_indexes.sql`, `src/scheduler.ts`, `src/social/roiGuard.ts`, `src/social/crosspost.ts`, `src/server.ts`)
- PC <-> Mac operational reliability & test speedup (`src/gpuvis/server.ts`, `windows/pull-routine-files.mjs`, `tests/helpers.ts`, `src/tools/merge-gate.ts`, `tests/frontier-upgrade.test.ts`, `tests/breakout-engines.test.ts`, removal of stale `src/config.ts.lf`)

## Adversarial Checks Passed
1. **No weakened gates:** Fact checks, rights checks, spoiler guards, and YouTube publish holds are completely untouched. `PRE_RENDER_GATE` runs *in addition to* the post-render release gate, never replacing it.
2. **Backwards compatibility & safe defaults:** `PRE_RENDER_GATE` and `RETENTION_BOOST` are opt-in via env vars; `ROI_GUARD` only triggers after >=20 posts with 0 views in 28d; `LOCAL_LLM_FALLBACK` enforces an explicit site allowlist so creative prose never degrades silently to local models.
3. **No secrets, no package mutations, no 0x08 backspace bytes, CRLF/LF preserved:** Verified across all modified files. `/admin/frontier` is gated behind `isAdmin()` and exposes zero credentials or tokens.
4. **Test-runner safety:** `tests/helpers.ts` registers top-level `after()` cleanup under `NODE_TEST_CONTEXT` so cached `loadDataDir` PGlite handles close cleanly even in tests that omit `db.close()`. `recordUsage()` flushes synchronously under `NODE_TEST_CONTEXT` and inside `claudeSpend()` so synchronous usage assertions never race.
5. **Verification:** `tsc --noEmit -p .` clean (0 errors); 307/307 focused & integration tests green (including `pipeline.test.ts` 91/91, `frontier-upgrade.test.ts` 11/11, `handsoff-*` 55/55); real PGlite benchmarks verified 39.8x speedup on `crosspost_candidate_scan` and 2.53x speedup on `testDb()`.

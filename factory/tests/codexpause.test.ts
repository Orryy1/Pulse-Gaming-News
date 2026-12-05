import { test } from "node:test";
import assert from "node:assert/strict";
import { ProviderCircuitBreaker } from "../src/editorial/governor.ts";

test("an owner's Codex pause holds through healthy calls and trips, and passes by itself", () => {
  let now = Date.parse("2026-12-05T09:00:00Z");
  const b = new ProviderCircuitBreaker("codex", { now: () => now });
  assert.equal(b.isOpen(), false);
  b.pauseUntil(Date.parse("2026-12-10T07:41:00Z"), "owner");
  assert.equal(b.isOpen(), true);
  b.recordSuccess();
  assert.equal(b.isOpen(), true, "a healthy call does not end it");
  b.trip("usage limit");
  now = Date.parse("2026-12-05T20:00:00Z");
  assert.equal(b.isOpen(), true, "still paused after the trip's hold");
  assert.equal(b.snapshot().until, "2026-12-10T07:41:00.000Z");
  assert.ok(b.remainingMs() > 0);
  now = Date.parse("2026-12-10T07:41:01Z");
  assert.equal(b.isOpen(), false, "passes by itself");
  assert.equal(b.remainingMs(), 0);
});

test("a pause in the past or unparseable does nothing", () => {
  const now = Date.parse("2026-12-05T09:00:00Z");
  const b = new ProviderCircuitBreaker("codex", { now: () => now });
  b.pauseUntil(Date.parse("2026-12-01T00:00:00Z"), "old");
  b.pauseUntil(Date.parse(""), "empty");
  assert.equal(b.isOpen(), false);
});

import { z } from "zod";
import { createCodexLlm } from "../src/editorial/codex.ts";
import { codexPauseMs } from "../src/editorial/governor.ts";

test("CODEX_PAUSE_UNTIL needs Z or an offset", () => {
  assert.equal(codexPauseMs("2026-12-10T07:41Z"), Date.parse("2026-12-10T07:41:00Z"));
  assert.equal(codexPauseMs("2026-12-10T08:41+01:00"), Date.parse("2026-12-10T07:41:00Z"));
  for (const bad of ["", "2026-12-10", "2026-12-10T07:41", "soon", undefined]) assert.ok(Number.isNaN(codexPauseMs(bad)), String(bad));
});

test("no Codex call while paused: listed, hinted, picture and Codex-only routers all go to their fallback", async () => {
  const Answer = z.object({ title: z.string() });
  const breaker = new ProviderCircuitBreaker("codex");
  breaker.pauseUntil(Date.now() + 3_600_000, "owner");
  const fallback = { calls: 0, structured: async () => { fallback.calls++; return { title: "fallback" }; } } as any;
  const run = async () => { throw new Error("Codex was called while paused"); };
  const llm = createCodexLlm(fallback, { enabled: true, sites: ["*"], vision: true, run, codexBreaker: breaker });
  const ask = (content: any): Promise<any> => llm.structured({ site: "releasegate", system: "S", content, schema: Answer, tier: "mid" } as any);
  assert.equal((await ask("text")).title, "fallback");
  assert.equal((await ask([{ type: "image", source: { type: "base64", media_type: "image/jpeg", data: "aGk=" } }, { type: "text", text: "t" }])).title, "fallback");
  assert.equal(fallback.calls, 2);
});

test("the hand tools' own router honours CODEX_PAUSE_UNTIL from the environment", async () => {
  const Answer = z.object({ title: z.string() });
  const before = process.env.CODEX_PAUSE_UNTIL;
  process.env.CODEX_PAUSE_UNTIL = new Date(Date.now() + 3_600_000).toISOString();
  try {
    const fallback = { structured: async () => ({ title: "fallback" }) } as any;
    const run = async () => { throw new Error("Codex was called while paused"); };
    const llm = createCodexLlm(fallback, { enabled: true, sites: ["*"], run });
    assert.equal(((await llm.structured({ site: "doc.chapter", system: "S", content: "C", schema: Answer, tier: "mid" } as any)) as any).title, "fallback");
  } finally {
    if (before === undefined) delete process.env.CODEX_PAUSE_UNTIL; else process.env.CODEX_PAUSE_UNTIL = before;
  }
});

import test from "node:test";
import assert from "node:assert/strict";
import { withSpareBrowser } from "../src/render/render.ts";

const HERE = process.execPath;
async function run(error: Error | undefined, o: { using?: string; fallback?: string }, second?: Error) {
  const spares: unknown[] = [];
  const out = await withSpareBrowser(
    async () => {
      if (error) throw error;
    },
    async (spare) => {
      spares.push(spare);
      if (second) throw second;
    },
    { job: "long x", fallback: "", ...o },
  ).then(
    () => "ok",
    (e: Error) => e.message,
  );
  return { out, spares };
}

// 4 Dec 2026: "Page crashed!" 13 minutes into the co-op ranking's render; every retry would have met it again.
test("a crashed page is drawn again in the spare browser, once; anything else fails as before", async () => {
  const crash = new Error("Page crashed!");
  assert.deepEqual(await run(crash, { fallback: HERE }), {
    out: "ok",
    spares: [{ browserExecutable: HERE, colorSpace: "bt709" }],
  });
  assert.deepEqual(await run(undefined, { fallback: HERE }), { out: "ok", spares: [] });
  const froze = await run(new Error("render froze: no new frame for 10 min"), { fallback: HERE });
  assert.equal(froze.spares.length, 0);
  assert.match(froze.out, /render froze/);
  // No spare set, a spare that isn't there, or the spare is what crashed.
  for (const o of [{}, { fallback: "/no/such/chrome" }, { fallback: HERE, using: HERE }])
    assert.deepEqual(await run(crash, o), { out: "Page crashed!", spares: [] });
  // The spare's own failure is the one reported, and there is no third go.
  const both = await run(crash, { fallback: HERE }, new Error("spare failed"));
  assert.equal(both.out, "spare failed");
  assert.equal(both.spares.length, 1);
});

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { bundleIntact } from "../src/render/render.ts";

function tmp(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), "pulse-test-bundle-"));
}

test("a bundle missing a music bed that public/ has is not intact, so it gets rebuilt", () => {
  const pub = tmp();
  const dir = tmp();
  fs.mkdirSync(path.join(pub, "music"), { recursive: true });
  fs.mkdirSync(path.join(dir, "public", "music"), { recursive: true });
  fs.writeFileSync(path.join(dir, "index.html"), "<html></html>");
  for (const n of [1, 2, 3, 4])
    fs.writeFileSync(path.join(pub, "music", `bed_${n}.wav`), "x");
  fs.writeFileSync(path.join(dir, "public", "music", "bed_3.wav"), "x");
  assert.equal(bundleIntact(dir, pub), false);
  for (const n of [1, 2, 4])
    fs.writeFileSync(path.join(dir, "public", "music", `bed_${n}.wav`), "x");
  assert.equal(bundleIntact(dir, pub), true);
  fs.rmSync(path.join(dir, "index.html"));
  assert.equal(bundleIntact(dir, pub), false);
});

test("a bundle missing any listed bed, house or mood, old or new, is not intact", async () => {
  const { BEDS, MOOD_BEDS } = await import("../src/render/soundscape.ts");
  const all = [...BEDS, ...Object.values(MOOD_BEDS).flat()].map((b) => b.file);
  const pub = tmp();
  const dir = tmp();
  fs.writeFileSync(path.join(dir, "index.html"), "<html></html>");
  for (const f of all) {
    for (const root of [pub, path.join(dir, "public")]) {
      fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true });
      fs.writeFileSync(path.join(root, f), "x");
    }
  }
  assert.equal(bundleIntact(dir, pub), true);
  for (const f of [all.at(-1)!, all.find((x) => x.includes("mood_"))!]) {
    fs.rmSync(path.join(dir, "public", f));
    assert.equal(bundleIntact(dir, pub), false, f);
    fs.writeFileSync(path.join(dir, "public", f), "x");
  }
});

test("a bundle missing a sound effect that public/ has is not intact (20 Nov: land-D and swell-D lost)", () => {
  const pub = tmp();
  const dir = tmp();
  fs.writeFileSync(path.join(dir, "index.html"), "<html></html>");
  for (const root of [pub, path.join(dir, "public")]) {
    fs.mkdirSync(path.join(root, "sfx", "v3"), { recursive: true });
    for (const n of ["air-3.mp3", "tick.mp3"]) fs.writeFileSync(path.join(root, "sfx", "v3", n), "x");
  }
  assert.equal(bundleIntact(dir, pub), true);
  fs.writeFileSync(path.join(pub, "sfx", "v3", "land-D.mp3"), "x");
  assert.equal(bundleIntact(dir, pub), false);
  fs.writeFileSync(path.join(dir, "public", "sfx", "v3", "land-D.mp3"), "x");
  assert.equal(bundleIntact(dir, pub), true);
});

test("freshenBundle marks every bundle file as just opened and keeps its modified time", async () => {
  const { freshenBundle } = await import("../src/render/render.ts");
  const dir = tmp();
  const f = path.join(dir, "public", "sfx", "v3", "sting-D.mp3");
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, "x");
  fs.writeFileSync(path.join(dir, "index.html"), "<html></html>");
  const old = new Date("2026-11-01T20:34:38Z");
  fs.utimesSync(f, old, old);
  const now = new Date("2026-12-05T04:40:00Z");
  assert.equal(freshenBundle(dir, now), 2);
  const st = fs.statSync(f);
  assert.equal(Math.round(st.atimeMs / 1000), Math.round(now.getTime() / 1000));
  assert.equal(Math.round(st.mtimeMs / 1000), Math.round(old.getTime() / 1000));
});

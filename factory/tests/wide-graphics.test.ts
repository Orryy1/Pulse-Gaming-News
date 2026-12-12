import assert from "node:assert/strict";
import test from "node:test";
import { entryExposure, entryLayout, wideTitle } from "../src/render/widegraphics.ts";
import { ANTON, textEm } from "../src/render/components/motifs/franchises/shared.ts";

test("rank, chapter and headline type keeps the whole title, including very wide subtitles", () => {
  for (const title of [
    "Why Grand Theft Auto Went Back To Vice City",
    "Call of Duty 4: Modern Warfare",
    "NEWS: What Went Wrong With the Worldwide Launch of the World's Most Wanted MMO",
    "WWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWW",
  ]) {
    for (const role of ["intro", "entry", "tag", "winner"] as const) {
      const layout = wideTitle(title, role);
      assert.equal(layout.lines.join(" "), title.toUpperCase());
      assert.ok(layout.lines.length <= 2);
      assert.ok(layout.size > 0);
      for (const line of layout.lines)
        assert.ok(textEm(line, ANTON) * layout.size <= layout.width);
      if (role === "entry") {
        assert.ok(layout.size * layout.lines.length * layout.leading <= 168);
        assert.ok(layout.width <= 864, "clear of cover, index and picture label");
      }
      if (role === "tag") assert.ok(layout.size * layout.lines.length * layout.leading <= 60);
    }
  }
  assert.deepEqual(wideTitle("Call of Duty 4: Modern Warfare", "entry").lines,
    ["CALL OF DUTY 4:", "MODERN WARFARE"]);
});

test("the title folds to its tag without double-printing the type", () => {
  for (const [frames, end] of [[900, 254], [100, 84]] as const) {
    assert.equal(entryExposure(36, frames).full, 1);
    assert.equal(entryExposure(end, frames).tag, 1);
    assert.equal(entryExposure(end, frames).full, 0);
    for (let f = 0; f < frames; f++) {
      const { full, tag } = entryExposure(f, frames);
      assert.equal(full * tag, 0);
      assert.ok(full >= 0 && full <= 1 && tag >= 0 && tag <= 1);
    }
  }
});

test("a two-line game title with long platforms and verdict fits below timeline and name overlays", () => {
  const layout = entryLayout(
    "The Original Game: A Director's Cut With an Unexpected Ending",
    "2012 · PC, Nintendo Switch, Xbox Series X and S, PlayStation 4, PlayStation 5",
    "A full remake with the original voice cast and a new score",
  );
  assert.equal(layout.title.lines.length, 2);
  assert.equal(layout.meta.lines.length, 2);
  assert.equal(layout.verdict.lines.length, 2);
  const height = layout.title.lines.length * layout.title.size * layout.title.leading
    + 2 * (layout.meta.size + layout.verdict.size) * 1.1 + 40;
  assert.ok(height <= 290, "all text and padding must fit in the full-card reservation");
});

test("a short franchise title stays together above the ranking label", () => {
  assert.deepEqual(wideTitle("The Elder Scrolls Ranked", "intro").lines, ["THE ELDER SCROLLS", "RANKED"]);
});

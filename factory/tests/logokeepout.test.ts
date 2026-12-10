import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  clearOfLogo,
  intersects,
  logoBox,
  logoKeepOut,
  LOGO_BUG,
  topUnderLogo,
  type Box,
} from "../src/render/logokeepout.ts";
import { PIP_SHORT } from "../src/render/mascot.ts";
import { insetBox, INSET_SIZE } from "../src/render/people.ts";
import {
  insetFrame,
  SHORT_PIP_TOP,
  SHORT_PIP_EDGE,
  PIP_ROW,
} from "../src/render/mentions.ts";
import { STRIP_TOP, STRIP_HEIGHT } from "../src/render/seriesstrip.ts";
import { ENTRY_CARD_TOP } from "../src/render/rankcard.ts";
import { boardBox } from "../src/render/components/explainers/layout.ts";
import { HERO_TOP, SAFE } from "../src/render/layout.ts";

const src = (f: string) =>
  fs.readFileSync(path.join(import.meta.dirname, "..", f), "utf8");

test("both brand rows draw the logo from the keep-out's own numbers", () => {
  // Each number in its own place: the row's position and gap, the mark's size and corners, the wordmark's size.
  const short = src("src/render/components/Overlays.tsx");
  assert.match(
    short,
    /top: LOGO_BUG\.short\.top,\s*left: LOGO_BUG\.short\.left,\s*right: [^,]+,\s*height: LOGO_BUG\.short\.row,\s*display: "flex",\s*alignItems: "center",\s*gap: LOGO_BUG\.short\.gap,/,
  );
  assert.match(
    short,
    /width: LOGO_BUG\.short\.mark,\s*height: LOGO_BUG\.short\.mark,\s*borderRadius: LOGO_BUG\.short\.radius,/,
  );
  assert.match(short, /fontSize: LOGO_BUG\.short\.font,[^}]*\}\}\s*>\s*PULSE<span/);
  const long = src("src/render/Long.tsx");
  assert.match(
    long,
    /left: LOGO_BUG\.long\.left,\s*top: LOGO_BUG\.long\.top,\s*display: "flex",\s*alignItems: "center",\s*gap: LOGO_BUG\.long\.gap,/,
  );
  assert.match(
    long,
    /width: LOGO_BUG\.long\.mark,\s*height: LOGO_BUG\.long\.mark,\s*borderRadius: LOGO_BUG\.long\.radius,/,
  );
  assert.match(long, /fontSize: LOGO_BUG\.long\.font,[^}]*\}\}\s*>\s*PULSE<span/);
});

test("the logo box covers the logo as it renders", () => {
  // The mark and wordmark on a real 9 Dec Short (ep_20261209_8cdb74a0 frame 3, scaled to 1080x1920): x 64 to 270,
  // the 64 px mark centred in the 72 px row from y 150.
  const seen: Box = { left: 64, top: 154, width: 206, height: 64 };
  const box = logoBox("short");
  assert.ok(box.left <= seen.left && box.top <= seen.top);
  assert.ok(
    box.left + box.width >= seen.left + seen.width &&
      box.top + box.height >= seen.top + seen.height,
  );
  assert.ok(box.width < 360, "a sane wordmark width");
  const k = logoKeepOut("short");
  assert.ok(
    k.left < box.left &&
      k.top < box.top &&
      k.width > box.width &&
      k.height > box.height,
  );
  assert.equal(LOGO_BUG.short.top, SAFE.top);
  assert.ok(
    topUnderLogo("short") < HERO_TOP,
    "the hero band starts below the keep-out",
  );
  const l = logoBox("long");
  assert.equal(l.left, 96);
  assert.equal(l.top, 44);
});

test("intersects: shared area only, touching edges are fine", () => {
  const a = { left: 0, top: 0, width: 10, height: 10 };
  assert.ok(intersects(a, { left: 5, top: 5, width: 10, height: 10 }));
  assert.ok(!intersects(a, { left: 10, top: 0, width: 10, height: 10 }));
  assert.ok(!intersects(a, { left: 0, top: 10, width: 10, height: 10 }));
});

// Every placement a Short card takes from a shared constant: none may sit in the logo's keep-out.
test("every Short card placement stays out of the logo's keep-out (1080x1920)", () => {
  const boxes: Array<[string, Box]> = [
    [
      "Pip the mascot",
      {
        left: PIP_SHORT.left,
        top: PIP_SHORT.top,
        width: PIP_SHORT.size,
        height: PIP_SHORT.size,
      },
    ],
    [
      "series strip",
      {
        left: SAFE.left,
        top: STRIP_TOP,
        width: SAFE.right - SAFE.left,
        height: STRIP_HEIGHT,
      },
    ],
    [
      "ranked entry card",
      {
        left: SAFE.left,
        top: ENTRY_CARD_TOP,
        width: SAFE.right - SAFE.left,
        height: 400,
      },
    ],
    ["explainer board", boardBox("tall")],
    [
      "picture-in-picture row",
      {
        left: SHORT_PIP_EDGE,
        top: SHORT_PIP_TOP,
        width: 1080 - 2 * SHORT_PIP_EDGE,
        height: PIP_ROW,
      },
    ],
    [
      "mention inset",
      {
        left: insetFrame("short").right - 400,
        top: insetFrame("short").top,
        width: 400,
        height: 400,
      },
    ],
    [
      "hero band card",
      {
        left: SAFE.left,
        top: HERO_TOP,
        width: SAFE.right - SAFE.left,
        height: 500,
      },
    ],
  ];
  for (let n = 1; n <= 3; n++)
    for (let k = 0; k < n; k++) {
      const b = insetBox(n, k);
      boxes.push([
        `person inset ${k + 1} of ${n}`,
        { left: b.left, top: b.top, width: INSET_SIZE, height: INSET_SIZE },
      ]);
    }
  for (const [name, box] of boxes)
    assert.ok(clearOfLogo(box, "short"), `${name} sits in the logo's keep-out`);
});

test("long video placements beside the logo stay out of its keep-out (1920x1080)", () => {
  const f = insetFrame("long");
  assert.ok(
    clearOfLogo(
      { left: f.right - 500, top: f.top, width: 500, height: 500 },
      "long",
    ),
    "mention inset",
  );
});

// The 9 Dec 2026 fault: 3D cards written straight onto the Mac's live folder (never in git) put their heading at
// left 54, top 200 on a Short and left 68, top 54 on a long video, under the PULSE logo. The rule catches both.
test("the 9 Dec 3D card headings fail the keep-out", () => {
  assert.ok(
    !clearOfLogo({ left: 54, top: 200, width: 640, height: 96 }, "short"),
  );
  assert.ok(
    !clearOfLogo({ left: 68, top: 54, width: 900, height: 96 }, "long"),
  );
  // The same heading moved under the keep-out passes.
  assert.ok(
    clearOfLogo(
      { left: 54, top: topUnderLogo("short"), width: 640, height: 96 },
      "short",
    ),
  );
});

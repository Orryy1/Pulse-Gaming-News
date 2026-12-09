import test from "node:test";
import assert from "node:assert/strict";
import { wallCells, WALL_BANNER } from "../src/render/BrandConcepts.tsx";
import { wallIds } from "../src/tools/wall-banner.ts";

test("the wall fills every cell, uses every picture it can and never stacks a picture on itself", () => {
  for (const n of [2, 3, 4, 5, 6, 7, 8, 10, 11, 14, 30, 42, 50]) {
    const cells = wallCells(n, 7, 6);
    assert.equal(cells.length, 42, `${n}`);
    assert.ok(cells.every((c) => c >= 0 && c < n), `${n}`);
    assert.equal(new Set(cells).size, Math.min(n, 42), `${n} pictures`);
    for (let i = 0; i < cells.length; i++) {
      if (i >= 7) assert.notEqual(cells[i], cells[i - 7], `${n}: cell ${i} under itself`);
      if (i % 7) assert.notEqual(cells[i], cells[i - 1], `${n}: cell ${i} beside itself`);
    }
  }
});

test("no pictures, no wall", () => {
  assert.deepEqual(wallCells(0), []);
});

test("the banner's words carry no times or days, which go stale when the slots move", () => {
  const words = [WALL_BANNER.line, ...WALL_BANNER.ticker].join(" ");
  assert.doesNotMatch(
    words,
    /\d\s*(AM|PM)\b|\b(ET|UK|GMT)\b|MONDAY|TUESDAY|WEDNESDAY|THURSDAY|FRIDAY|SATURDAY|SUNDAY/i,
  );
  assert.doesNotMatch(words, /\u2014/); // no em dashes on anything public
});

test("only video ids are taken from the arguments, once each, and the output path is not one", () => {
  assert.deepEqual(
    wallIds([
      "q0RhkBerr4g",
      "--out",
      "D:/x/banner.png",
      "q0RhkBerr4g",
      "8Edeoea7YvM",
      "nope",
    ]),
    ["q0RhkBerr4g", "8Edeoea7YvM"],
  );
});

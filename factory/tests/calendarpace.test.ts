// 4 Dec 2026: a 2.3 s Valheim date on the paper calendar still read "Steam ear" when its moment ended.
import test from "node:test";
import assert from "node:assert/strict";
import { calendarPace } from "../src/render/components/packs/paper/Calendar.tsx";
import { settledFrame } from "../src/qa/graphicscheck.ts";
import { stageHold } from "../src/render/components/DocGraphics.tsx";

test("the paper calendar's caption is written before a short moment's still and fade; a long one keeps full pace", () => {
  for (const len of [60, 70, 80, 100, 120]) {
    const showFor = stageHold(len, 180);
    const writtenAt = 58 * calendarPace(len, showFor);
    assert.ok(writtenAt <= settledFrame(len), `len ${len}: written at ${writtenAt}, still at ${settledFrame(len)}`);
    assert.ok(writtenAt <= showFor - 14, `len ${len}: written before the fade`);
  }
  assert.equal(calendarPace(200, stageHold(200, 180)), 1);
  assert.equal(calendarPace(20, stageHold(20, 180)), 0.4);
});

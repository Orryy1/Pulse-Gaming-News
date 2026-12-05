import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { auditVisualPlan } from "../src/render/visualAudit.ts";
import { LiveProofBadge } from "../src/render/components/LiveProofBadge.tsx";

test("wave7: auditVisualPlan grades cinema-grade timelines S and catches static/blackout flaws", () => {
  const great = auditVisualPlan({
    format: "short",
    hookHeadline: "GTA 6 Broke Open Worlds Forever",
    openingBlackoutSeconds: 0.45,
    safeZoneClear: true,
    shots: [
      { startSec: 0, endSec: 5, isMovingFootage: true, cameraMove: "push" },
      { startSec: 5, endSec: 7.5, isMovingFootage: false, cameraMove: "drift" },
      { startSec: 7.5, endSec: 18, isMovingFootage: true, cameraMove: "zoom" },
      { startSec: 18, endSec: 28, isMovingFootage: true, cameraMove: "pan" },
    ],
  });
  assert.equal(great.grade, "S");
  assert.equal(great.pass, true);
  assert.equal(great.issues.length, 0);

  const weak = auditVisualPlan({
    format: "short",
    hookHeadline:
      "Here Is A Very Long Press Release Style Headline With Far Too Many Words For Mobile",
    openingBlackoutSeconds: 1.0,
    safeZoneClear: false,
    shots: [
      { startSec: 0, endSec: 10, isMovingFootage: false, cameraMove: "push" },
      { startSec: 10, endSec: 16, isMovingFootage: false, cameraMove: "push" },
      { startSec: 16, endSec: 22, isMovingFootage: false, cameraMove: "push" },
    ],
  });
  assert.equal(weak.pass, false);
  assert.ok(weak.issues.length >= 5);
});

test("wave7: Short.tsx eliminates 1s 82% blackout sting and exports LiveProofBadge cleanly", async () => {
  assert.equal(typeof LiveProofBadge, "function");
  const shortSrc = await fs.readFile(
    path.resolve("src/render/Short.tsx"),
    "utf8",
  );
  assert.match(shortSrc, /const MOTIF_STING = 14;/);
  assert.equal(shortSrc.includes("rgba(5,5,7,0.82)"), false);
  assert.match(shortSrc, /LiveProofBadge/);

  const bgSrc = await fs.readFile(
    path.resolve("src/render/components/Background.tsx"),
    "utf8",
  );
  assert.match(bgSrc, /contrast\(1\.08\)\s+saturate\(1\.16\)/);
});

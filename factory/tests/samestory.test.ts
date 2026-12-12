import { test } from "node:test";
import assert from "node:assert/strict";
import { sameStoryGoingOut, type StoryCopy } from "../src/samestory.ts";

const halo = {
  id: "ep_b",
  title: "Halo's Next Game Goes to a Studio With Zero Releases",
  headline: "Activision gives the next Halo to Methodical Games, a studio with no releases",
  created_at: "2026-12-03T22:30:00Z",
};
const copy = (o: Partial<StoryCopy>): StoryCopy => ({
  id: "ep_a",
  title: halo.title,
  headline: "Halo moves to Methodical Games",
  status: "published",
  youtube_video_id: "yi0zA_cojM0",
  created_at: "2026-12-03T20:40:00Z",
  ...o,
});

test("the second Halo copy is caught by its identical title (4 Dec 2026)", () => {
  assert.equal(sameStoryGoingOut(halo, [copy({})])?.id, "ep_a");
});

test("titles match despite case and punctuation", () => {
  assert.ok(sameStoryGoingOut(halo, [copy({ title: "halos next game goes to a studio with zero releases!" })]));
});

test("a near-identical headline counts even under a new title", () => {
  const other = copy({
    title: "Activision Hands Halo to a Brand New Studio",
    headline: "Activision gives the next Halo game to Methodical Games, a studio with no releases",
  });
  assert.ok(sameStoryGoingOut(halo, [other]));
});

test("a follow-up story on the same game still runs", () => {
  const me = { ...halo, title: "GTA 6 Took Over 40% of Console Playtime in Week Two", headline: "GTA 6 took 38% of console playtime in its second week" };
  const other = copy({ title: "GTA 6 Took Over 40% of Console Playtime in Week One", headline: "GTA 6 took over 40% of console playtime in week one" });
  assert.equal(sameStoryGoingOut(me, [other]), undefined);
});

test("failed, rejected and still-in-production copies never block", () => {
  for (const status of ["failed", "rejected", "voiced", "rendered", "awaiting_approval"])
    assert.equal(sameStoryGoingOut(halo, [copy({ status, youtube_video_id: null })]), undefined, status);
});

test("of two approved copies the older goes and only the newer is dropped", () => {
  const older = copy({ status: "approved", youtube_video_id: null });
  assert.ok(sameStoryGoingOut(halo, [older]));
  const newer = copy({ status: "approved", youtube_video_id: null, created_at: "2026-12-04T01:00:00Z" });
  assert.equal(sameStoryGoingOut(halo, [newer]), undefined);
});

test("itself is never its own twin", () => {
  assert.equal(sameStoryGoingOut(halo, [copy({ id: "ep_b" })]), undefined);
});

test("headlines that differ only by a single digit are different stories", () => {
  const me = { ...halo, title: "GTA 6 Tops the UK Charts Again in Week 3", headline: "GTA 6 tops UK charts in week 3" };
  const other = copy({ title: "GTA 6 Is Number One in the UK in Week 2", headline: "GTA 6 tops UK charts in week 2" });
  assert.equal(sameStoryGoingOut(me, [other]), undefined);
});

test("two approved copies made at the same instant: exactly one goes", () => {
  const at = "2026-12-03T22:30:00.000Z";
  const a = { ...halo, id: "ep_a", created_at: at };
  const b = copy({ id: "ep_b", status: "approved", youtube_video_id: null, created_at: at });
  const bMe = { ...halo, id: "ep_b", created_at: at };
  const aRow = copy({ id: "ep_a", status: "approved", youtube_video_id: null, created_at: at });
  assert.equal(sameStoryGoingOut(a, [b]), undefined);
  assert.equal(sameStoryGoingOut(bMe, [aRow])?.id, "ep_a");
});

test("times in different offsets compare as times, not text", () => {
  // 22:30Z written as 23:30+01:00: as text it sorts after 22:45Z, as a time it is earlier.
  const me = { ...halo, created_at: "2026-12-03T23:30:00+01:00" };
  const later = copy({ status: "approved", youtube_video_id: null, created_at: "2026-12-03T22:45:00Z" });
  assert.equal(sameStoryGoingOut(me, [later]), undefined);
});

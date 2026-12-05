import { test } from "node:test";
import assert from "node:assert/strict";
import { pressItems, pressRumour, pressSources, recapBriefLine, recapEligible, type RecapRow } from "../src/discovery/recapbrief.ts";
import { leadItem } from "../src/discovery/trendfeed.ts";
import { scoreCluster } from "../src/discovery/cluster.ts";
import type { FeedItem } from "../src/discovery/rss.ts";

const now = new Date("2026-12-04T12:00:00Z");
const outlet = (source: string, summary: string): FeedItem => ({
  title: "State of Decay 3 slips on PS5",
  url: `https://example.com/${source}`,
  summary,
  publishedAt: "2026-12-04T10:00:00Z",
  source,
  sourceKind: "outlet",
});
const lead = leadItem(
  { videoId: "abc123", title: "PS5 players wait longer", channel: "Kinda Funny Games", views: 90_000, firstSeen: now.getTime() - 3_600_000 } as never,
  now.getTime(),
);
const row = (items: FeedItem[]): RecapRow => ({
  headline: "State of Decay 3 slips on PS5",
  has_official: false,
  first_seen: "2026-12-03T10:00:00Z",
  cluster_json: scoreCluster(items, now),
});

test("a trend lead never reaches the recap brief as a source or summary", () => {
  // The lead first, as it can be in a stored cluster: its summary used to open the brief line.
  const line = recapBriefLine(row([lead, outlet("IGN", "IGN reports the date."), outlet("GameSpot", "GameSpot confirms.")]));
  assert.doesNotMatch(line, /Trend lead|Kinda Funny|YouTube trend feed/);
  assert.match(line, /reported by IGN, GameSpot \|/);
  assert.match(line, /IGN reports the date\./);
});

test("a lead does not corroborate a one-outlet story for the recap", () => {
  assert.equal(recapEligible(row([outlet("IGN", "x"), lead])), false);
  assert.equal(recapEligible(row([outlet("IGN", "x"), outlet("GameSpot", "y")])), true);
});

test("an official press item alone is enough; rumours never are", () => {
  const official: FeedItem = { ...outlet("Xbox Wire", "Official."), sourceKind: "official" };
  assert.equal(recapEligible(row([official])), true);
  const r = row([outlet("IGN", "x"), outlet("GameSpot", "y")]);
  assert.equal(recapEligible({ ...r, cluster_json: { ...r.cluster_json, rumourSignals: true } }), false);
  // Rumour words in the press itself keep a story out of the recap.
  assert.equal(recapEligible(row([outlet("IGN", "An insider says so."), outlet("GameSpot", "y")])), false);
});

test("leads alone never make a recap story, and one outlet twice counts once", () => {
  const lead2 = { ...lead, url: "https://www.youtube.com/watch?v=zzz", source: "YouTube trend feed: Other" };
  assert.equal(recapEligible(row([lead, lead2])), false);
  assert.equal(recapEligible(row([outlet("IGN", "x"), { ...outlet("IGN", "y"), url: "https://example.com/IGN/2" }])), false);
});

test("official once is official: the stored column keeps it, and the brief says so", () => {
  const r = { ...row([outlet("IGN", "IGN reports.")]), has_official: true };
  assert.equal(recapEligible(r), true);
  assert.match(recapBriefLine(r), /reported by IGN \(official\) \|/);
  assert.doesNotMatch(recapBriefLine(row([outlet("IGN", "x"), outlet("GameSpot", "y")])), /\(official\)/);
});

test("an item with no kind (older stored shape) still counts as press", () => {
  const { sourceKind: _k, ...bare } = outlet("Eurogamer", "Eurogamer says.");
  assert.equal(pressItems([bare]).length, 1);
  assert.deepEqual(pressSources([bare, lead]), ["Eurogamer"]);
});

test("a creator's LEAKED video title never marks a corroborated press story a rumour", () => {
  const loud = leadItem(
    { videoId: "l1", title: "GTA 6 LEAKED gameplay", channel: "Somebody", views: 1_000_000, firstSeen: now.getTime() - 3_600_000 } as never,
    now.getTime(),
  );
  const items = [outlet("IGN", "IGN reports."), outlet("GameSpot", "GameSpot confirms."), loud];
  assert.equal(scoreCluster(items, now).rumourSignals, false);
  assert.equal(pressRumour(items), false);
  assert.equal(recapEligible(row(items)), true);
  // A cluster stored before the fix, flagged by the lead's title, is read again from the press.
  const old = row(items);
  assert.equal(recapEligible({ ...old, cluster_json: { ...old.cluster_json, rumourSignals: true } }), true);
  assert.equal(pressRumour([outlet("IGN", "A leaked build, reportedly.")]), true);
});

test("the long recap's sources (a Short's story items) drop leads", () => {
  const items = [lead, outlet("IGN", "x"), outlet("GameSpot", "y")];
  assert.deepEqual(pressItems(items).map((i) => i.url), ["https://example.com/IGN", "https://example.com/GameSpot"]);
  assert.equal(pressSources(items).join(" / "), "IGN / GameSpot");
});

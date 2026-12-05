import { test } from "node:test";
import assert from "node:assert/strict";
import { recapBriefLine, recapEligible, type RecapRow } from "../src/discovery/recapbrief.ts";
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
});

-- Frontier performance indexes: eliminate full-table sequential scans on the hot
-- events, episodes, and seen_stories tables in embedded PGlite and PostgreSQL.

-- Covers releaseGate.ts, crosspost.ts retryClause / postsLast24h, and QA notes lookups.
CREATE INDEX IF NOT EXISTS events_episode_kind_created_idx
  ON events (episode_id, kind, created_at DESC);

-- Covers alert windows, crosspost_started / crosspost caps, and watch scans.
CREATE INDEX IF NOT EXISTS events_kind_created_idx
  ON events (kind, created_at DESC);

-- Covers slot-plan compliance checks and upcoming slot queries.
CREATE INDEX IF NOT EXISTS episodes_slot_at_idx
  ON episodes (slot_at DESC)
  WHERE slot_at IS NOT NULL;

-- Covers crosspost candidate selection and 7d/28d published digests.
CREATE INDEX IF NOT EXISTS episodes_publish_at_idx
  ON episodes (publish_at DESC)
  WHERE publish_at IS NOT NULL;

-- Covers per-lane active/producing counts and daily cap checks.
CREATE INDEX IF NOT EXISTS episodes_lane_status_created_idx
  ON episodes (lane, status, created_at DESC);

-- Covers story freshness lookbacks and pruning.
CREATE INDEX IF NOT EXISTS seen_stories_seen_at_idx
  ON seen_stories (seen_at DESC);

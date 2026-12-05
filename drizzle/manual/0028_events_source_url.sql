-- 0028: events.source_url. Additive only. Safe to run more than once.
--
--   events.source_url
--       The official page an imported event's facts (dates, venue, fees) were
--       taken from. Set by scripts/events/import-curated.ts; null for events
--       that users create in the app. Not unique: one official page can list
--       several events (for example several ICPC regionals).
--
-- Apply with: bun run scripts/db/apply-manual.ts drizzle/manual/0028_events_source_url.sql

ALTER TABLE events ADD COLUMN IF NOT EXISTS source_url text;

CREATE INDEX IF NOT EXISTS events_source_url_idx ON events (source_url) WHERE source_url IS NOT NULL;

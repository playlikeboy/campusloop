-- 0034: world colleges. Additive only. Safe to run more than once.
--
--   bun run scripts/db/apply-manual.ts drizzle/manual/0034_world_colleges.sql
--
-- institutions.country_code : ISO 3166-1 alpha-2 ("IN", "US", "GB"). Every row
--   before this migration is Indian, so existing rows get "IN".
-- institutions.popularity   : Wikidata sitelink count (how many Wikipedias
--   have an article). Filled by scripts/import-world-colleges.ts. Search and
--   the directory sort by it so well-known colleges come first.

ALTER TABLE institutions ADD COLUMN IF NOT EXISTS country_code text NOT NULL DEFAULT 'IN';

ALTER TABLE institutions ADD COLUMN IF NOT EXISTS popularity integer NOT NULL DEFAULT 0;

CREATE INDEX CONCURRENTLY IF NOT EXISTS institutions_country_popularity_idx ON institutions (country_code, popularity DESC);

CREATE INDEX CONCURRENTLY IF NOT EXISTS institutions_popularity_idx ON institutions (popularity DESC, name);

CREATE INDEX CONCURRENTLY IF NOT EXISTS institutions_name_trgm_idx ON institutions USING gin (name gin_trgm_ops);

-- 0026: academics search indexes.
-- Additive only. Safe to run more than once. Uses CONCURRENTLY, so apply with
-- the manual script (one statement at a time, no transaction):
--
--   bun run scripts/db/apply-manual.ts drizzle/manual/0026_academics_search_trgm.sql
--
-- GET /api/academics matches the search text with ILIKE '%...%' on these five
-- columns (src/app/api/academics/route.ts). Without trigram indexes every
-- search is a sequential scan of academic_resources. pg_trgm is already
-- installed (0002_feed_boosts_and_trgm.sql).
--
-- academic_resources_uploader_created_idx is declared in the Drizzle schema
-- but was missing in the database; the daily upload reward cap
-- (src/lib/academics/upload-reward.ts) counts uploads by uploader and time.

CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX CONCURRENTLY IF NOT EXISTS academic_resources_title_trgm_idx ON academic_resources USING gin (title gin_trgm_ops);

CREATE INDEX CONCURRENTLY IF NOT EXISTS academic_resources_subject_name_trgm_idx ON academic_resources USING gin (subject_name gin_trgm_ops);

CREATE INDEX CONCURRENTLY IF NOT EXISTS academic_resources_subject_code_trgm_idx ON academic_resources USING gin (subject_code gin_trgm_ops);

CREATE INDEX CONCURRENTLY IF NOT EXISTS academic_resources_module_trgm_idx ON academic_resources USING gin (module_or_chapter gin_trgm_ops);

CREATE INDEX CONCURRENTLY IF NOT EXISTS academic_resources_description_trgm_idx ON academic_resources USING gin (description gin_trgm_ops);

CREATE INDEX CONCURRENTLY IF NOT EXISTS academic_resources_uploader_created_idx ON academic_resources (uploader_id, created_at);

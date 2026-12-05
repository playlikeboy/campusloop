-- 0022: Loopy, CampusLoop's openly labelled AI buddy.
-- Additive only. Safe to run more than once.
--
--   user_profiles.is_ai     marks the AI account. Every AI-badge, exclusion and
--                           audience filter reads this flag.
--   ai_buddy_actions        log of everything the AI did (welcome DM, comment,
--                           chat reply, Telegram reply, safety DM, skips). Also
--                           enforces "one welcome per user" and "one comment per post".
--   ai_buddy_usage_daily    tokens and cost per IST day, for the hard daily budget.
--
-- Apply with: bun run scripts/db/apply-manual.ts drizzle/manual/0022_ai_buddy.sql

ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS is_ai boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS ai_buddy_actions (
  id text PRIMARY KEY,
  kind text NOT NULL,
  status text NOT NULL DEFAULT 'DONE',
  target_user_id text REFERENCES user_profiles(id) ON DELETE CASCADE,
  ref_id text,
  ref_url text,
  input_preview text,
  output_preview text,
  detail text,
  input_tokens integer NOT NULL DEFAULT 0,
  output_tokens integer NOT NULL DEFAULT 0,
  cost_usd double precision NOT NULL DEFAULT 0,
  created_at timestamp with time zone NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ai_buddy_actions_created_idx ON ai_buddy_actions (created_at);
CREATE INDEX IF NOT EXISTS ai_buddy_actions_kind_created_idx ON ai_buddy_actions (kind, created_at);
CREATE INDEX IF NOT EXISTS ai_buddy_actions_target_created_idx ON ai_buddy_actions (target_user_id, created_at);
CREATE UNIQUE INDEX IF NOT EXISTS ai_buddy_actions_welcome_once_idx ON ai_buddy_actions (target_user_id) WHERE kind = 'WELCOME' AND status = 'DONE';
CREATE UNIQUE INDEX IF NOT EXISTS ai_buddy_actions_post_once_idx ON ai_buddy_actions (ref_id) WHERE kind = 'POST_COMMENT' AND status = 'DONE';

CREATE TABLE IF NOT EXISTS ai_buddy_usage_daily (
  day text PRIMARY KEY,
  calls integer NOT NULL DEFAULT 0,
  input_tokens integer NOT NULL DEFAULT 0,
  output_tokens integer NOT NULL DEFAULT 0,
  cache_read_tokens integer NOT NULL DEFAULT 0,
  cache_write_tokens integer NOT NULL DEFAULT 0,
  cost_usd double precision NOT NULL DEFAULT 0,
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);

-- Which provider and model wrote each action, and one row per model call for
-- the admin page's success rate and latency per provider/model.
ALTER TABLE ai_buddy_actions ADD COLUMN IF NOT EXISTS provider text;
ALTER TABLE ai_buddy_actions ADD COLUMN IF NOT EXISTS model text;

CREATE TABLE IF NOT EXISTS ai_buddy_model_calls (
  id text PRIMARY KEY,
  provider text NOT NULL,
  model text NOT NULL,
  ok boolean NOT NULL,
  reason text,
  latency_ms integer NOT NULL DEFAULT 0,
  cost_usd double precision NOT NULL DEFAULT 0,
  created_at timestamp with time zone NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ai_buddy_model_calls_created_idx ON ai_buddy_model_calls (created_at);

-- AI personas (Loopy, Byte, Scout, Chai, Dot) and the AI-to-AI limiter.
--   persona     which AI account acted (username).
--   thread_id   the post the action belongs to; per-thread caps read this.
--   chain_id    one id per AI conversation chain; depth = AI replies deep (post = 0).
ALTER TABLE ai_buddy_actions ADD COLUMN IF NOT EXISTS persona text;
ALTER TABLE ai_buddy_actions ADD COLUMN IF NOT EXISTS thread_id text;
ALTER TABLE ai_buddy_actions ADD COLUMN IF NOT EXISTS chain_id text;
ALTER TABLE ai_buddy_actions ADD COLUMN IF NOT EXISTS depth integer NOT NULL DEFAULT 0;
ALTER TABLE ai_buddy_actions ADD COLUMN IF NOT EXISTS ai_to_ai boolean NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS ai_buddy_actions_thread_created_idx ON ai_buddy_actions (thread_id, created_at);
CREATE INDEX IF NOT EXISTS ai_buddy_actions_persona_created_idx ON ai_buddy_actions (persona, created_at);

-- Members can hide AI posts from their feed (Settings). Default: shown.
ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS show_ai_posts boolean NOT NULL DEFAULT true;

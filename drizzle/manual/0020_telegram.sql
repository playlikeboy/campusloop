-- 0020: Telegram account linking and Telegram Loop Points (@campusloopbot).
-- Additive only. Safe to run more than once.
--
--   telegram_links         one CampusLoop profile <-> one Telegram account.
--   telegram_link_tokens   one-time Connect tokens (sha-256 hash only, 15 min, single use).
--   telegram_point_events  ledger of Loop Points earned on Telegram (reason codes, caps, leaderboard).
--   telegram_group_joins   who joined the group and through whose personal invite link.
--   poll_results           scheduled official polls (Telegram + app) and their vote counts.
--
-- Apply with: bun run scripts/db/apply-manual.ts drizzle/manual/0020_telegram.sql

CREATE TABLE IF NOT EXISTS telegram_links (
  id text PRIMARY KEY,
  profile_id text NOT NULL REFERENCES user_profiles(id) ON DELETE CASCADE,
  telegram_user_id bigint NOT NULL,
  telegram_username text,
  first_name text,
  linked_at timestamp with time zone NOT NULL DEFAULT now(),
  dm_alerts boolean NOT NULL DEFAULT true,
  in_group boolean NOT NULL DEFAULT false,
  group_invite_link text,
  last_message_hash text,
  last_reward_at timestamp with time zone
);

CREATE UNIQUE INDEX IF NOT EXISTS telegram_links_profile_idx ON telegram_links (profile_id);
CREATE UNIQUE INDEX IF NOT EXISTS telegram_links_tg_user_idx ON telegram_links (telegram_user_id);
CREATE INDEX IF NOT EXISTS telegram_links_invite_link_idx ON telegram_links (group_invite_link);

CREATE TABLE IF NOT EXISTS telegram_link_tokens (
  token_hash text PRIMARY KEY,
  profile_id text NOT NULL REFERENCES user_profiles(id) ON DELETE CASCADE,
  expires_at timestamp with time zone NOT NULL,
  used_at timestamp with time zone,
  created_at timestamp with time zone NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS telegram_link_tokens_profile_idx ON telegram_link_tokens (profile_id);

CREATE TABLE IF NOT EXISTS telegram_point_events (
  id text PRIMARY KEY,
  profile_id text NOT NULL REFERENCES user_profiles(id) ON DELETE CASCADE,
  reason text NOT NULL,
  points integer NOT NULL,
  ref text NOT NULL,
  created_at timestamp with time zone NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS telegram_point_events_reason_ref_idx ON telegram_point_events (reason, ref);
CREATE INDEX IF NOT EXISTS telegram_point_events_profile_created_idx ON telegram_point_events (profile_id, created_at);
CREATE INDEX IF NOT EXISTS telegram_point_events_created_idx ON telegram_point_events (created_at);

CREATE TABLE IF NOT EXISTS telegram_group_joins (
  telegram_user_id bigint PRIMARY KEY,
  joined_at timestamp with time zone NOT NULL DEFAULT now(),
  invite_link text,
  inviter_profile_id text REFERENCES user_profiles(id) ON DELETE SET NULL
);

-- Scheduled official polls (src/lib/polls) and their results, per platform.
CREATE TABLE IF NOT EXISTS poll_results (
  id text PRIMARY KEY,
  bank_id text NOT NULL,
  kind text NOT NULL,
  platform text NOT NULL,
  hour_ist integer NOT NULL,
  telegram_poll_id text,
  telegram_chat_id bigint,
  telegram_message_id integer,
  telegram_thread_id integer,
  post_id text,
  option_counts jsonb NOT NULL,
  total_voters integer NOT NULL DEFAULT 0,
  posted_at timestamp with time zone NOT NULL DEFAULT now(),
  closed_at timestamp with time zone,
  result_posted_at timestamp with time zone,
  CONSTRAINT poll_results_platform_check CHECK (platform IN ('telegram', 'app'))
);

CREATE INDEX IF NOT EXISTS poll_results_bank_idx ON poll_results (bank_id);
CREATE INDEX IF NOT EXISTS poll_results_platform_posted_idx ON poll_results (platform, posted_at);
CREATE UNIQUE INDEX IF NOT EXISTS poll_results_tg_poll_idx ON poll_results (telegram_poll_id);

-- Newcomer help (src/lib/newcomer-help) and the first-session checklist
-- (src/lib/onboarding-checklist). Additive only.

-- One row per event on a newcomer's post:
--   kind 'claim'  : the sweep handled this post (helper_id null). One per post,
--                   so a post is only ever swept once.
--   kind 'ping'   : helper_id was notified about this post. Used for the
--                   "not pinged in the last 24 h" rule.
--   kind 'reward' : helper_id got Loop Points for the first human reply on this
--                   post. One per post; also counts the 3-a-day cap.
CREATE TABLE IF NOT EXISTS newcomer_help_pings (
  id bigserial PRIMARY KEY,
  post_id text NOT NULL,
  helper_id text,
  kind text NOT NULL DEFAULT 'ping',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS newcomer_help_pings_once_idx
  ON newcomer_help_pings (post_id, kind) WHERE kind IN ('claim', 'reward');
CREATE INDEX IF NOT EXISTS newcomer_help_pings_helper_idx
  ON newcomer_help_pings (helper_id, kind, created_at);

-- Only { dismissed?: boolean, completedAt?: string } is stored. Each step's
-- done state is derived from real data when the checklist is read.
ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS onboarding_checklist jsonb;

-- 0021: Nudges (re-engagement pushes and emails, autopilot + manual).
-- Additive and idempotent: safe to run multiple times. Drops nothing.
-- Matches nudgeSends in src/db/schema/nudges.ts.
-- Apply with: bun run scripts/db/apply-manual.ts drizzle/manual/0021_nudges.sql
-- Settings live in platform_settings (keys nudges_autopilot, nudges_config, nudges_last_run).

CREATE TABLE IF NOT EXISTS nudge_sends (
  id text PRIMARY KEY,
  profile_id text NOT NULL REFERENCES user_profiles(id) ON DELETE CASCADE,
  template_key text NOT NULL,
  variant text,
  channel text NOT NULL,
  source text NOT NULL,
  batch_id text,
  status text NOT NULL,
  local_date text NOT NULL,
  title text,
  body text,
  url text,
  content jsonb,
  error text,
  sent_at timestamp with time zone,
  clicked_at timestamp with time zone,
  came_back_at timestamp with time zone,
  unsubscribed_at timestamp with time zone,
  send_hour integer,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);

-- One nudge per student, template, channel and IST day: overlapping cron runs cannot double-send.
CREATE UNIQUE INDEX IF NOT EXISTS nudge_sends_profile_template_channel_date_idx
  ON nudge_sends (profile_id, template_key, channel, local_date);

-- Frequency caps and 14-day dedupe read a student's recent rows.
CREATE INDEX IF NOT EXISTS nudge_sends_profile_created_idx ON nudge_sends (profile_id, created_at);

-- Results and the bandit read sends per template.
CREATE INDEX IF NOT EXISTS nudge_sends_template_sent_idx ON nudge_sends (template_key, sent_at);

-- The queue drain and outcome backfill.
CREATE INDEX IF NOT EXISTS nudge_sends_status_created_idx ON nudge_sends (status, created_at);
CREATE INDEX IF NOT EXISTS nudge_sends_batch_idx ON nudge_sends (batch_id);

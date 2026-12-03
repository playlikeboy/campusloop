-- 0019: Anonymous "Ask me" links (/ask/<username>).
-- Additive only. Safe to run more than once.
--
--   ask_messages   one row per anonymous message. sender_hash is a salted HMAC of
--                  IP + user agent, used only for rate limits and owner blocks.
--   ask_settings   per-student switch and prompt. No row = link is off.
--   ask_blocks     sender hashes a student has blocked.
--   report_target_type gains ASK_MESSAGE so reports land in /admin/reports.
--
-- Apply with: bun run scripts/db/apply-manual.ts drizzle/manual/0019_ask_messages.sql

CREATE TABLE IF NOT EXISTS ask_messages (
  id text PRIMARY KEY,
  recipient_id text NOT NULL REFERENCES user_profiles(id) ON DELETE CASCADE,
  body text NOT NULL,
  prompt_id text NOT NULL,
  status text NOT NULL DEFAULT 'RECEIVED',
  risk_score integer NOT NULL DEFAULT 0,
  answer text,
  answered_at timestamp with time zone,
  answer_post_id text REFERENCES posts(id) ON DELETE SET NULL,
  sender_hash text NOT NULL,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT ask_messages_body_len CHECK (char_length(body) BETWEEN 1 AND 300),
  CONSTRAINT ask_messages_status_check CHECK (status IN ('RECEIVED', 'ANSWERED', 'HIDDEN', 'REPORTED'))
);

CREATE INDEX IF NOT EXISTS ask_messages_recipient_created_idx ON ask_messages (recipient_id, created_at);
CREATE INDEX IF NOT EXISTS ask_messages_sender_created_idx ON ask_messages (sender_hash, created_at);
CREATE INDEX IF NOT EXISTS ask_messages_status_idx ON ask_messages (status);

CREATE TABLE IF NOT EXISTS ask_settings (
  profile_id text PRIMARY KEY REFERENCES user_profiles(id) ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT true,
  prompt_id text NOT NULL DEFAULT 'anon',
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS ask_blocks (
  id text PRIMARY KEY,
  recipient_id text NOT NULL REFERENCES user_profiles(id) ON DELETE CASCADE,
  sender_hash text NOT NULL,
  created_at timestamp with time zone NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS ask_blocks_recipient_sender_uq ON ask_blocks (recipient_id, sender_hash);

ALTER TYPE report_target_type ADD VALUE IF NOT EXISTS 'ASK_MESSAGE';

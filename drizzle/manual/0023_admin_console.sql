-- 0023: admin console (audit log, member sanctions, analytics indexes).
-- Additive only. Safe to run more than once.
--
--   admin_audit_log   every admin action: who, what, which target, state before
--                     and after, reason. Written by src/lib/admin/audit.ts and
--                     shown at /admin/audit. moderation_actions stays as is for
--                     the older moderation tools.
--   user_sanctions    timed suspensions and the shadow limit (a member's new
--                     posts wait in the review queue). Read by
--                     src/lib/user-sanctions.ts. user_profiles.status stays the
--                     single ACTIVE / SUSPENDED / BANNED flag.
--   indexes           author and created_at lookups used by the overview,
--                     the user timeline and the moderation queue.
--
-- Apply with: bun run scripts/db/apply-manual.ts drizzle/manual/0023_admin_console.sql

CREATE TABLE IF NOT EXISTS admin_audit_log (
  id text PRIMARY KEY,
  admin_id text REFERENCES user_profiles(id) ON DELETE SET NULL,
  admin_username text,
  action text NOT NULL,
  target_type text NOT NULL,
  target_id text,
  target_label text,
  before jsonb,
  after jsonb,
  reason text,
  created_at timestamp with time zone NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS admin_audit_log_created_idx ON admin_audit_log (created_at DESC);
CREATE INDEX IF NOT EXISTS admin_audit_log_target_idx ON admin_audit_log (target_type, target_id, created_at DESC);
CREATE INDEX IF NOT EXISTS admin_audit_log_admin_idx ON admin_audit_log (admin_id, created_at DESC);
CREATE INDEX IF NOT EXISTS admin_audit_log_action_idx ON admin_audit_log (action, created_at DESC);

CREATE TABLE IF NOT EXISTS user_sanctions (
  profile_id text PRIMARY KEY REFERENCES user_profiles(id) ON DELETE CASCADE,
  suspended_until timestamp with time zone,
  shadow_limited boolean NOT NULL DEFAULT false,
  reason text,
  updated_by text REFERENCES user_profiles(id) ON DELETE SET NULL,
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS user_sanctions_shadow_idx ON user_sanctions (profile_id) WHERE shadow_limited;

CREATE INDEX IF NOT EXISTS user_profiles_created_idx ON user_profiles (created_at);
CREATE INDEX IF NOT EXISTS posts_author_created_idx ON posts (author_id, created_at);
CREATE INDEX IF NOT EXISTS comments_author_created_idx ON comments (author_id, created_at);
CREATE INDEX IF NOT EXISTS comments_created_idx ON comments (created_at);

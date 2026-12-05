-- 0024: referral credit ledger.
-- Additive only. Safe to run more than once.
--
--   referral_credits  one row per credited invite event. kind = 'JOIN' when the
--                     invited member finishes onboarding, 'VERIFIED' when they
--                     later verify (college email, GitHub Student, admin). The
--                     unique (invited_id, kind) index makes each credit happen
--                     at most once: src/lib/referrals/credit.ts inserts with
--                     ON CONFLICT DO NOTHING RETURNING and pays only when a row
--                     comes back. The (inviter_id, created_at) index serves the
--                     per-inviter daily cap.
--
-- Apply with: bun run scripts/db/apply-manual.ts drizzle/manual/0024_referral_credits.sql

CREATE TABLE IF NOT EXISTS referral_credits (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  inviter_id text NOT NULL REFERENCES user_profiles(id) ON DELETE CASCADE,
  invited_id text NOT NULL REFERENCES user_profiles(id) ON DELETE CASCADE,
  kind text NOT NULL,
  points integer NOT NULL DEFAULT 0,
  created_at timestamp with time zone NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS referral_credits_invited_kind_idx ON referral_credits (invited_id, kind);

CREATE INDEX IF NOT EXISTS referral_credits_inviter_created_idx ON referral_credits (inviter_id, created_at);

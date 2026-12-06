-- CampusLoop Plus / Pro one-time passes (src/lib/plans, src/lib/payments).
-- Additive only.

ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS plan text NOT NULL DEFAULT 'FREE';
ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS plan_expires_at timestamptz;
ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS profile_theme text;

CREATE INDEX IF NOT EXISTS user_profiles_plan_expires_idx
  ON user_profiles (plan_expires_at) WHERE plan_expires_at IS NOT NULL;

CREATE TABLE IF NOT EXISTS plan_purchases (
  id text PRIMARY KEY,
  profile_id text NOT NULL REFERENCES user_profiles(id) ON DELETE CASCADE,
  plan text NOT NULL,
  period text NOT NULL,
  days integer NOT NULL,
  amount integer NOT NULL,
  currency text NOT NULL,
  razorpay_order_id text NOT NULL,
  razorpay_payment_id text,
  status text NOT NULL DEFAULT 'CREATED',
  failure_reason text,
  is_test boolean NOT NULL DEFAULT false,
  granted_at timestamptz,
  pass_starts_at timestamptz,
  pass_expires_at timestamptz,
  credit_hours integer NOT NULL DEFAULT 0,
  refunded_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS plan_purchases_rzp_order_idx ON plan_purchases (razorpay_order_id);
CREATE INDEX IF NOT EXISTS plan_purchases_profile_idx ON plan_purchases (profile_id, created_at);

CREATE TABLE IF NOT EXISTS razorpay_webhook_events (
  event_id text PRIMARY KEY,
  event text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS plan_perk_events (
  id bigserial PRIMARY KEY,
  profile_id text NOT NULL REFERENCES user_profiles(id) ON DELETE CASCADE,
  perk text NOT NULL,
  period_key text NOT NULL,
  ref_id text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS plan_perk_events_once_idx
  ON plan_perk_events (profile_id, perk, period_key, ref_id);

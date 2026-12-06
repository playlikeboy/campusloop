-- Invite loop (src/lib/invite-loop): applause when an invite works, college
-- milestones and the weekly "Top connectors" shoutout. Additive only.
--
-- One row per thing the sweep has handled, so each happens once:
--   kind 'join'      : subject = invited profile id, actor = inviter. The inviter
--                      was notified. post_id is set once the join is in an
--                      applause post ('skipped' when it cannot be posted).
--   kind 'applause'  : subject = inviter id, context = IST day. At most one
--                      applause post per inviter per day.
--   kind 'milestone' : subject = institution id, context = the milestone (e.g. '25').
--   kind 'weekly'    : subject = 'all', context = ISO week key in IST.
-- Connector badges reuse play_achievements (keys connector_1/3/10).
CREATE TABLE IF NOT EXISTS invite_loop_events (
  id bigserial PRIMARY KEY,
  kind text NOT NULL,
  subject_id text NOT NULL,
  context text NOT NULL DEFAULT '',
  actor_id text,
  post_id text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS invite_loop_events_once_idx
  ON invite_loop_events (kind, subject_id, context);
CREATE INDEX IF NOT EXISTS invite_loop_events_actor_idx
  ON invite_loop_events (kind, actor_id, created_at);

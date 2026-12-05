-- Welcome DMs from @campusloop and @sh20raj to each new member.
-- One row per (member, sender): the row is inserted before the message is
-- sent, and the primary key stops a second send from a parallel cron run.
CREATE TABLE IF NOT EXISTS welcome_dms (
  user_id text NOT NULL,
  sender text NOT NULL,
  conversation_id text,
  message_id text,
  body text,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, sender)
);

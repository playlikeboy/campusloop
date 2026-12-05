-- 0025: Social fixes. Additive only. Safe to run more than once.
--
--   conversation_participants.last_read_at
--       Per-member read point. Unread counts in group chats used to come from
--       messages.read_at, which the first reader set for everyone. The backfill
--       copies today's state: the newest message the member sent or that was
--       already marked read.
--
--   conversations.direct_key
--       "<lower profile id>:<higher profile id>" for DIRECT chats, unique, so a
--       double click cannot open two threads with the same person. Only the
--       oldest thread per pair gets the key; older duplicates are left as they
--       are (no messages are deleted or merged).
--
--   stories.deleted_at
--       Soft delete for stories (DELETE /api/stories/[id]).
--
-- Apply with: bun run scripts/db/apply-manual.ts drizzle/manual/0025_social_fixes.sql

ALTER TABLE conversation_participants ADD COLUMN IF NOT EXISTS last_read_at timestamp with time zone;

UPDATE conversation_participants cp
SET last_read_at = sub.read_point
FROM (
  SELECT cp2.id, max(m.created_at) AS read_point
  FROM conversation_participants cp2
  JOIN messages m ON m.conversation_id = cp2.conversation_id
  WHERE m.sender_id = cp2.user_id OR m.read_at IS NOT NULL
  GROUP BY cp2.id
) sub
WHERE sub.id = cp.id AND cp.last_read_at IS NULL;

ALTER TABLE conversations ADD COLUMN IF NOT EXISTS direct_key text;

UPDATE conversations c
SET direct_key = k.pair_key
FROM (
  SELECT DISTINCT ON (pair_key) id, pair_key
  FROM (
    SELECT c2.id, c2.created_at,
           min(cp.user_id COLLATE "C") || ':' || max(cp.user_id COLLATE "C") AS pair_key
    FROM conversations c2
    JOIN conversation_participants cp ON cp.conversation_id = c2.id
    WHERE c2.type = 'DIRECT'
    GROUP BY c2.id, c2.created_at
    HAVING count(*) = 2 AND min(cp.user_id COLLATE "C") <> max(cp.user_id COLLATE "C")
  ) pairs
  ORDER BY pair_key, created_at, id
) k
WHERE c.id = k.id
  AND c.direct_key IS NULL
  AND NOT EXISTS (SELECT 1 FROM conversations c3 WHERE c3.direct_key = k.pair_key);

CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS conversations_direct_key_unique ON conversations (direct_key);

ALTER TABLE stories ADD COLUMN IF NOT EXISTS deleted_at timestamp with time zone;

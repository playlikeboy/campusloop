import { and, eq, type SQL, sql } from "drizzle-orm";
import { getDb } from "@/server/db";
import { communities, communityMembers, conversationParticipants, conversations } from "@/server/db/schema";

/**
 * For a query on conversation_participants: the club of this chat still lets the person in.
 * True for every chat that belongs to no club. The row of a participant stays when somebody
 * leaves a club or is banned from it, so the row alone is no permission.
 *
 * It is the rule of opening a club chat (src/app/api/communities/[id]/chat/route.ts): a ban
 * always shuts it, and only a public club lets in people who have not joined.
 */
export function clubLetsIn(): SQL {
  const person = conversationParticipants.userId;
  return sql`not exists (
    select 1 from ${conversations} as chat
    join ${communities} as club on club.id = chat.community_id
    left join ${communityMembers} as membership on membership.community_id = club.id and membership.user_id = ${person}
    where chat.id = ${conversationParticipants.conversationId} and (
      membership.status = 'BANNED'
      or (club.privacy <> 'PUBLIC' and club.creator_id is distinct from ${person}
        and membership.status is distinct from 'ACTIVE')
    )
  )`;
}

/** The person's own row in a conversation, or nothing when it is not (or no longer) theirs to open. */
export async function requireConversationParticipant(conversationId: string, profileId: string) {
  if (!conversationId || !profileId) return null;

  const db = getDb();
  return db.query.conversationParticipants.findFirst({
    where: and(
      eq(conversationParticipants.conversationId, conversationId),
      eq(conversationParticipants.userId, profileId),
      clubLetsIn()
    ),
  });
}

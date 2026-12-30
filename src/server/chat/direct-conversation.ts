import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { getDb } from "@/server/db";
import { conversationParticipants, conversations } from "@/server/db/schema";
import { directKeyFor } from "./chat-rules";

/**
 * The one DIRECT chat between two profiles, created if it does not exist.
 *
 * `conversations.direct_key` is unique, so two concurrent callers (a double
 * click, a crush match landing while a DM opens) end up in the same thread.
 * Every path that opens a 1:1 chat (POST /api/chat, crush and swipe matches,
 * Loopy) goes through here so none of them can create a duplicate.
 */
export async function findOrCreateDirectConversation(
  a: string,
  b: string
): Promise<{ id: string; created: boolean } | null> {
  const db = getDb();
  const directKey = directKeyFor(a, b);

  const keyed = await db.query.conversations.findFirst({
    where: eq(conversations.directKey, directKey),
    columns: { id: true },
  });
  if (keyed) return { id: keyed.id, created: false };

  // Threads made before direct_key existed have no key yet: reuse the oldest
  // two-person DIRECT thread for this pair and give it the key.
  const [legacy] = await db
    .select({ id: conversations.id })
    .from(conversations)
    .innerJoin(
      conversationParticipants,
      and(eq(conversationParticipants.conversationId, conversations.id), eq(conversationParticipants.userId, a))
    )
    .where(
      and(
        eq(conversations.type, "DIRECT"),
        isNull(conversations.directKey),
        sql`exists (select 1 from ${conversationParticipants} cp2 where cp2.conversation_id = ${conversations.id} and cp2.user_id = ${b})`,
        sql`(select count(*) from ${conversationParticipants} cp3 where cp3.conversation_id = ${conversations.id}) = 2`
      )
    )
    .orderBy(asc(conversations.createdAt))
    .limit(1);
  if (legacy) {
    try {
      await db
        .update(conversations)
        .set({ directKey })
        .where(and(eq(conversations.id, legacy.id), isNull(conversations.directKey)));
    } catch {
      // Another request keyed a thread for this pair first; this one still works.
    }
    return { id: legacy.id, created: false };
  }

  const [created] = await db
    .insert(conversations)
    .values({ type: "DIRECT", directKey })
    .onConflictDoNothing({ target: conversations.directKey })
    .returning({ id: conversations.id });

  if (created) {
    await db
      .insert(conversationParticipants)
      .values([
        { conversationId: created.id, userId: a },
        { conversationId: created.id, userId: b },
      ])
      .onConflictDoNothing();
    return { id: created.id, created: true };
  }

  // Lost the race: the other request just created it.
  const winner = await db.query.conversations.findFirst({
    where: eq(conversations.directKey, directKey),
    columns: { id: true },
  });
  return winner ? { id: winner.id, created: false } : null;
}

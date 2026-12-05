import { PUBLIC_PROFILE_COLUMNS } from "@/lib/profile-columns";
import { and, asc, desc, eq, gt, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { conversationParticipants, conversations, messages, userProfiles } from "@/db/schema";
import { isBlockedEitherWay } from "@/lib/blocks";
import { directKeyFor, groupCreateError, openingMessageError } from "@/lib/chat-rules";
import { requireProfile } from "@/lib/require-profile";
import { runInBackground } from "@/lib/background";
import { handleBuddyChatMessage } from "@/lib/ai-buddy/chat";
import { notifyNewMessage } from "@/lib/chat-notifications";
import { requireCapability } from "@/lib/trust-server";

export const dynamic = "force-dynamic";

// Profile fields the inbox, thread header and info drawer read. Everything else
// on the profile row (email, dob, dating data...) stays out of the payload.
const INBOX_USER_COLUMNS = {
  id: true,
  userId: true,
  username: true,
  displayName: true,
  avatarUrl: true,
  bio: true,
  institutionId: true,
  course: true,
  branch: true,
  year: true,
  points: true,
  lastSeenAt: true,
  isCollegeVerified: true,
} as const;

export async function GET() {
  try {
    const auth = await requireProfile({ profileStatus: 403 });
    if (!auth.ok) return auth.response;
    const { profile } = auth;

    const db = getDb();

    // Find all conversation IDs where the current user is a participant
    const userParticipations = await db.query.conversationParticipants.findMany({
      where: eq(conversationParticipants.userId, profile.id),
    });

    const conversationIds = userParticipations.map((p) => p.conversationId);

    if (conversationIds.length === 0) {
      return NextResponse.json([]);
    }

    const participationMap = new Map(userParticipations.map((p) => [p.conversationId, p]));

    // Query conversations with only the latest message. Member rows are loaded
    // separately: community chats can have thousands of members, so those are
    // only counted, and profiles are loaded for DIRECT and small group chats.
    // Unread counts come from each member's own read point (last_read_at), so
    // one member opening a group no longer clears it for everyone else.
    const [rawConversations, unreadRows, memberCountRows] = await Promise.all([
      db.query.conversations.findMany({
        where: inArray(conversations.id, conversationIds),
        orderBy: [desc(conversations.updatedAt)],
        limit: 200,
        with: {
          community: {
            columns: {
              id: true,
              name: true,
              slug: true,
              avatarUrl: true,
              description: true,
              points: true,
            },
          },
          messages: {
            columns: {
              id: true,
              body: true,
              senderId: true,
              readAt: true,
              createdAt: true,
            },
            orderBy: [desc(messages.createdAt)],
            limit: 1,
          },
        },
      }),
      db
        .select({
          conversationId: messages.conversationId,
          count: sql<number>`count(*)::int`,
        })
        .from(messages)
        .innerJoin(
          conversationParticipants,
          and(
            eq(conversationParticipants.conversationId, messages.conversationId),
            eq(conversationParticipants.userId, profile.id)
          )
        )
        .where(
          and(
            inArray(messages.conversationId, conversationIds),
            ne(messages.senderId, profile.id),
            or(isNull(conversationParticipants.lastReadAt), gt(messages.createdAt, conversationParticipants.lastReadAt)),
            or(
              isNull(conversationParticipants.lastClearedAt),
              gt(messages.createdAt, conversationParticipants.lastClearedAt)
            )
          )
        )
        .groupBy(messages.conversationId),
      db
        .select({
          conversationId: conversationParticipants.conversationId,
          count: sql<number>`count(*)::int`,
        })
        .from(conversationParticipants)
        .where(inArray(conversationParticipants.conversationId, conversationIds))
        .groupBy(conversationParticipants.conversationId),
    ]);

    const memberCountMap = new Map(memberCountRows.map((r) => [r.conversationId, Number(r.count) || 0]));

    // Profiles only where the inbox shows people: the other side of a DIRECT
    // chat and the member list of a (capped) student group. Never community chats.
    const peopleConvIds = rawConversations.filter((c) => c.type !== "COMMUNITY").map((c) => c.id);
    const memberRows = peopleConvIds.length
      ? await db.query.conversationParticipants.findMany({
          where: inArray(conversationParticipants.conversationId, peopleConvIds),
          columns: { conversationId: true, userId: true },
          with: { user: { columns: INBOX_USER_COLUMNS } },
        })
      : [];
    const membersByConv = new Map<string, typeof memberRows>();
    for (const row of memberRows) {
      const list = membersByConv.get(row.conversationId) ?? [];
      list.push(row);
      membersByConv.set(row.conversationId, list);
    }

    const unreadMap = new Map(unreadRows.map((r) => [r.conversationId, Number(r.count) || 0]));

    // Format the response payload with WhatsApp style unread counting and action flags
    const formatted = rawConversations
      .map((conv) => {
        const isCommunity = conv.type === "COMMUNITY";
        const isGroup = conv.type !== "DIRECT" && !isCommunity;
        const members = membersByConv.get(conv.id) ?? [];
        const membersCount = memberCountMap.get(conv.id) ?? members.length;
        const otherUser = members.find((p) => p.userId !== profile.id)?.user;
        const comm = conv.community;

        const otherParticipant = isCommunity
          ? ({
              id: conv.communityId || conv.id,
              userId: conv.communityId || conv.id,
              displayName: conv.title || (comm ? `c/${comm.name}` : "Community Group"),
              username: comm?.slug || comm?.id || "community",
              avatarUrl: conv.avatarUrl || comm?.avatarUrl || null,
              bio: comm?.description || "Official Community Group Chat",
              points: comm?.points || 0,
              isCommunity: true,
              isGroup: true,
              membersCount,
            } as unknown as typeof otherUser)
          : isGroup
            ? ({
                id: conv.id,
                userId: conv.id,
                displayName: conv.title || "Campus Group",
                username: `grp_${conv.id.slice(0, 8)}`,
                avatarUrl: conv.avatarUrl || null,
                bio: `${membersCount} campus members`,
                points: 0,
                isGroup: true,
                category: conv.type,
                membersCount,
                participants: members.map((p) => p.user).filter(Boolean),
              } as unknown as typeof otherUser)
            : otherUser;

        const participation = participationMap.get(conv.id);

        if (!otherParticipant) return null;

        const lastClearedAt = participation?.lastClearedAt ? new Date(participation.lastClearedAt) : null;
        const latest = conv.messages[0] || null;
        // A latest message from before the clear point means the whole thread is cleared.
        const lastMessage = latest && (!lastClearedAt || new Date(latest.createdAt) > lastClearedAt) ? latest : null;

        const unreadCount = unreadMap.get(conv.id) ?? 0;

        return {
          id: conv.id,
          type: conv.type,
          isCommunity,
          isGroup,
          title: conv.title,
          createdAt: conv.createdAt,
          updatedAt: conv.updatedAt,
          otherParticipant,
          unreadCount,
          isArchived: Boolean(participation?.isArchived),
          isMuted: Boolean(participation?.isMuted),
          isPinned: Boolean(participation?.isPinned),
          lastClearedAt: participation?.lastClearedAt || null,
          lastMessage: lastMessage
            ? {
                id: lastMessage.id,
                body: lastMessage.body,
                senderId: lastMessage.senderId,
                readAt: lastMessage.readAt,
                createdAt: lastMessage.createdAt,
              }
            : null,
        };
      })
      .filter((c): c is NonNullable<typeof c> => c !== null);

    // Sort by pinned status first, then by last message date (or creation date)
    formatted.sort((a, b) => {
      if (a.isPinned !== b.isPinned) {
        return (b.isPinned ? 1 : 0) - (a.isPinned ? 1 : 0);
      }
      const dateA = a.lastMessage
        ? new Date(a.lastMessage.createdAt).getTime()
        : new Date(a.createdAt).getTime();
      const dateB = b.lastMessage
        ? new Date(b.lastMessage.createdAt).getTime()
        : new Date(b.createdAt).getTime();
      return dateB - dateA;
    });

    return NextResponse.json(formatted);
  } catch (error) {
    console.error("Error fetching conversations:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const auth = await requireProfile({ profileStatus: 403 });
    if (!auth.ok) return auth.response;
    const { profile } = auth;

    const db = getDb();

    const capabilityBlocked = await requireCapability(profile, "chat_dm");
    if (capabilityBlocked) return capabilityBlocked;

    const bodyData = (await req.json()) as {
      participantId?: string;
      recipientId?: string;
      participantIds?: string[];
      type?: string;
      title?: string;
      avatarUrl?: string;
      category?: string;
      content?: string;
      body?: string;
    };

    const messageContent = bodyData.content || bodyData.body;

    // ── Group Chat Creation Flow ──
    if (bodyData.type === "GROUP" || (bodyData.participantIds && bodyData.participantIds.length > 0)) {
      const title = (typeof bodyData.title === "string" ? bodyData.title.trim() : "") || "Campus Study Pod";
      const avatarUrl = bodyData.avatarUrl || null;
      // Group kinds come from a fixed list: a client-chosen "DIRECT" or "COMMUNITY" type would
      // borrow the rules (block checks, community membership) of a different conversation kind.
      const GROUP_KINDS = new Set(["GROUP", "STUDY_POD", "PROJECT_TEAM", "CAMPUS_CLUB", "HOSTEL_FLAT", "GENERAL_HANG"]);
      const requestedKind = bodyData.category || bodyData.type || "GROUP";
      const groupType = GROUP_KINDS.has(requestedKind) ? requestedKind : "GROUP";
      const participantIds = Array.isArray(bodyData.participantIds)
        ? bodyData.participantIds.filter((pid): pid is string => typeof pid === "string" && pid.length > 0)
        : [];

      const allParticipantIds = Array.from(new Set([profile.id, ...participantIds]));

      const groupError = groupCreateError({ allParticipantIds, title, content: messageContent });
      if (groupError) {
        return NextResponse.json({ error: groupError }, { status: 400 });
      }

      // Verify all participants exist
      const validUsers = await db.query.userProfiles.findMany({
        where: inArray(userProfiles.id, allParticipantIds),
        columns: PUBLIC_PROFILE_COLUMNS,
      });

      if (validUsers.length < 2) {
        return NextResponse.json({ error: "Selected members could not be found" }, { status: 400 });
      }

      // Blocks hold in groups too: nobody can pull someone who blocked them (or whom they blocked) into a chat.
      for (const u of validUsers) {
        if (u.id !== profile.id && (await isBlockedEitherWay(profile.id, u.id))) {
          return NextResponse.json({ error: "You can't add one of the selected members" }, { status: 403 });
        }
      }

      // Create group conversation
      const [newConv] = await db
        .insert(conversations)
        .values({
          type: groupType,
          title,
          avatarUrl,
        })
        .returning();

      // Add all participants
      await db.insert(conversationParticipants).values(
        validUsers.map((u) => ({
          conversationId: newConv.id,
          userId: u.id,
        }))
      );

      // Post initial welcoming system message
      const initialGreeting =
        messageContent?.trim() || `Welcome to "${title}". Created by @${profile.username || "student"}.`;

      const [initMsg] = await db
        .insert(messages)
        .values({
          conversationId: newConv.id,
          senderId: profile.id,
          body: initialGreeting,
        })
        .returning();

      return NextResponse.json(
        {
          id: newConv.id,
          type: newConv.type,
          isCommunity: false,
          isGroup: true,
          title: newConv.title,
          createdAt: newConv.createdAt,
          updatedAt: newConv.updatedAt,
          unreadCount: 0,
          isArchived: false,
          isMuted: false,
          isPinned: false,
          lastClearedAt: null,
          otherParticipant: {
            id: newConv.id,
            userId: newConv.id,
            displayName: newConv.title || "Campus Group",
            username: `grp_${newConv.id.slice(0, 8)}`,
            avatarUrl: newConv.avatarUrl || null,
            bio: `${validUsers.length} campus members`,
            points: 0,
            isGroup: true,
            category: newConv.type,
            membersCount: validUsers.length,
            participants: validUsers,
          },
          lastMessage: {
            id: initMsg.id,
            body: initMsg.body,
            senderId: initMsg.senderId,
            readAt: null,
            createdAt: initMsg.createdAt,
          },
        },
        { status: 201 }
      );
    }

    // ── Direct 1-on-1 Chat Flow ──
    const targetUserId = bodyData.participantId || bodyData.recipientId;

    if (!targetUserId) {
      return NextResponse.json({ error: "participantId or recipientId is required" }, { status: 400 });
    }

    if (targetUserId === profile.id) {
      return NextResponse.json({ error: "You can't start a chat with yourself" }, { status: 400 });
    }

    const openingError = openingMessageError(messageContent);
    if (openingError) {
      return NextResponse.json({ error: openingError }, { status: 400 });
    }

    if (await isBlockedEitherWay(profile.id, targetUserId)) {
      return NextResponse.json({ error: "You can't message this person" }, { status: 403 });
    }

    // Check if participant exists
    const targetUser = await db.query.userProfiles.findFirst({
      where: eq(userProfiles.id, targetUserId),
      columns: { id: true },
    });

    if (!targetUser) {
      return NextResponse.json({ error: "Target user not found" }, { status: 404 });
    }

    // One DIRECT thread per pair: direct_key is unique, so a double click (two
    // concurrent requests) creates one conversation and both get its id.
    const directKey = directKeyFor(profile.id, targetUserId);
    let conversationId = (
      await db.query.conversations.findFirst({
        where: eq(conversations.directKey, directKey),
        columns: { id: true },
      })
    )?.id;

    if (!conversationId) {
      // Threads made elsewhere (crush matches, Loopy) or before direct_key
      // existed have no key yet: reuse the oldest one and give it the key.
      const [legacy] = await db
        .select({ id: conversations.id })
        .from(conversations)
        .innerJoin(
          conversationParticipants,
          and(eq(conversationParticipants.conversationId, conversations.id), eq(conversationParticipants.userId, profile.id))
        )
        .where(
          and(
            eq(conversations.type, "DIRECT"),
            isNull(conversations.directKey),
            sql`exists (select 1 from ${conversationParticipants} cp2 where cp2.conversation_id = ${conversations.id} and cp2.user_id = ${targetUserId})`,
            sql`(select count(*) from ${conversationParticipants} cp3 where cp3.conversation_id = ${conversations.id}) = 2`
          )
        )
        .orderBy(asc(conversations.createdAt))
        .limit(1);
      if (legacy) {
        conversationId = legacy.id;
        try {
          await db
            .update(conversations)
            .set({ directKey })
            .where(and(eq(conversations.id, legacy.id), isNull(conversations.directKey)));
        } catch {
          // Another request keyed a thread for this pair first; this one still works.
        }
      }
    }

    if (!conversationId) {
      const [created] = await db
        .insert(conversations)
        .values({ type: "DIRECT", directKey })
        .onConflictDoNothing({ target: conversations.directKey })
        .returning({ id: conversations.id });

      if (created) {
        conversationId = created.id;
        await db
          .insert(conversationParticipants)
          .values([
            { conversationId, userId: profile.id },
            { conversationId, userId: targetUserId },
          ])
          .onConflictDoNothing();
      } else {
        // Lost the race: the other request just created it.
        conversationId = (
          await db.query.conversations.findFirst({
            where: eq(conversations.directKey, directKey),
            columns: { id: true },
          })
        )?.id;
      }
    }

    if (!conversationId) {
      return NextResponse.json({ error: "Could not open this chat. Try again." }, { status: 500 });
    }

    // If message content was passed (e.g. story reply), insert message directly
    if (messageContent?.trim()) {
      const openingLine = messageContent.trim();
      const [opening] = await db
        .insert(messages)
        .values({
          conversationId,
          senderId: profile.id,
          body: openingLine,
        })
        .returning({ id: messages.id });

      await db
        .update(conversations)
        .set({ updatedAt: new Date() })
        .where(eq(conversations.id, conversationId));

      // A story reply or first DM is the one message most worth surfacing —
      // the recipient has no thread open to notice it in.
      runInBackground(
        notifyNewMessage({ conversationId, senderId: profile.id, body: openingLine }),
        "message notification"
      );
      // A first message to Loopy (CampusLoop's labelled AI) gets a reply; no-op otherwise.
      runInBackground(
        handleBuddyChatMessage({ conversationId, senderId: profile.id, messageId: opening.id, body: openingLine }),
        "ai buddy chat reply"
      );
    }

    return NextResponse.json({ id: conversationId }, { status: 200 });
  } catch (error) {
    console.error("Error creating conversation:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

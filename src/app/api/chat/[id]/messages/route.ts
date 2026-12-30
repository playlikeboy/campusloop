import { and, desc, eq, isNull, ne, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/server/db";
import { conversationParticipants, conversations, messages } from "@/server/db/schema";
import { isDirectChatBlocked } from "@/server/social/blocks";
import { CHAT_USER_COLUMNS } from "@/server/chat/chat-columns";
import { requireProfile } from "@/server/auth/require-profile";
import { runInBackground } from "@/server/platform/background";
import { requireConversationParticipant } from "@/server/chat/chat-auth";
import { notifyNewMessage } from "@/server/chat/chat-notifications";
import { recordHeartbeat } from "@/server/social/presence-server";
import { requireCapability } from "@/server/auth/trust-server";
import { handleBuddyChatMessage } from "@/server/ai-buddy/chat";

export const dynamic = "force-dynamic";

interface RouteParams {
  params: Promise<{ id: string }>;
}

export async function GET(req: Request, { params }: RouteParams) {
  try {
    const auth = await requireProfile({ profileStatus: 403 });
    if (!auth.ok) return auth.response;
    const { profile } = auth;

    const { id } = await params;
    const { searchParams } = new URL(req.url);
    const limit = Math.min(Math.max(1, Number(searchParams.get("limit")) || 35), 100);
    const before = searchParams.get("before"); // ISO date string or timestamp cursor

    const db = getDb();

    if (!(await requireConversationParticipant(id, profile.id))) {
      return NextResponse.json({ error: "Conversation not found" }, { status: 404 });
    }

    recordHeartbeat(profile.id).catch(() => {});

    // Move this member's own read point; unread counts in the inbox use it, so
    // opening a group clears it only for the person who opened it.
    await db
      .update(conversationParticipants)
      .set({ lastReadAt: new Date() })
      .where(and(eq(conversationParticipants.conversationId, id), eq(conversationParticipants.userId, profile.id)));

    // Auto-mark peer's messages as read (the sender's "Seen" tick)
    await db
      .update(messages)
      .set({ readAt: new Date() })
      .where(
        and(eq(messages.conversationId, id), ne(messages.senderId, profile.id), isNull(messages.readAt))
      );

    const conditions = [eq(messages.conversationId, id)];
    if (before) {
      const beforeDate = new Date(before);
      if (!isNaN(beforeDate.getTime())) {
        conditions.push(sql`${messages.createdAt} < ${beforeDate}`);
      }
    }

    // Query messages in descending order to fetch the newest slice first
    const rawSlice = await db.query.messages.findMany({
      where: and(...conditions),
      orderBy: [desc(messages.createdAt)],
      limit,
      with: {
        sender: { columns: CHAT_USER_COLUMNS },
      },
    });

    // Reverse to return in chronological ascending order for normal chat display
    const chatMessages = rawSlice.reverse();

    return NextResponse.json(chatMessages);
  } catch (error) {
    console.error("Error fetching messages:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

export async function POST(req: Request, { params }: RouteParams) {
  try {
    const auth = await requireProfile({ profileStatus: 403 });
    if (!auth.ok) return auth.response;
    const { profile } = auth;

    const { id } = await params;
    const db = getDb();

    if (!(await requireConversationParticipant(id, profile.id))) {
      return NextResponse.json({ error: "Conversation not found" }, { status: 404 });
    }

    recordHeartbeat(profile.id).catch(() => {});

    const capabilityBlocked = await requireCapability(profile, "chat_dm");
    if (capabilityBlocked) return capabilityBlocked;

    if (await isDirectChatBlocked(id, profile.id)) {
      return NextResponse.json({ error: "You can't message this person" }, { status: 403 });
    }

    const payload = (await req.json().catch(() => ({}))) as { body?: string };
    const body = payload.body?.trim() || "";

    if (!body) {
      return NextResponse.json({ error: "Message body is required" }, { status: 400 });
    }
    if (body.length > 4000) {
      return NextResponse.json({ error: "Message body cannot exceed 4000 characters" }, { status: 400 });
    }

    // Insert message
    const [newMessage] = await db
      .insert(messages)
      .values({
        conversationId: id,
        senderId: profile.id,
        body,
      })
      .returning();

    // Update conversation updatedAt to trigger re-sorting in conversation list
    await db.update(conversations).set({ updatedAt: new Date() }).where(eq(conversations.id, id));
    // Replying means the sender has seen the thread up to now.
    await db
      .update(conversationParticipants)
      .set({ lastReadAt: new Date() })
      .where(and(eq(conversationParticipants.conversationId, id), eq(conversationParticipants.userId, profile.id)));

    // Ping the other participants' devices. Fire-and-forget: the sender's
    // request must not wait on push delivery, and a push failure must not
    // fail a message that is already stored.
    runInBackground(
      notifyNewMessage({ conversationId: id, senderId: profile.id, body }),
      "message notification"
    );

    // If this is a DM with Loopy (CampusLoop's labelled AI), it replies after a short pause.
    // A no-op for every other chat.
    runInBackground(
      handleBuddyChatMessage({ conversationId: id, senderId: profile.id, messageId: newMessage.id, body }),
      "ai buddy chat reply"
    );

    // Return message populated with sender
    const populatedMessage = {
      ...newMessage,
      sender: Object.fromEntries(Object.keys(CHAT_USER_COLUMNS).map((k) => [k, profile[k as keyof typeof CHAT_USER_COLUMNS]])),
    };

    return NextResponse.json(populatedMessage, { status: 201 });
  } catch (error) {
    console.error("Error sending message:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

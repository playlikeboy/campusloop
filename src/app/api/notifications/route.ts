import { HIDDEN_ACTOR, maskNotificationActor } from "@/lib/notifications/notification-anonymity";
import { and, desc, eq, gte, inArray, lt, notInArray, or, type SQL, sql } from "drizzle-orm";
import { type NextRequest, NextResponse } from "next/server";
import { getDb } from "@/server/db";
import { notifications, userProfiles } from "@/server/db/schema";
import {
  ACTOR_HIDDEN_TYPES,
  decodeNotificationCursor,
  encodeNotificationCursor,
  notificationTabTypes,
  parseNotificationLimit,
} from "@/server/notifications/notification-tabs";
import { requireProfile } from "@/server/auth/require-profile";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const auth = await requireProfile();
    if (!auth.ok) return auth.response;
    const { profile } = auth;

    const db = getDb();

    const { searchParams } = new URL(req.url);
    const tab = searchParams.get("tab") || "all";
    const limit = parseNotificationLimit(searchParams.get("limit"));
    const cursor = decodeNotificationCursor(searchParams.get("cursor"));

    // Base query conditions
    const whereConditions: SQL[] = [eq(notifications.userId, profile.id)];

    const tabTypes = notificationTabTypes(tab);
    if (tabTypes) whereConditions.push(inArray(notifications.type, tabTypes));

    if (tab === "verified") {
      // Actors with a verified college account, decided in SQL so the page is
      // full. Hidden-actor types stay out: listing them here would reveal that
      // an anonymous actor is verified.
      whereConditions.push(
        notInArray(notifications.type, ACTOR_HIDDEN_TYPES),
        sql`exists (select 1 from ${userProfiles} where ${userProfiles.id} = ${notifications.actorId} and ${userProfiles.isCollegeVerified} = true)`
      );
    }

    if (cursor) {
      // Rows after the cursor in (created_at desc, id desc) order. The cursor
      // time is in milliseconds, so rows inside that millisecond tie-break on id.
      const next = new Date(cursor.createdAt.getTime() + 1);
      whereConditions.push(
        or(
          lt(notifications.createdAt, cursor.createdAt),
          and(gte(notifications.createdAt, cursor.createdAt), lt(notifications.createdAt, next), lt(notifications.id, cursor.id))
        ) as SQL
      );
    }

    const rawNotifications = await db.query.notifications.findMany({
      where: and(...whereConditions),
      orderBy: [desc(notifications.createdAt), desc(notifications.id)],
      with: {
        actor: {
          columns: {
            id: true,
            username: true,
            displayName: true,
            avatarUrl: true,
            points: true,
            institutionId: true,
            role: true,
            isCollegeVerified: true,
          },
          with: {
            institution: {
              columns: {
                id: true,
                name: true,
                slug: true,
              },
            },
          },
        },
      },
      limit: limit + 1,
    });

    const hasMore = rawNotifications.length > limit;
    const page = hasMore ? rawNotifications.slice(0, limit) : rawNotifications;
    const nextCursor = hasMore ? encodeNotificationCursor(page[page.length - 1]) : null;

    // Hide the actor (object and raw actorId) for secret crushes and anonymous comments, replies and mentions.
    const sanitized = page.map((n) =>
      maskNotificationActor(n, { ...HIDDEN_ACTOR, username: "secret_crush", displayName: "Anonymous Student" })
    );

    // Count total unread notifications for this user
    const [unreadRow] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(notifications)
      .where(and(eq(notifications.userId, profile.id), eq(notifications.isRead, false)));

    const unreadCount = unreadRow?.count || 0;

    return NextResponse.json({
      notifications: sanitized,
      unreadCount,
      nextCursor,
    });
  } catch (error) {
    console.error("GET /api/notifications error:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const auth = await requireProfile();
    if (!auth.ok) return auth.response;
    const { profile } = auth;

    const db = getDb();

    const body = (await req.json().catch(() => ({}))) as { all?: boolean; id?: string };

    if (body.all) {
      await db
        .update(notifications)
        .set({ isRead: true })
        .where(and(eq(notifications.userId, profile.id), eq(notifications.isRead, false)));
    } else if (body.id) {
      await db
        .update(notifications)
        .set({ isRead: true })
        .where(and(eq(notifications.id, body.id), eq(notifications.userId, profile.id)));
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("PATCH /api/notifications error:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const auth = await requireProfile();
    if (!auth.ok) return auth.response;
    const { profile } = auth;

    const db = getDb();

    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");
    const scope = searchParams.get("scope"); // "all" | "read"
    const tab = searchParams.get("tab");

    // Every branch is scoped to the caller's own rows, so one student can never
    // clear another's notifications.
    const ownedByCaller = eq(notifications.userId, profile.id);

    if (id) {
      await db.delete(notifications).where(and(eq(notifications.id, id), ownedByCaller));
      return NextResponse.json({ success: true, deleted: "one" });
    }

    if (scope === "read") {
      await db.delete(notifications).where(and(ownedByCaller, eq(notifications.isRead, true)));
      return NextResponse.json({ success: true, deleted: "read" });
    }

    if (scope === "all") {
      const conditions = [ownedByCaller];

      // Clearing from a filtered tab only clears that tab, which is what the
      // visible list implies.
      const tabTypes = notificationTabTypes(tab);
      if (tabTypes) conditions.push(inArray(notifications.type, tabTypes));

      await db.delete(notifications).where(and(...conditions));
      return NextResponse.json({ success: true, deleted: "all" });
    }

    return NextResponse.json({ error: "Provide an `id`, or `scope=all` / `scope=read`" }, { status: 400 });
  } catch (error) {
    console.error("DELETE /api/notifications error:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

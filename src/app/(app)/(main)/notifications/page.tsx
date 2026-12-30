import { HIDDEN_ACTOR, maskNotificationActor } from "@/lib/notifications/notification-anonymity";
import { and, desc, eq, sql } from "drizzle-orm";
import { redirect } from "next/navigation";
import { getDb } from "@/server/db";
import { notifications, userProfiles } from "@/server/db/schema";
import { hexclaveServerApp } from "@/server/auth/hexclave";
import { privateMetadata } from "@/lib/seo";
import { NotificationsClient } from "@/features/notifications/components/notifications-client";

export const dynamic = "force-dynamic";

export const metadata = privateMetadata("Notifications");

export default async function NotificationsPage() {
  const user = await hexclaveServerApp.getUser();
  if (!user) redirect("/sign-in");

  const db = getDb();
  const profile = await db.query.userProfiles.findFirst({
    where: eq(userProfiles.userId, user.id),
  });

  if (!profile) redirect("/onboarding");

  let sanitized: any[] = [];
  let unreadCount = 0;

  try {
    // Initial server-side query
    const rawList = await db.query.notifications.findMany({
      where: eq(notifications.userId, profile.id),
      orderBy: [desc(notifications.createdAt)],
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
      limit: 50,
    });

    // Hide the actor (object and raw actorId) for secret crushes and anonymous comments, replies and mentions.
    sanitized = rawList.map((n) => maskNotificationActor(n, { ...HIDDEN_ACTOR, username: "secret_crush" }));

    // Calculate unread count
    const [unreadRow] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(notifications)
      .where(and(eq(notifications.userId, profile.id), eq(notifications.isRead, false)));

    unreadCount = unreadRow?.count || 0;
  } catch (error) {
    console.error("NotificationsPage server query error:", error);
  }

  return <NotificationsClient initialNotifications={sanitized} initialUnreadCount={unreadCount} />;
}

import { redirect } from "next/navigation";
import { getDb } from "@/server/db";
import { hexclaveServerApp } from "@/server/auth/hexclave";
import { privateMetadata } from "@/lib/seo";
import { EventsDashboardClient } from "@/features/events/components/events-dashboard-client";

export const metadata = privateMetadata("Your events");

export default async function EventsDashboardPage() {
  const user = await hexclaveServerApp.getUser();
  if (!user) {
    redirect("/sign-in?returnTo=/events/dashboard");
  }

  const db = getDb();
  const profile = await db.query.userProfiles.findFirst({
    where: (table, { eq }) => eq(table.userId, user.id),
    with: {
      institution: true,
    },
  });

  if (!profile) {
    redirect("/onboarding");
  }

  return <EventsDashboardClient profile={profile} />;
}

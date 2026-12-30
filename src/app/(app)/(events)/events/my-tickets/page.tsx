import { redirect } from "next/navigation";
import { getDb } from "@/server/db";
import { hexclaveServerApp } from "@/server/auth/hexclave";
import { privateMetadata } from "@/lib/seo";
import { MyTicketsClient } from "@/features/events/components/my-tickets-client";

export const metadata = privateMetadata("My tickets");

export default async function MyTicketsPage() {
  const user = await hexclaveServerApp.getUser();
  if (!user) {
    redirect("/sign-in?returnTo=/events/my-tickets");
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

  return <MyTicketsClient profile={profile} />;
}

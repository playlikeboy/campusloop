import { and, desc, eq, inArray } from "drizzle-orm";
import { redirect } from "next/navigation";
import { getDb } from "@/server/db";
import { askMessages } from "@/server/db/schema";
import { ensureAskSettings } from "@/server/ask/server";
import { privateMetadata } from "@/lib/seo";
import { getCachedAuthUser, getCachedBareProfile } from "@/server/platform/server-cache";
import { AskInbox } from "@/features/ask/components/ask-inbox";

export const metadata = privateMetadata("Anonymous messages");
export const dynamic = "force-dynamic";

/** The owner's inbox for their /ask/<username> link. Opening it turns the link on. */
export default async function AskInboxPage({ searchParams }: { searchParams?: Promise<{ new?: string }> }) {
  const user = await getCachedAuthUser();
  if (!user) redirect("/join?returnTo=/ask/setup");
  const profile = await getCachedBareProfile(user.id);
  if (!profile) redirect("/onboarding?returnTo=/ask/setup");

  const settings = await ensureAskSettings(profile.id);
  const messages = await getDb()
    .select({
      id: askMessages.id,
      body: askMessages.body,
      promptId: askMessages.promptId,
      status: askMessages.status,
      answer: askMessages.answer,
      answerPostId: askMessages.answerPostId,
      createdAt: askMessages.createdAt,
    })
    .from(askMessages)
    .where(and(eq(askMessages.recipientId, profile.id), inArray(askMessages.status, ["RECEIVED", "ANSWERED"])))
    .orderBy(desc(askMessages.createdAt))
    .limit(100);

  const isNew = (await searchParams)?.new === "1";

  return (
    <AskInbox
      username={profile.username}
      displayName={profile.displayName}
      enabled={settings.enabled}
      promptId={settings.promptId}
      isNew={isNew}
      messages={messages.map((m) => ({ ...m, createdAt: m.createdAt.toISOString() }))}
    />
  );
}

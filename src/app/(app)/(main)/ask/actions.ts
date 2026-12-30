"use server";

import { and, eq, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { getDb } from "@/server/db";
import { askBlocks, askMessages, askSettings, posts, reports } from "@/server/db/schema";
import { ASK_ANSWER_MAX, isAskPromptId, validateAskBody } from "@/lib/ask/rules";
import { ensureAskSettings } from "@/server/ask/server";
import { runSafetyCheck } from "@/server/moderation/rules";
import { getCachedAuthUser, getCachedBareProfile } from "@/server/platform/server-cache";
import { checkProfileAccess } from "@/server/auth/user-sanctions";

type Result = { ok: true } | { ok: false; error: string };

async function owner() {
  const user = await getCachedAuthUser();
  if (!user) return null;
  const profile = await getCachedBareProfile(user.id);
  if (!profile?.onboardingCompleted) return null;
  return (await checkProfileAccess(profile)).ok ? profile : null;
}

/** The message, only when it belongs to the signed-in student. */
async function ownMessage(profileId: string, id: string) {
  if (typeof id !== "string" || id.length > 64) return null;
  return getDb().query.askMessages.findFirst({
    where: and(eq(askMessages.id, id), eq(askMessages.recipientId, profileId)),
  });
}

export async function updateAskSettings(input: { enabled?: boolean; promptId?: string }): Promise<Result> {
  const profile = await owner();
  if (!profile) return { ok: false, error: "Sign in again." };
  await ensureAskSettings(profile.id);
  const patch: { enabled?: boolean; promptId?: string } = {};
  if (typeof input.enabled === "boolean") patch.enabled = input.enabled;
  if (input.promptId !== undefined) {
    if (!isAskPromptId(input.promptId)) return { ok: false, error: "Pick one of the prompts." };
    patch.promptId = input.promptId;
  }
  if (Object.keys(patch).length > 0) {
    await getDb().update(askSettings).set(patch).where(eq(askSettings.profileId, profile.id));
  }
  revalidatePath("/ask");
  return { ok: true };
}

export async function answerAskMessage(id: string, rawAnswer: string): Promise<Result> {
  const profile = await owner();
  if (!profile) return { ok: false, error: "Sign in again." };
  const message = await ownMessage(profile.id, id);
  if (!message || message.status === "REPORTED") return { ok: false, error: "This message is gone." };

  const valid = validateAskBody(rawAnswer, ASK_ANSWER_MAX);
  if (!valid.ok) return { ok: false, error: valid.error.replace("a message", "a reply") };
  const safety = runSafetyCheck({ body: valid.body });
  if (safety.blocked) return { ok: false, error: safety.messages.join(" ") };

  await getDb()
    .update(askMessages)
    .set({ answer: valid.body, answeredAt: new Date(), status: "ANSWERED" })
    .where(eq(askMessages.id, message.id));
  revalidatePath("/ask");
  return { ok: true };
}

/** Links the feed post the owner made from an answer. The post must be theirs. */
export async function attachAnswerPost(id: string, postId: string): Promise<Result> {
  const profile = await owner();
  if (!profile) return { ok: false, error: "Sign in again." };
  const message = await ownMessage(profile.id, id);
  if (!message) return { ok: false, error: "This message is gone." };
  const post = await getDb().query.posts.findFirst({
    where: and(eq(posts.id, postId), eq(posts.authorId, profile.id)),
    columns: { id: true },
  });
  if (!post) return { ok: false, error: "Post not found." };
  await getDb().update(askMessages).set({ answerPostId: post.id }).where(eq(askMessages.id, message.id));
  return { ok: true };
}

export async function hideAskMessage(id: string): Promise<Result> {
  const profile = await owner();
  if (!profile) return { ok: false, error: "Sign in again." };
  const message = await ownMessage(profile.id, id);
  if (!message) return { ok: false, error: "This message is gone." };
  if (message.status !== "REPORTED") {
    await getDb().update(askMessages).set({ status: "HIDDEN" }).where(eq(askMessages.id, message.id));
  }
  revalidatePath("/ask");
  return { ok: true };
}

/** Hides the message and sends it to the admin reports queue. */
export async function reportAskMessage(id: string, reason: string): Promise<Result> {
  const profile = await owner();
  if (!profile) return { ok: false, error: "Sign in again." };
  const message = await ownMessage(profile.id, id);
  if (!message) return { ok: false, error: "This message is gone." };
  const db = getDb();
  await db.update(askMessages).set({ status: "REPORTED" }).where(eq(askMessages.id, message.id));
  await db.insert(reports).values({
    reporterId: profile.id,
    targetType: "ASK_MESSAGE",
    targetId: message.id,
    reason: (reason || "Abusive anonymous message").slice(0, 200),
  });
  revalidatePath("/ask");
  return { ok: true };
}

/** Stops whoever sent this message from sending more, and hides what they already sent. */
export async function blockAskSender(id: string): Promise<Result> {
  const profile = await owner();
  if (!profile) return { ok: false, error: "Sign in again." };
  const message = await ownMessage(profile.id, id);
  if (!message) return { ok: false, error: "This message is gone." };
  const db = getDb();
  await db.insert(askBlocks).values({ recipientId: profile.id, senderHash: message.senderHash }).onConflictDoNothing();
  await db
    .update(askMessages)
    .set({ status: "HIDDEN" })
    .where(
      and(
        eq(askMessages.recipientId, profile.id),
        eq(askMessages.senderHash, message.senderHash),
        inArray(askMessages.status, ["RECEIVED", "ANSWERED"])
      )
    );
  revalidatePath("/ask");
  return { ok: true };
}

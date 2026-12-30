"use server";

import { deleteNotificationsForPost } from "@/server/notifications/notifications";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { getDb } from "@/server/db";
import { comments, pollOptions, pollVotes, posts, userProfiles, votes } from "@/server/db/schema";
import { hexclaveServerApp } from "@/server/auth/hexclave";
import { ARCHIVE_REFUSED, toggledArchiveStatus } from "@/server/posts/post-rules";
import { postPointsHolder, reversePostPoints } from "@/server/social/social-points";
import { assertNotSanctioned } from "@/server/auth/user-sanctions";

export async function deletePost(postId: string) {
  const user = await hexclaveServerApp.getUser();
  if (!user) throw new Error("Not authenticated");

  const db = getDb();
  const profile = await db.query.userProfiles.findFirst({
    where: eq(userProfiles.userId, user.id),
  });

  if (!profile) throw new Error("Profile not found");
  await assertNotSanctioned(profile);

  const post = await db.query.posts.findFirst({
    where: eq(posts.id, postId),
  });

  if (!post) throw new Error("Post not found");

  const isAuthor = post.authorId === profile.id;
  const isAdmin = profile.role === "ADMIN";

  if (!isAuthor && !isAdmin) {
    throw new Error("You can only delete your own posts");
  }

  // Delete dependent rows and post record
  await db
    .delete(votes)
    .where(eq(votes.postId, postId))
    .catch(() => {});
  await db
    .delete(comments)
    .where(eq(comments.postId, postId))
    .catch(() => {});
  await db
    .delete(pollVotes)
    .where(eq(pollVotes.postId, postId))
    .catch(() => {});
  await db
    .delete(pollOptions)
    .where(eq(pollOptions.postId, postId))
    .catch(() => {});
  const removed = await db.delete(posts).where(eq(posts.id, postId)).returning({ id: posts.id });

  // Take back the post's points (author and community) once, only if this call
  // removed a post that had not already been soft-deleted.
  if (removed.length > 0) await deleteNotificationsForPost(postId);
  if (removed.length > 0 && post.status !== "DELETED") {
    try {
      await reversePostPoints(
        post,
        postPointsHolder(post, { id: profile.id, isStaff: isAdmin && !isAuthor, isOwner: isAuthor })
      );
    } catch (err) {
      console.warn("Post points reversal failed:", err);
    }
  }

  revalidatePath("/feeds");
  revalidatePath("/profile");
  revalidatePath(`/@${profile.username}`);

  return { success: true };
}

export async function archivePost(postId: string) {
  const user = await hexclaveServerApp.getUser();
  if (!user) throw new Error("Not authenticated");

  const db = getDb();
  const profile = await db.query.userProfiles.findFirst({
    where: eq(userProfiles.userId, user.id),
  });

  if (!profile) throw new Error("Profile not found");
  await assertNotSanctioned(profile);

  const post = await db.query.posts.findFirst({
    where: eq(posts.id, postId),
  });

  if (!post) throw new Error("Post not found");

  const isAuthor = post.authorId === profile.id;
  const isAdmin = profile.role === "ADMIN";

  if (!isAuthor && !isAdmin) {
    throw new Error("You can only archive your own posts");
  }

  const newStatus = toggledArchiveStatus(post.status);
  if (!newStatus) throw new Error(ARCHIVE_REFUSED);

  await db.update(posts).set({ status: newStatus }).where(eq(posts.id, postId));

  revalidatePath("/feeds");
  revalidatePath("/profile");
  revalidatePath(`/@${profile.username}`);

  return { success: true, isArchived: newStatus === "ARCHIVED", newStatus };
}

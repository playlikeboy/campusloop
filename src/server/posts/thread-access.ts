/**
 * Who may read what stands below a post: comments, replies and the list of likes.
 * Every route that answers one of them asks here first, so a post that is hidden,
 * held, deleted or in a private community keeps its whole thread to itself.
 */
import { eq } from "drizzle-orm";
import type { getDb } from "@/server/db";
import { posts, userProfiles } from "@/server/db/schema";
import { getCachedAuthUser } from "@/server/platform/server-cache";
import { canSeePostThread, isStaffRole } from "@/server/posts/post-rules";
import { viewerCanReadPost } from "@/server/posts/post-visibility";

type Db = ReturnType<typeof getDb>;

export interface ThreadViewer {
  id: string;
  role: string | null;
}

/** The signed-in reader of a thread. Null for guests: threads of public posts are open to them. */
export async function getThreadViewer(db: Db): Promise<ThreadViewer | null> {
  try {
    const user = await getCachedAuthUser();
    if (!user) return null;
    const profile = await db.query.userProfiles.findFirst({
      where: eq(userProfiles.userId, user.id),
      columns: { id: true, role: true },
    });
    return profile ? { id: profile.id, role: profile.role } : null;
  } catch {
    return null;
  }
}

/**
 * True when the viewer may read the comments, replies and likes of this post. Ids of reels
 * come through the same routes: an id that belongs to no post passes.
 */
export async function canReadThread(db: Db, postId: string, viewer: ThreadViewer | null): Promise<boolean> {
  const post = await db.query.posts.findFirst({
    where: eq(posts.id, postId),
    columns: { communityId: true, status: true, authorId: true },
  });
  if (!post) return true;
  if (!canSeePostThread(post, viewer)) return false;
  return isStaffRole(viewer?.role) || viewerCanReadPost(db, post, viewer?.id);
}

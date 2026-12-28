/**
 * Which comment permalink pages (/post/<id>/comment/<commentId>) search engines may index.
 * One rule, shared by the page metadata, its JSON-LD and /sitemaps/comments.xml.
 */

/** A comment shorter than this ("nice", "+1") is not a search result anyone wants. */
export const INDEXABLE_COMMENT_MIN_CHARS = 80;

type CommentLike = { body: string; isAnonymous: boolean; status: string };
type PostLike = {
  body: string;
  isAnonymous: boolean;
  isSeeded?: boolean | null;
  type: string;
  status: string;
  communityId?: string | null;
  scope: string;
};

/**
 * True when both the comment and its post are public, named and substantial.
 * Community posts are left out: their visibility needs a database check, and the
 * page itself decides whether the viewer may read them.
 */
export function isCommentIndexable(comment: CommentLike, post: PostLike | null | undefined): boolean {
  if (!post) return false;
  return (
    comment.status === "PUBLISHED" &&
    !comment.isAnonymous &&
    comment.body.trim().length >= INDEXABLE_COMMENT_MIN_CHARS &&
    post.status === "PUBLISHED" &&
    !post.isAnonymous &&
    !post.isSeeded &&
    !post.communityId &&
    // Shared with one college only.
    post.scope !== "CAMPUS" &&
    post.type !== "CONFESSION" &&
    post.type !== "ANONYMOUS"
  );
}

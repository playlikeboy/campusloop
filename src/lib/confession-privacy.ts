/**
 * Confessions promise "Your name is never shown here". That promise has to hold
 * for every row typed CONFESSION, not only rows written with `isAnonymous`:
 * a repost of a confession copies the type but is stored with the reposter's
 * name, and older or imported rows can carry a named author too.
 *
 * These helpers run on the server before rows reach JSON or client components,
 * so the author's identity is never sent, not just hidden in the UI.
 */

type PrivacyCarrier = {
  isAnonymous?: boolean | null;
  type?: string | null;
};

/** True when a post is a confession, so its author must never be shown. */
export function isConfession(row: { type?: string | null } | null | undefined): boolean {
  return row?.type === "CONFESSION";
}

/** True when a post's author must be hidden: anonymous posts and every confession. */
export function hidesAuthor(row: PrivacyCarrier | null | undefined): boolean {
  return Boolean(row?.isAnonymous) || isConfession(row);
}

type AuthorFields = {
  isAnonymous: boolean;
  author?: unknown;
  authorId?: string | null;
  pseudonym?: string | null;
  socialContext?: unknown;
  type?: string | null;
};

/**
 * Returns a copy with author identity removed when `hidesAuthor` says so.
 * Confessions also lose the pseudonym: it is a stable per-person handle, so
 * showing it would let readers link one person's confessions together.
 */
export function stripHiddenAuthor<T extends AuthorFields>(row: T): T {
  if (!hidesAuthor(row)) return row;
  const safe: T = { ...row, isAnonymous: true, author: null };
  if ("authorId" in safe) safe.authorId = null;
  if ("socialContext" in safe) safe.socialContext = null;
  if (isConfession(row) && "pseudonym" in safe) safe.pseudonym = null;
  return safe;
}

/**
 * True when a notification about a comment must not name the commenter.
 * Anonymous comments always hide their author. On a confession, a comment by
 * the confession's own author hides them too: "X replied to your comment" on a
 * confession thread would tell the recipient who wrote the confession.
 */
export function hidesCommentActor({
  post,
  commenterId,
  postAuthorId,
  commentIsAnonymous,
}: {
  post: { type?: string | null } | null | undefined;
  commenterId: string;
  /** The post's real author, already unsealed from the vault when anonymous. */
  postAuthorId: string | null | undefined;
  commentIsAnonymous: boolean;
}): boolean {
  if (commentIsAnonymous) return true;
  return isConfession(post) && Boolean(postAuthorId) && postAuthorId === commenterId;
}

/**
 * Author fields for a post leaving through an API or tool that builds its own
 * shape (MCP tools, digests). Hidden posts carry no author; confessions also
 * drop the stable pseudonym, which would link one person's confessions.
 */
export function publicAuthorFields<A>(post: {
  isAnonymous: boolean;
  type?: string | null;
  pseudonym?: string | null;
  author?: A | null;
}): { isAnonymous: boolean; pseudonym: string | null; author: A | null } {
  if (!hidesAuthor(post)) return { isAnonymous: false, pseudonym: null, author: post.author ?? null };
  return {
    isAnonymous: true,
    pseudonym: isConfession(post) ? "Anonymous" : post.pseudonym || "Anonymous",
    author: null,
  };
}

/** One-line author label for a post: its pseudonym or "Anonymous" when hidden, else the display name. */
export function publicAuthorLabel(
  post: { isAnonymous: boolean; type?: string | null; pseudonym?: string | null; author?: { displayName?: string | null } | null },
  fallback = "Student"
): string {
  const fields = publicAuthorFields(post);
  if (fields.isAnonymous) return fields.pseudonym || "Anonymous";
  return post.author?.displayName || fallback;
}

/**
 * Comment author label under a post. On a confession no commenter is named:
 * a named reply could be the confessor answering their own post.
 */
export function publicCommentAuthorLabel(
  post: { type?: string | null },
  comment: { isAnonymous: boolean; pseudonym?: string | null; author?: { displayName?: string | null } | null },
  fallback = "Student"
): string {
  if (isConfession(post)) return "Anonymous";
  if (comment.isAnonymous) return comment.pseudonym || "Anonymous";
  return comment.author?.displayName || fallback;
}

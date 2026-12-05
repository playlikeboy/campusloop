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

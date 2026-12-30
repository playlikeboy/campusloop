/**
 * Pure rules shared by the post, comment and story routes. No database access,
 * so each rule is unit-tested on its own (post-rules.test.ts).
 */

export const POST_SCOPES = ["CAMPUS", "STATE", "INDIA", "GLOBAL"] as const;
export type PostScope = (typeof POST_SCOPES)[number];

export function isPostScope(value: unknown): value is PostScope {
  return typeof value === "string" && (POST_SCOPES as readonly string[]).includes(value);
}

type Viewer = { id: string; role?: string | null } | null | undefined;

export function isStaffRole(role: string | null | undefined): boolean {
  return role === "ADMIN" || role === "MODERATOR";
}

/**
 * Status after an author edits a post. An edit never republishes a post that
 * moderation hid, held or archived; the safety check can only escalate a live
 * post into review.
 */
export function editedPostStatus(current: string, safetyStatus: string): string {
  if (current === "PUBLISHED" && safetyStatus === "PENDING_REVIEW") return "PENDING_REVIEW";
  return current;
}

/**
 * The archive button: a live post goes to the archive and an archived post goes
 * live again. Null for a post that is waiting for review, hidden or deleted:
 * archiving it and taking it back out would publish it past the moderators.
 */
export function toggledArchiveStatus(current: string): "ARCHIVED" | "PUBLISHED" | null {
  if (current === "PUBLISHED") return "ARCHIVED";
  if (current === "ARCHIVED") return "PUBLISHED";
  return null;
}

export const ARCHIVE_REFUSED = "Only a live post can be archived. This one is waiting for a moderator, hidden or deleted.";

/** Why an edit is refused (status code + message), or null when it may go ahead. */
export function postEditRefusal(
  status: string,
  viewer: Viewer
): { status: 400 | 403; error: string } | null {
  if (status === "DELETED") return { status: 400, error: "Cannot edit a deleted post" };
  if (status === "HIDDEN" && !isStaffRole(viewer?.role)) {
    return { status: 403, error: "This post was hidden by moderators and can't be edited." };
  }
  return null;
}

/**
 * Whether a viewer may see a post's thread (comments, replies): live posts for
 * everyone, held or hidden posts only for their author and staff, deleted never.
 */
export function canSeePostThread(post: { status: string; authorId: string | null }, viewer: Viewer): boolean {
  if (post.status === "DELETED") return false;
  if (post.status === "PUBLISHED") return true;
  if (!viewer) return false;
  return isStaffRole(viewer.role) || (post.authorId !== null && post.authorId === viewer.id);
}

/** Owner or staff may delete a comment or story. */
export function canDeleteOwnContent(ownerId: string | null | undefined, viewer: Viewer): boolean {
  if (!viewer) return false;
  return isStaffRole(viewer.role) || (Boolean(ownerId) && ownerId === viewer.id);
}

/**
 * Media a student may attach (comment images, story photos): only files our
 * uploader produced. That is ImgBB (https://i.ibb.co/...) and our own R2 file
 * route (/api/files/r2/..., relative or on campusloop.space). Same list as
 * `isAllowedImageUrl` in src/lib/play/server/context.ts.
 */
const R2_PATH = /^\/api\/files\/r2\/[\w./-]+$/;
const OWN_HOSTS = new Set(["campusloop.space", "www.campusloop.space"]);

export function isAllowedUploadUrl(url: unknown): url is string {
  if (typeof url !== "string" || url.length === 0 || url.length > 500) return false;
  if (R2_PATH.test(url)) return !url.includes("..");
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:" || parsed.username || parsed.password || parsed.port) return false;
  if (parsed.hostname === "i.ibb.co") return true;
  return OWN_HOSTS.has(parsed.hostname) && R2_PATH.test(parsed.pathname) && !parsed.pathname.includes("..");
}

/**
 * A reply's `replyToUserId` must be the named author of the comment it answers.
 * Empty is fine; anything else (no parent, an anonymous parent, someone else)
 * would let a reply ping an arbitrary student.
 */
export function replyToUserIdIsValid(
  replyToUserId: unknown,
  parent: { authorId: string | null; isAnonymous?: boolean | null } | null | undefined
): boolean {
  if (replyToUserId === undefined || replyToUserId === null || replyToUserId === "") return true;
  if (typeof replyToUserId !== "string" || !parent || parent.isAnonymous || !parent.authorId) return false;
  return parent.authorId === replyToUserId;
}

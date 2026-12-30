import "server-only";

import { and, desc, eq, gte, ne } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/server/db";
import { comments, posts } from "@/server/db/schema";
import {
  isUnreviewableSpam,
  judgeMemberContent,
  needsSpamCheck,
  type RecentContent,
  type SpamVerdict,
} from "./link-spam";
import { isVerifiedStudent, type TrustSubject } from "@/lib/account/trust";

/**
 * Server half of src/server/moderation/link-spam.ts. Every place an unverified
 * member can publish text goes through one of the two functions below.
 */

interface SpamSubject extends TrustSubject {
  id: string;
}

const LOOKBACK_MS = 30 * 86_400_000;
/** More than any student writes in a month, and enough to see a pattern. */
const RECENT_LIMIT = 60;

const ALLOW: SpamVerdict = { action: "allow" };

function isExempt(profile: SpamSubject): boolean {
  return isVerifiedStudent(profile) || profile.role === "MODERATOR";
}

async function loadRecentContent(profileId: string, excludePostId?: string): Promise<RecentContent[]> {
  const db = getDb();
  const since = new Date(Date.now() - LOOKBACK_MS);
  const [recentPosts, recentComments] = await Promise.all([
    db
      .select({
        title: posts.title,
        body: posts.body,
        status: posts.status,
        createdAt: posts.createdAt,
        repostOfId: posts.repostOfId,
        repostComment: posts.repostComment,
      })
      .from(posts)
      .where(
        and(
          eq(posts.authorId, profileId),
          gte(posts.createdAt, since),
          excludePostId ? ne(posts.id, excludePostId) : undefined
        )
      )
      .orderBy(desc(posts.createdAt))
      .limit(RECENT_LIMIT),
    db
      .select({ body: comments.body, status: comments.status, createdAt: comments.createdAt })
      .from(comments)
      .where(and(eq(comments.authorId, profileId), gte(comments.createdAt, since)))
      .orderBy(desc(comments.createdAt))
      .limit(RECENT_LIMIT),
  ]);
  return [
    ...recentPosts.map((p) => ({
      kind: "post" as const,
      // A repost copies someone else's text; only the words added to it are this member's.
      text: p.repostOfId ? (p.repostComment ?? "") : `${p.title ?? ""}\n${p.body}`,
      status: p.status,
      createdAt: p.createdAt,
    })),
    ...recentComments.map((c) => ({ kind: "comment" as const, text: c.body, status: c.status, createdAt: c.createdAt })),
  ];
}

/**
 * Checks a new post, a comment, or an edited post. Verified students and staff
 * always pass. A comment or edit with no link and no scam wording passes
 * without a query. An edited post is not counted against itself.
 *
 * If the database can't be read, the text is judged on its own: scam wording
 * and flagged sites still wait, and an ordinary post still goes out.
 */
export async function checkMemberSpam(
  profile: SpamSubject,
  text: string,
  kind: "post" | "comment" | "edit",
  editedPostId?: string
): Promise<SpamVerdict> {
  if (isExempt(profile)) return ALLOW;
  if (kind !== "post" && !needsSpamCheck(text)) return ALLOW;
  let recent: RecentContent[] = [];
  try {
    recent = await loadRecentContent(profile.id, editedPostId);
  } catch (error) {
    console.error("[spam] could not load recent content:", error);
  }
  return judgeMemberContent(text, recent);
}

export const LOOKS_LIKE_ADVERT =
  "This looks like an advert, so an unverified account can't post it. Remove links to other sites and sales wording, or verify with your college email.";

/** May this member not publish this text where nobody can review it first? */
export function isMemberAdvert(profile: SpamSubject, ...texts: Array<string | null | undefined>): boolean {
  return !isExempt(profile) && isUnreviewableSpam(texts.filter(Boolean).join("\n"));
}

function advertResponse(message: string = LOOKS_LIKE_ADVERT): NextResponse {
  return NextResponse.json({ error: message, code: "LOOKS_LIKE_ADVERT" }, { status: 403 });
}

/**
 * For places with no review queue: articles, article and reel comments, study
 * material comments, course questions and reviews. Returns the refusal, or null.
 */
export function refuseMemberLink(profile: SpamSubject, ...texts: Array<string | null | undefined>): NextResponse | null {
  return isMemberAdvert(profile, ...texts) ? advertResponse() : null;
}

/**
 * Post comments. A comment that would need review is refused instead of held:
 * the writer learns why at once, and moderators get no queue of adverts.
 * An anonymous comment has no author id to count links by, so it gets none.
 */
export async function refuseSpamComment(
  profile: SpamSubject,
  text: string,
  anonymous = false
): Promise<NextResponse | null> {
  if (anonymous) return refuseMemberLink(profile, text);
  const verdict = await checkMemberSpam(profile, text, "comment");
  if (verdict.action === "allow") return null;
  return advertResponse(verdict.action === "refuse" ? verdict.message : LOOKS_LIKE_ADVERT);
}

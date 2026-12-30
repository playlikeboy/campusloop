import "server-only";

import type { posts } from "@/db/schema";
import { SPAM_REASON_LABEL, SPAM_RISK_SCORE } from "@/lib/moderation/link-spam";
import { checkMemberSpam, isMemberAdvert } from "@/lib/moderation/member-spam";
import type { TrustSubject } from "@/lib/trust";
import { shouldHoldMemberPost } from "@/lib/trust-server";

type PostStatus = typeof posts.$inferSelect.status;

export type PostDecision =
  | {
      ok: true;
      status: PostStatus;
      riskScore: number;
      /** Why the spam check held it, in words for a moderator. Null otherwise. */
      heldFor: string | null;
    }
  | { ok: false; message: string };

interface PostCandidate {
  /** Title and body together. */
  text: string;
  /** Result of runSafetyCheck, already known not to be blocked. */
  safety: { status: PostStatus; riskScore: number };
  anonymous: boolean;
}

function held(riskScore: number, heldFor: string): PostDecision {
  return { ok: true, status: "PENDING_REVIEW", riskScore: Math.max(riskScore, SPAM_RISK_SCORE), heldFor };
}

/**
 * The same question for an edit, so a clean post can't be turned into an advert.
 * The caller keeps an earlier moderator decision (editedPostStatus).
 */
export async function decideEditedPost(
  profile: TrustSubject & { id: string },
  { text, safety, anonymous, postId }: PostCandidate & { postId: string }
): Promise<PostDecision> {
  if (anonymous && isMemberAdvert(profile, text)) return held(safety.riskScore, "outside link in an anonymous post");
  const spam = await checkMemberSpam(profile, text, "edit", postId);
  if (spam.action === "refuse") return { ok: false, message: spam.message };
  if (spam.action === "hold") return held(safety.riskScore, SPAM_REASON_LABEL[spam.reason]);
  return { ok: true, status: safety.status, riskScore: safety.riskScore, heldFor: null };
}

/**
 * The one decision on whether a new post goes live or waits for a moderator.
 * Used by the website, the mobile app and the MCP tools, so no door is easier
 * than another.
 */
export async function decidePostStatus(
  profile: TrustSubject & { id: string },
  { text, safety, anonymous }: PostCandidate
): Promise<PostDecision> {
  // An anonymous post has no author id to count links by, so one outside link is enough to hold it.
  if (anonymous && isMemberAdvert(profile, text)) return held(safety.riskScore, "outside link in an anonymous post");

  const spam = await checkMemberSpam(profile, text, "post");
  if (spam.action === "refuse") return { ok: false, message: spam.message };
  if (spam.action === "hold") return held(safety.riskScore, SPAM_REASON_LABEL[spam.reason]);

  // Only when an admin limited this member, or turned on first-post review on
  // /admin/access (off by default). A post the safety filter held stays held either way.
  const firstPost = !anonymous && safety.status === "PUBLISHED" && (await shouldHoldMemberPost(profile));
  return {
    ok: true,
    status: firstPost ? "PENDING_REVIEW" : safety.status,
    riskScore: safety.riskScore,
    heldFor: null,
  };
}

import "server-only";

import { and, eq, gte, lte, sql } from "drizzle-orm";
import { getDb } from "@/server/db";
import { aiBuddyActions, comments, communities, posts, userProfiles } from "@/server/db/schema";
import { runInBackground } from "@/server/platform/background";
import { alertSafetyFlag } from "./alerts";
import { askLoopy, describeAttempts } from "./ask";
import { LIMITS } from "@/lib/ai-buddy/config";
import { buildMemberContext } from "./context";
import { ensureDirectConversation, flagPostForModerators, postBuddyComment, sendBuddyMessage } from "./deliver";
import { decideFirstPostComment } from "./eligibility";
import { buildFeatures } from "./request";
import { HELPLINE_LINE } from "./safety";
import { isBehaviourOn, isPersonaOn, istDayStart } from "./settings";
import { countActions, getBuddyProfile, getBuddySettings, hasAction, logAction } from "./store";

const SAFETY_DM = `Hey, I'm Loopy, CampusLoop's AI. I saw your post and wanted to check in. You don't have to go through this alone. ${HELPLINE_LINE} You can also talk to someone you trust today.`;

/**
 * Members' first posts that nobody has commented on after a 20-40 min wait
 * get one short comment from Loopy. Self-harm signals never get a public
 * comment: the post goes to the moderators and the author gets a private DM
 * with helplines.
 */
export async function sweepFirstPosts({ now = new Date(), dryRun = false, max = 3 } = {}) {
  const planned: { postId: string; decision: string }[] = [];
  const settings = await getBuddySettings({ fresh: true });
  if (!isBehaviourOn(settings, "firstPosts") || !isPersonaOn(settings, "loopy")) return { commented: 0, planned };
  const buddy = await getBuddyProfile();
  if (!buddy) return { commented: 0, planned };

  const db = getDb();
  const newest = new Date(now.getTime() - LIMITS.commentDelayMinMinutes * 60_000);
  const oldest = new Date(now.getTime() - LIMITS.commentMaxAgeHours * 60 * 60_000);
  const rows = await db
    .select({
      post: posts,
      author: userProfiles,
      communityPrivacy: communities.privacy,
      commentCount: sql<number>`(select count(*)::int from ${comments} c where c.post_id = ${posts.id} and c.status <> 'DELETED')`,
      priorPosts: sql<number>`(select count(*)::int from ${posts} p2 where p2.author_id = ${posts.authorId} and p2.created_at < ${posts.createdAt})`,
    })
    .from(posts)
    .leftJoin(userProfiles, eq(userProfiles.id, posts.authorId))
    .leftJoin(communities, eq(communities.id, posts.communityId))
    .where(
      and(
        eq(posts.status, "PUBLISHED"),
        eq(posts.isSeeded, false),
        gte(posts.createdAt, oldest),
        lte(posts.createdAt, newest),
        sql`(${posts.authorId} is null or ${userProfiles.isAi} = false)`,
        sql`not exists (select 1 from ${aiBuddyActions} a where a.ref_id = ${posts.id} and a.kind in ('POST_COMMENT', 'SAFETY_DM') and a.status = 'DONE')`
      )
    )
    .orderBy(posts.createdAt)
    .limit(40);

  const aiCommentsToday = await countActions({ kind: "POST_COMMENT", since: istDayStart(now) });
  let commented = 0;
  for (const row of rows) {
    if (commented >= max) break;
    if (row.communityPrivacy && row.communityPrivacy !== "PUBLIC") continue;
    const decision = decideFirstPostComment({
      post: row.post,
      author: row.author,
      priorPostCount: row.priorPosts,
      commentCount: row.commentCount,
      alreadyActed: false,
      aiCommentsToday: aiCommentsToday + commented,
      now,
    });
    planned.push({ postId: row.post.id, decision: decision.action === "skip" ? `skip: ${decision.reason}` : decision.action });
    if (dryRun) continue;

    if (decision.action === "safety") {
      if (await hasAction({ kind: "SAFETY_DM", refId: row.post.id })) continue;
      await flagPostForModerators(row.post.id, buddy.id, "Possible self-harm signal (auto-flagged)");
      if (row.post.authorId && row.author && !row.post.isAnonymous) {
        const conversationId = await ensureDirectConversation(buddy.id, row.post.authorId);
        await sendBuddyMessage(conversationId, buddy.id, SAFETY_DM);
      }
      await logAction({
        kind: "SAFETY_DM",
        persona: "loopy",
        targetUserId: row.post.isAnonymous ? null : row.post.authorId,
        refId: row.post.id,
        refUrl: `/post/${row.post.id}`,
        inputPreview: "[hidden: safety]",
        outputPreview: row.post.isAnonymous ? "(anonymous: reported to moderators only)" : SAFETY_DM,
        detail: "SAFETY FLAG: reported to moderators, no public comment",
      });
      runInBackground(alertSafetyFlag("post", row.post.isAnonymous ? null : row.author?.username ?? null), "ai safety alert");
      continue;
    }
    if (decision.action !== "comment") continue;

    const context = row.author && !row.post.isAnonymous
      ? await buildMemberContext(row.author)
      : { features: buildFeatures().slice(0, 12) };
    const outcome = await askLoopy({
      mode: "post_comment",
      context,
      text: `${row.post.title ? `${row.post.title}\n` : ""}${row.post.body}`,
      maxChars: 400,
    });
    if (!outcome.ok || outcome.skip || outcome.safety) {
      if (!(outcome.ok === false && outcome.reason === "no_key")) {
        await logAction({
          kind: "POST_COMMENT",
          status: outcome.ok ? "SKIPPED" : "FAILED",
          persona: "loopy",
          threadId: row.post.id,
          refId: row.post.id,
          refUrl: `/post/${row.post.id}`,
          detail: outcome.ok ? (outcome.safety ? "safety flag: no public comment" : "model chose to skip") : describeAttempts(outcome),
          usage: outcome.usage,
          costUsd: outcome.costUsd,
        });
      }
      continue;
    }

    // Re-check right before posting: a human may have commented while the model ran.
    const [{ n }] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(comments)
      .where(and(eq(comments.postId, row.post.id), sql`${comments.status} <> 'DELETED'`));
    if (n > 0) continue;

    const commentId = await postBuddyComment({
      postId: row.post.id,
      postAuthorId: row.post.isAnonymous ? null : row.post.authorId,
      buddyId: buddy.id,
      body: outcome.reply,
    });
    await logAction({
      kind: "POST_COMMENT",
      persona: "loopy",
      targetUserId: row.post.isAnonymous ? null : row.post.authorId,
      threadId: row.post.id,
      chainId: `h:${row.post.id}`,
      refId: row.post.id,
      refUrl: `/post/${row.post.id}?c=${commentId}`,
      inputPreview: row.post.body,
      outputPreview: outcome.reply,
      detail: describeAttempts(outcome),
      usage: outcome.usage,
      costUsd: outcome.costUsd,
      provider: outcome.provider,
      model: outcome.model,
    });
    commented += 1;
  }
  return { commented, planned };
}

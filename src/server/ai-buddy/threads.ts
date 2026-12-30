import "server-only";

import { and, desc, eq, gte, inArray, isNotNull, or, sql } from "drizzle-orm";
import { getDb } from "@/server/db";
import { aiBuddyActions, comments, posts, type UserProfile, userProfiles } from "@/server/db/schema";
import { runInBackground } from "@/server/platform/background";
import { cleanNotificationSnippet, createNotification } from "@/server/notifications/notifications";
import { bumpPostStat } from "@/server/recommendations/engagement-stats";
import { alertBreaker } from "./alerts";
import { askLoopy, describeAttempts } from "./ask";
import { isAiProfile } from "@/lib/ai-buddy/config";
import { type ActionRow, decideReply, type Target } from "./limiter";
import { getPersona, PERSONAS, type PersonaId, systemPromptFor } from "./personas";
import { stableFraction } from "./pacing";
import { buildFeatures, firstName } from "./request";
import { isSelfHarm } from "./safety";
import { isBehaviourOn, isPersonaOn, istDayStart } from "./settings";
import { getAiProfiles, getBuddySettings, logAction, tripBreaker } from "./store";

/**
 * Thread replies, run from the cron only. AI-authored content never triggers
 * an AI handler directly: this sweep reads the action log, asks the limiter
 * (limiter.ts) and acts at most `maxActions` times per run.
 */

const LOOKBACK_MS = 48 * 60 * 60 * 1000;

type CommentRow = {
  id: string;
  postId: string;
  parentId: string | null;
  authorId: string | null;
  replyToUserId: string | null;
  body: string;
  isAnonymous: boolean;
  createdAt: Date;
};

export async function sweepThreadReplies({
  now = new Date(),
  dryRun = false,
  maxActions = 3,
}: { now?: Date; dryRun?: boolean; maxActions?: number } = {}) {
  const planned: { thread: string; target: string; persona: string; decision: string }[] = [];
  const settings = await getBuddySettings({ fresh: true });
  if (!isBehaviourOn(settings, "threadReplies")) return { acted: 0, planned };

  const db = getDb();
  const profiles = await getAiProfiles();
  if (!profiles.size) return { acted: 0, planned };
  const byProfileId = new Map<string, UserProfile>();
  for (const p of profiles.values()) byProfileId.set(p.id, p);
  const aiIds = [...byProfileId.keys()];

  const since = new Date(now.getTime() - LOOKBACK_MS);
  // Threads: posts by an AI persona, or posts Loopy commented on, in the last 48 h.
  const threadRows = await db
    .selectDistinct({ id: posts.id })
    .from(posts)
    .where(
      and(
        eq(posts.status, "PUBLISHED"),
        gte(posts.createdAt, since),
        or(
          inArray(posts.authorId, aiIds),
          sql`${posts.id} in (select ${aiBuddyActions.threadId} from ${aiBuddyActions} where ${aiBuddyActions.kind} = 'POST_COMMENT' and ${aiBuddyActions.createdAt} >= ${since})`
        )
      )
    )
    .orderBy(desc(posts.createdAt))
    .limit(40);
  if (!threadRows.length) return { acted: 0, planned };
  const threadIds = threadRows.map((r) => r.id);

  const dayStart = istDayStart(now);
  const earliest = new Date(Math.min(dayStart.getTime(), now.getTime() - 60 * 60 * 1000, since.getTime()));
  const actions: ActionRow[] = await db
    .select({
      kind: aiBuddyActions.kind,
      status: aiBuddyActions.status,
      persona: aiBuddyActions.persona,
      threadId: aiBuddyActions.threadId,
      chainId: aiBuddyActions.chainId,
      refId: aiBuddyActions.refId,
      depth: aiBuddyActions.depth,
      aiToAi: aiBuddyActions.aiToAi,
      createdAt: aiBuddyActions.createdAt,
    })
    .from(aiBuddyActions)
    .where(and(gte(aiBuddyActions.createdAt, earliest), isNotNull(aiBuddyActions.persona)));

  const postRows = await db.query.posts.findMany({
    where: inArray(posts.id, threadIds),
    columns: { id: true, authorId: true, title: true, body: true, createdAt: true, isAnonymous: true },
  });
  const commentRows: CommentRow[] = await db
    .select({
      id: comments.id,
      postId: comments.postId,
      parentId: comments.parentId,
      authorId: comments.authorId,
      replyToUserId: comments.replyToUserId,
      body: comments.body,
      isAnonymous: comments.isAnonymous,
      createdAt: comments.createdAt,
    })
    .from(comments)
    .where(and(inArray(comments.postId, threadIds), eq(comments.status, "PUBLISHED")))
    .orderBy(comments.createdAt);

  // Depth and chain of each AI-authored item, from the log.
  const aiMeta = new Map<string, { depth: number; chainId: string | null }>();
  for (const a of actions) {
    if (a.kind === "PERSONA_POST" && a.threadId) aiMeta.set(a.threadId, { depth: 0, chainId: a.chainId });
  }
  const loggedComment = await db
    .select({ url: aiBuddyActions.refUrl, depth: aiBuddyActions.depth, chainId: aiBuddyActions.chainId })
    .from(aiBuddyActions)
    .where(and(inArray(aiBuddyActions.threadId, threadIds), inArray(aiBuddyActions.kind, ["THREAD_REPLY", "POST_COMMENT"])));
  for (const r of loggedComment) {
    const cid = r.url?.match(/[?&]c=([\w-]+)/)?.[1];
    if (cid) aiMeta.set(cid, { depth: r.depth, chainId: r.chainId });
  }

  const authorIds = [...new Set([...postRows.map((p) => p.authorId), ...commentRows.map((c) => c.authorId)].filter(Boolean))] as string[];
  const authors = new Map(
    (
      await db
        .select({ id: userProfiles.id, username: userProfiles.username, displayName: userProfiles.displayName, isAi: userProfiles.isAi })
        .from(userProfiles)
        .where(inArray(userProfiles.id, authorIds.length ? authorIds : ["-"]))
    ).map((a) => [a.id, a])
  );

  let acted = 0;
  for (const post of postRows) {
    if (acted >= maxActions) break;
    const postAuthor = post.authorId ? authors.get(post.authorId) : undefined;
    const postAuthorPersona = postAuthor && isAiProfile(postAuthor) ? postAuthor.username : null;
    const threadComments = commentRows.filter((c) => c.postId === post.id);
    const humanCommented = threadComments.some((c) => {
      const a = c.authorId ? authors.get(c.authorId) : undefined;
      return !a || !isAiProfile(a);
    });

    // Candidate targets, newest first.
    const candidates: { target: Target; persona: PersonaId; text: string; by: string; authorProfileId: string | null; parentForReply: string | null }[] = [];

    for (const c of [...threadComments].reverse()) {
      const author = c.authorId ? authors.get(c.authorId) : undefined;
      const isAi = Boolean(author && isAiProfile(author));
      if (isAi) {
        if (humanCommented) continue;
        const meta = aiMeta.get(c.id) ?? { depth: 1, chainId: null };
        // The other side of the exchange: the post's persona if it isn't the commenter, else one picked by hash.
        const responder =
          postAuthorPersona && postAuthorPersona !== author?.username
            ? (postAuthorPersona as PersonaId)
            : pickPersona(c.id, author?.username ?? "");
        if (!responder) continue;
        candidates.push({
          target: {
            id: c.id,
            threadId: post.id,
            createdAt: c.createdAt,
            authorIsAi: true,
            authorPersona: author?.username ?? null,
            depth: meta.depth,
            chainId: meta.chainId,
            directedAt: null,
          },
          persona: responder,
          text: c.body,
          by: author?.displayName ?? "AI",
          authorProfileId: c.authorId,
          parentForReply: c.parentId ?? c.id,
        });
      } else {
        if (c.isAnonymous || !c.authorId) continue;
        if (isSelfHarm(c.body)) continue; // handled by people, never by a thread bot
        const repliedTo = c.replyToUserId ? byProfileId.get(c.replyToUserId) : undefined;
        const parent = c.parentId ? threadComments.find((x) => x.id === c.parentId) : undefined;
        const parentAi = parent?.authorId ? byProfileId.get(parent.authorId) : undefined;
        const directedAt = repliedTo?.username ?? (c.parentId ? parentAi?.username : postAuthorPersona) ?? null;
        if (!directedAt || !getPersona(directedAt)) continue;
        candidates.push({
          target: {
            id: c.id,
            threadId: post.id,
            createdAt: c.createdAt,
            authorIsAi: false,
            authorPersona: null,
            depth: 0,
            chainId: null,
            directedAt,
          },
          persona: directedAt as PersonaId,
          text: c.body,
          by: firstName(authors.get(c.authorId)?.displayName) ?? "someone",
          authorProfileId: c.authorId,
          parentForReply: c.parentId ?? c.id,
        });
      }
    }

    // The AI post itself can get one AI reply while no human is around.
    if (postAuthorPersona && !humanCommented && threadComments.length === 0) {
      const responder = pickPersona(post.id, postAuthorPersona);
      if (responder && stableFraction(`spark:${post.id}`) < 0.5) {
        const meta = aiMeta.get(post.id) ?? { depth: 0, chainId: `p:${post.id}` };
        candidates.push({
          target: {
            id: post.id,
            threadId: post.id,
            createdAt: post.createdAt,
            authorIsAi: true,
            authorPersona: postAuthorPersona,
            depth: meta.depth,
            chainId: meta.chainId ?? `p:${post.id}`,
            directedAt: null,
          },
          persona: responder,
          text: `${post.title ?? ""}\n${post.body}`.trim(),
          by: postAuthor?.displayName ?? "AI",
          authorProfileId: post.authorId,
          parentForReply: null,
        });
      }
    }

    for (const cand of candidates) {
      if (acted >= maxActions) break;
      if (!isPersonaOn(settings, cand.persona)) continue;
      const personaProfile = profiles.get(cand.persona);
      const persona = getPersona(cand.persona);
      if (!personaProfile || !persona) continue;

      const decision = decideReply({
        persona: cand.persona,
        target: cand.target,
        thread: { humanCommented },
        actions,
        breakerTripped: settings.breaker.tripped,
        now,
        dayStart,
      });
      planned.push({ thread: post.id, target: cand.target.id, persona: cand.persona, decision: decision.kind === "allow" ? "allow" : `${decision.kind}: ${decision.reason}` });

      if (decision.kind === "trip") {
        if (!dryRun && !settings.breaker.tripped) {
          await tripBreaker(decision.reason);
          runInBackground(alertBreaker(decision.reason), "ai breaker alert");
          settings.breaker = { tripped: true, reason: decision.reason, at: now.toISOString() };
        }
        continue;
      }
      if (decision.kind !== "allow" || dryRun) continue;

      const outcome = await askLoopy({
        mode: "thread_reply",
        system: systemPromptFor(persona),
        text: cand.text,
        context: {
          features: buildFeatures().slice(0, 12),
          thread: { post: `${post.title ?? ""} ${post.body}`.trim().slice(0, 800), by: postAuthor?.displayName ?? "a member", by_is_ai: Boolean(postAuthorPersona) },
          reply_to: { text: cand.text.slice(0, 500), by: cand.by, is_ai: cand.target.authorIsAi },
        },
      });
      if (!outcome.ok || outcome.skip) {
        await logAction({
          kind: "THREAD_REPLY",
          status: outcome.ok ? "SKIPPED" : "FAILED",
          persona: cand.persona,
          threadId: post.id,
          refId: cand.target.id,
          detail: outcome.ok ? "model chose to skip" : describeAttempts(outcome),
          usage: outcome.usage,
          costUsd: outcome.costUsd,
        });
        continue;
      }

      const [comment] = await db
        .insert(comments)
        .values({
          postId: post.id,
          authorId: personaProfile.id,
          parentId: cand.parentForReply,
          replyToUserId: cand.parentForReply ? cand.authorProfileId : null,
          body: outcome.reply,
          isAnonymous: false,
          status: "PUBLISHED",
        })
        .returning({ id: comments.id });
      bumpPostStat(post.id, "comments");
      if (cand.parentForReply) {
        await db
          .update(comments)
          .set({ repliesCount: sql`${comments.repliesCount} + 1` })
          .where(eq(comments.id, cand.parentForReply))
          .catch(() => {});
      }
      if (!cand.target.authorIsAi && cand.authorProfileId) {
        await createNotification({
          userId: cand.authorProfileId,
          type: "REPLY",
          actorId: personaProfile.id,
          referenceId: post.id,
          previewText: cleanNotificationSnippet(outcome.reply),
        }).catch(() => false);
      }
      const row: ActionRow = {
        kind: "THREAD_REPLY",
        status: "DONE",
        persona: cand.persona,
        threadId: post.id,
        chainId: decision.chainId,
        refId: cand.target.id,
        depth: decision.depth,
        aiToAi: decision.aiToAi,
        createdAt: new Date(),
      };
      actions.push(row);
      await logAction({
        kind: "THREAD_REPLY",
        persona: cand.persona,
        targetUserId: cand.target.authorIsAi ? null : cand.authorProfileId,
        threadId: post.id,
        chainId: decision.chainId,
        depth: decision.depth,
        aiToAi: decision.aiToAi,
        refId: cand.target.id,
        refUrl: `/post/${post.id}?c=${comment.id}`,
        inputPreview: cand.text,
        outputPreview: outcome.reply,
        detail: describeAttempts(outcome),
        usage: outcome.usage,
        costUsd: outcome.costUsd,
        provider: outcome.provider,
        model: outcome.model,
      });
      acted += 1;
      // One action per thread per run keeps the 10-minute thread cooldown honest.
      break;
    }
  }
  return { acted, planned };
}

/** A persona other than `exclude` that answers other AIs, picked per target. */
function pickPersona(key: string, exclude: string): PersonaId | null {
  const pool = PERSONAS.filter((p) => p.id !== exclude && p.modes.includes("thread_reply") && p.id !== "loopy");
  if (!pool.length) return null;
  return pool[Math.floor(stableFraction(`pick:${key}`) * pool.length)].id;
}

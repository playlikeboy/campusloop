import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { MAX_POST_CHARS } from "@/config/feed";
import { getDb } from "@/server/db";
import { anonIdentityVault, pollOptions, posts } from "@/server/db/schema";
import { requireProfile } from "@/server/auth/require-profile";
import { deriveAnonHandle, sealIdentity } from "@/server/posts/anonymity";
import { runInBackground } from "@/server/platform/background";
import { logAdminEvent } from "@/server/telegram/admin-log";
import { assertCanCreateCommunityPost, CommunityPostAuthError } from "@/server/communities/communities";
import { decidePostStatus } from "@/server/moderation/post-status";
import { runSafetyCheck } from "@/server/moderation/rules";
import { notifyMentions } from "@/server/notifications/notifications";
import { notifyFollowersOfNewPost } from "@/server/posts/post-notifications";
import { indexPostVector } from "@/server/qdrant/indexer";
import { recordStreakActivity } from "@/server/streaks/streak-service";
import { isVerifiedStudent } from "@/lib/account/trust";
import { awardPoints } from "@/server/social/gamification-server";
import { adjustCommunityPoints, COMMUNITY_POST_POINTS, POST_CREATE_POINTS } from "@/server/social/social-points";
import { requireCapability } from "@/server/auth/trust-server";

const ALLOWED_POST_TYPES = new Set([
  "NORMAL",
  "ANONYMOUS",
  "CONFESSION",
  "POLL",
  "QUESTION",
  "MEME",
  "EVENT",
  "LOST_FOUND",
]);

const ALLOWED_POST_SCOPES = new Set(["CAMPUS", "STATE", "INDIA", "GLOBAL"]);

export async function POST(req: Request) {
  try {
    const auth = await requireProfile({ profileStatus: 403 });
    if (!auth.ok) return auth.response;
    const { profile } = auth;

    const db = getDb();

    const capabilityBlocked = await requireCapability(profile, "post");
    if (capabilityBlocked) return capabilityBlocked;

    const data = await req.json().catch(() => ({}));
    const { body, type, scope, isAnonymous, title, options, communityId } = data as {
      body?: unknown;
      type?: unknown;
      scope?: unknown;
      isAnonymous?: unknown;
      title?: unknown;
      options?: unknown;
      communityId?: unknown;
    };

    // Body validation and length enforcement
    if (typeof body !== "string" || body.trim().length === 0) {
      return NextResponse.json({ error: "Post body cannot be empty" }, { status: 400 });
    }

    const trimmedBody = body.trim();
    if (trimmedBody.length > MAX_POST_CHARS) {
      return NextResponse.json(
        { error: `Post body cannot exceed ${MAX_POST_CHARS} characters` },
        { status: 400 }
      );
    }

    // Title validation and trimming
    let trimmedTitle: string | null = null;
    if (typeof title === "string" && title.trim().length > 0) {
      trimmedTitle = title.trim();
      if (trimmedTitle.length > 200) {
        return NextResponse.json({ error: "Post title cannot exceed 200 characters" }, { status: 400 });
      }
    }

    // Post type validation against explicit allowlist
    const postType = typeof type === "string" ? type.toUpperCase() : "NORMAL";
    if (!ALLOWED_POST_TYPES.has(postType)) {
      return NextResponse.json(
        { error: `Invalid post type. Allowed types: ${Array.from(ALLOWED_POST_TYPES).join(", ")}` },
        { status: 400 }
      );
    }

    // Scope validation against explicit allowlist
    const postScope = typeof scope === "string" ? scope.toUpperCase() : "GLOBAL";
    if (!ALLOWED_POST_SCOPES.has(postScope)) {
      return NextResponse.json(
        { error: `Invalid post scope. Allowed scopes: ${Array.from(ALLOWED_POST_SCOPES).join(", ")}` },
        { status: 400 }
      );
    }

    // Confessions are always anonymous, whatever the client sends.
    const anonymous = Boolean(isAnonymous) || postType === "CONFESSION";
    if (anonymous) {
      const anonBlocked = await requireCapability(profile, "anonymous_post");
      if (anonBlocked) return anonBlocked;
    }

    // Centralized safety engine (PII / doxxing / threats / abuse)
    const safety = runSafetyCheck({ title: trimmedTitle ?? undefined, body: trimmedBody });
    if (safety.blocked) {
      return NextResponse.json(
        { error: safety.messages.join(" "), messages: safety.messages, riskScore: safety.riskScore },
        { status: 400 }
      );
    }

    // Community post authorization
    let targetCommunity = null;
    if (typeof communityId === "string" && communityId.trim().length > 0) {
      try {
        targetCommunity = await assertCanCreateCommunityPost(profile.id, communityId.trim(), {
          isAnonymous: anonymous,
          type: postType,
          isVerified: isVerifiedStudent(profile),
        });
      } catch (err) {
        if (err instanceof CommunityPostAuthError) {
          return NextResponse.json(
            err.code ? { error: err.message, code: err.code, capability: "post" } : { error: err.message },
            { status: err.status }
          );
        }
        return NextResponse.json(
          { error: err instanceof Error ? err.message : "Community authorization error" },
          { status: 400 }
        );
      }
    }

    // Poll options validation: minimum 2, maximum 6, distinct, non-empty trimmed strings
    let pollTexts: string[] = [];
    if (postType === "POLL") {
      if (!Array.isArray(options)) {
        return NextResponse.json({ error: "Poll options must be an array" }, { status: 400 });
      }

      const rawTrimmed = options
        .filter((opt): opt is string => typeof opt === "string")
        .map((opt) => opt.trim())
        .filter((opt) => opt.length > 0);

      const distinctOptions = Array.from(new Set(rawTrimmed));

      if (distinctOptions.length < 2) {
        return NextResponse.json(
          { error: "A poll must have at least 2 distinct non-empty options" },
          { status: 400 }
        );
      }

      if (distinctOptions.length > 6) {
        return NextResponse.json({ error: "A poll cannot have more than 6 options" }, { status: 400 });
      }

      pollTexts = distinctOptions;
    }

    const postId = randomUUID();

    // Link spam, first posts of unverified members and the safety filter can
    // each send a post to the admin review queue.
    const decision = await decidePostStatus(profile, {
      text: [trimmedTitle ?? "", trimmedBody, ...pollTexts].join("\n"),
      safety,
      anonymous,
    });
    if (!decision.ok) {
      return NextResponse.json({ error: decision.message, code: "POSTS_WAITING" }, { status: 429 });
    }
    const postStatus = decision.status;

    // Anonymous posts carry NO author foreign key. The real profile id is
    // AES-sealed into the identity vault; the post row holds the student's custom
    // anonymous username or falls back to the deterministic HMAC pseudonym handle.
    const activePseudonym = profile.anonymousUsername
      ? profile.anonymousUsername
      : deriveAnonHandle(profile.id);

    if (anonymous) {
      await db
        .insert(anonIdentityVault)
        .values({
          handle: activePseudonym,
          sealedIdentity: sealIdentity(profile.id),
        })
        .onConflictDoNothing({ target: anonIdentityVault.handle });
    }

    const [newPost] = await db
      .insert(posts)
      .values({
        id: postId,
        authorId: anonymous ? null : profile.id,
        pseudonym: anonymous ? activePseudonym : null,
        institutionId: profile.institutionId,
        body: trimmedBody,
        type: postType as typeof posts.$inferInsert.type,
        scope: postScope as typeof posts.$inferInsert.scope,
        isAnonymous: anonymous,
        title: trimmedTitle,
        communityId: targetCommunity ? targetCommunity.id : null,
        status: postStatus,
        riskScore: decision.riskScore,
      })
      .returning();

    // Award post points to the author (through the capped ledger) and to the
    // community. Deleting the post takes both back (see DELETE /api/posts/[id]).
    await awardPoints(profile.id, POST_CREATE_POINTS, "CREATE_POST", { bypassCaps: true });
    if (targetCommunity) {
      await adjustCommunityPoints(targetCommunity.id, COMMUNITY_POST_POINTS);
    }

    if (pollTexts.length > 0) {
      await db.insert(pollOptions).values(pollTexts.map((text) => ({ postId: newPost.id, text })));
    }

    // Keep student streak alive for creating a campus post/poll
    runInBackground(
      recordStreakActivity({
        userId: profile.id,
        eventType: "POST_CREATE",
        sourceEntityId: newPost.id,
      }),
      "streak activity"
    );

    // Trigger @mention notifications asynchronously
    runInBackground(
      notifyMentions({
        text: trimmedBody,
        actorId: profile.id,
        referenceId: newPost.id,
        anonymous,
      }),
      "post mention notifications"
    );

    // Tell followers and friends there is something new. Anonymous posts are
    // filtered out inside the helper — an author-attributed ping would undo the
    // anonymity the post row is careful to preserve.
    // A post held for review stays quiet until an admin approves it.
    if (postStatus === "PUBLISHED") runInBackground(
      notifyFollowersOfNewPost({
        postId: newPost.id,
        authorId: anonymous ? null : profile.id,
        isAnonymous: anonymous,
        title: trimmedTitle,
        body: trimmedBody,
      }),
      "new post notifications"
    );

    // Asynchronously index post vector in Qdrant (fire-and-forget)
    indexPostVector({
      id: newPost.id,
      title: trimmedTitle,
      body: trimmedBody,
      type: postType,
      scope: postScope,
      isAnonymous: anonymous,
      institutionId: profile.institutionId,
      authorId: anonymous ? null : profile.id,
    }).catch(() => {});

    // Admin activity log. Anonymous posts and confessions never carry the author.
    logAdminEvent(
      postType === "CONFESSION"
        ? { type: "confession", profileId: profile.id, postId: newPost.id, preview: trimmedBody, institutionId: profile.institutionId }
        : {
            type: "post",
            profileId: profile.id,
            postId: newPost.id,
            preview: trimmedBody,
            anonymous,
            heldFor: decision.heldFor,
          }
    );

    return NextResponse.json(newPost, { status: 201 });
  } catch (error) {
    console.error("Error creating post:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

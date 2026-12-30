import { PUBLIC_PROFILE_COLUMNS } from "@/server/social/profile-columns";
import { and, desc, eq, inArray } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/server/db";
import { comments, posts, savedPosts, userProfiles } from "@/server/db/schema";
import { sanitizeAnonRow } from "@/server/posts/anonymity";
import { getCachedAuthUser } from "@/server/platform/server-cache";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const user = await getCachedAuthUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const page = Math.max(1, Number(searchParams.get("page") || "1"));
    const limit = Math.min(50, Math.max(1, Number(searchParams.get("limit") || "20")));
    const offset = (page - 1) * limit;

    const db = getDb();
    const profile = await db.query.userProfiles.findFirst({
      where: eq(userProfiles.userId, user.id),
      columns: { id: true },
    });

    if (!profile) {
      return NextResponse.json({ error: "Profile not found" }, { status: 404 });
    }

    // Query saved post records ordered by most recently saved
    const savedRecords = await db.query.savedPosts.findMany({
      where: eq(savedPosts.profileId, profile.id),
      orderBy: [desc(savedPosts.createdAt)],
      limit,
      offset,
    });

    if (savedRecords.length === 0) {
      return NextResponse.json({
        posts: [],
        total: 0,
        page,
        hasMore: false,
      });
    }

    const postIds = savedRecords.map((r) => r.postId);

    const postRows = await db.query.posts.findMany({
      // A saved post that was later deleted, hidden or held drops out of the list.
      where: and(inArray(posts.id, postIds), eq(posts.status, "PUBLISHED")),
      with: {
        author: { columns: PUBLIC_PROFILE_COLUMNS },
        institution: true,
        community: true,
        votes: true,
        comments: {
          where: eq(comments.status, "PUBLISHED"),
          with: {
            author: { columns: PUBLIC_PROFILE_COLUMNS },
          },
        },
        pollOptions: {
          with: {
            votes: true,
          },
        },
      },
    });

    // Reorder matching saved order
    const postMap = new Map(postRows.map((p) => [p.id, p]));
    const orderedPosts = postIds
      .map((id) => postMap.get(id))
      .filter((p): p is NonNullable<typeof p> => Boolean(p))
      .map((post) => {
        const sanitized = sanitizeAnonRow(post);
        // Aggregates only: raw vote rows would tell the client who voted and how.
        const pollOptions = post.pollOptions?.map((opt) => ({
          id: opt.id,
          text: opt.text,
          votesCount: opt.votes.length,
          userVoted: opt.votes.some((v) => v.userId === profile.id),
        }));
        return {
          ...sanitized,
          votesCount: post.votes.reduce((acc, v) => acc + v.value, 0),
          commentsCount: post.comments.length,
          userVote: post.votes.find((v) => v.userId === profile.id)?.value || 0,
          pollOptions,
          hasVotedPoll: pollOptions?.some((opt) => opt.userVoted) || false,
          totalPollVotes: pollOptions?.reduce((acc, opt) => acc + opt.votesCount, 0) || 0,
          votes: undefined,
          isSaved: true,
        };
      });

    return NextResponse.json({
      posts: orderedPosts,
      page,
      limit,
      hasMore: savedRecords.length === limit,
    });
  } catch (error) {
    console.error("GET /api/posts/saved error:", error);
    return NextResponse.json({ error: "Failed to fetch saved posts" }, { status: 500 });
  }
}

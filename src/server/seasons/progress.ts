import "server-only";

import { and, count, eq, gt, gte, lt, lte } from "drizzle-orm";
import type { SeasonDefinition, SeasonMetric } from "@/config/seasons";
import { getDb } from "@/server/db";
import {
  comments,
  courseLectureProgress,
  playDpVotes,
  playMemes,
  playTotVotes,
  playTriviaRuns,
  pollVotes,
  posts,
  streakEvents,
  votes,
} from "@/server/db/schema";
import { IsolateCache } from "@/server/platform/isolate-cache";
import { seasonWindow } from "@/lib/seasons";

/**
 * Live challenge progress: read-only counts from tables that already exist.
 * No season tables and no writes. One count per metric the season uses, all in
 * parallel, each starting from an index that leads with the student's id:
 *
 *   posts               posts(author_id, created_at)            published, signed posts
 *   comments            comments(author_id)                     published, signed comments
 *   poll_votes          poll_votes(user_id, post_id)
 *   upvotes_given       votes(user_id, post_id)                 value > 0
 *   active_days         streak_events(user_id, local_date)      one row per active India day
 *   quiz_days           play_trivia_runs(profile_id, local_date) finished quizzes
 *   this_or_that_votes  play_tot_votes(voter_id, created_at)
 *   dp_votes            play_dp_votes(voter_id, week_key)
 *   memes_posted        play_memes(profile_id, week_key)        not deleted or hidden
 *   lectures            course_lecture_progress(profile_id, course_id) finished lectures
 *
 * Anonymous posts and comments carry no author id, so they are not counted.
 */

type Db = ReturnType<typeof getDb>;
type Window = { from: Date; to: Date; fromDay: string; toDay: string };
export type SeasonCounts = Partial<Record<SeasonMetric, number>>;

const one = async (query: Promise<Array<{ n: number }>>) => Number((await query)[0]?.n ?? 0);

const COUNTERS: Record<SeasonMetric, (db: Db, profileId: string, w: Window) => Promise<number>> = {
  posts: (db, id, w) =>
    one(
      db
        .select({ n: count() })
        .from(posts)
        .where(
          and(eq(posts.authorId, id), gte(posts.createdAt, w.from), lt(posts.createdAt, w.to), eq(posts.status, "PUBLISHED"))
        )
    ),
  comments: (db, id, w) =>
    one(
      db
        .select({ n: count() })
        .from(comments)
        .where(
          and(
            eq(comments.authorId, id),
            gte(comments.createdAt, w.from),
            lt(comments.createdAt, w.to),
            eq(comments.status, "PUBLISHED")
          )
        )
    ),
  poll_votes: (db, id, w) =>
    one(
      db
        .select({ n: count() })
        .from(pollVotes)
        .where(and(eq(pollVotes.userId, id), gte(pollVotes.createdAt, w.from), lt(pollVotes.createdAt, w.to)))
    ),
  upvotes_given: (db, id, w) =>
    one(
      db
        .select({ n: count() })
        .from(votes)
        .where(and(eq(votes.userId, id), gt(votes.value, 0), gte(votes.createdAt, w.from), lt(votes.createdAt, w.to)))
    ),
  active_days: (db, id, w) =>
    one(
      db
        .select({ n: count() })
        .from(streakEvents)
        .where(
          and(eq(streakEvents.userId, id), gte(streakEvents.localDate, w.fromDay), lte(streakEvents.localDate, w.toDay))
        )
    ),
  quiz_days: (db, id, w) =>
    one(
      db
        .select({ n: count() })
        .from(playTriviaRuns)
        .where(
          and(
            eq(playTriviaRuns.profileId, id),
            gte(playTriviaRuns.localDate, w.fromDay),
            lte(playTriviaRuns.localDate, w.toDay),
            eq(playTriviaRuns.status, "DONE")
          )
        )
    ),
  this_or_that_votes: (db, id, w) =>
    one(
      db
        .select({ n: count() })
        .from(playTotVotes)
        .where(and(eq(playTotVotes.voterId, id), gte(playTotVotes.createdAt, w.from), lt(playTotVotes.createdAt, w.to)))
    ),
  dp_votes: (db, id, w) =>
    one(
      db
        .select({ n: count() })
        .from(playDpVotes)
        .where(and(eq(playDpVotes.voterId, id), gte(playDpVotes.createdAt, w.from), lt(playDpVotes.createdAt, w.to)))
    ),
  memes_posted: (db, id, w) =>
    one(
      db
        .select({ n: count() })
        .from(playMemes)
        .where(
          and(
            eq(playMemes.profileId, id),
            gte(playMemes.createdAt, w.from),
            lt(playMemes.createdAt, w.to),
            eq(playMemes.status, "ACTIVE")
          )
        )
    ),
  lectures: (db, id, w) =>
    one(
      db
        .select({ n: count() })
        .from(courseLectureProgress)
        .where(
          and(
            eq(courseLectureProgress.profileId, id),
            eq(courseLectureProgress.completed, true),
            gte(courseLectureProgress.completedAt, w.from),
            lt(courseLectureProgress.completedAt, w.to)
          )
        )
    ),
};

// The page is opened in bursts (banner tap, back and forth to a challenge): 30s is fresh enough.
const countsCache = new IsolateCache<SeasonCounts>(30_000, 2000);

/**
 * Counts for every metric this season's challenges use, inside the season dates.
 * A metric whose table is missing or whose query fails counts as 0 rather than
 * breaking the page.
 */
export async function getSeasonCounts(profileId: string, season: SeasonDefinition): Promise<SeasonCounts> {
  const key = `${season.id}:${profileId}`;
  const hit = countsCache.get(key);
  if (hit) return hit;

  const { start, end } = seasonWindow(season);
  const w: Window = { from: new Date(start), to: new Date(end), fromDay: season.startsAt, toDay: season.endsAt };
  const metrics = [...new Set(season.challenges.map((c) => c.metric))];
  const db = getDb();

  const values = await Promise.all(
    metrics.map((metric) =>
      COUNTERS[metric](db, profileId, w).catch((error) => {
        console.error(`[seasons] count failed for ${metric}:`, error);
        return 0;
      })
    )
  );
  const counts: SeasonCounts = {};
  metrics.forEach((metric, i) => {
    counts[metric] = values[i];
  });
  countsCache.set(key, counts);
  return counts;
}

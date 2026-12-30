import "server-only";

import { and, desc, eq, gte, ne, sql } from "drizzle-orm";
import { getDb } from "@/server/db";
import { communities, events, institutions, posts, type UserProfile, userProfiles } from "@/server/db/schema";
import { type BuddyContext, buildFeatures, firstName, SITE } from "./request";
import { istDayStart } from "./settings";

/**
 * Real data Loopy may mention. Only things the member could see in the app
 * anyway: public events, public communities, public profiles from their own
 * college, and a count of today's posters. No emails, no anonymous authors.
 */

const istWhen = (d: Date) =>
  d.toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });

type MemberFacts = Pick<BuddyContext, "first_name" | "college" | "branch" | "interests">;
type RealData = Pick<BuddyContext, "college_activity" | "events" | "communities" | "people">;

export async function loadMemberFacts(profile: UserProfile): Promise<MemberFacts> {
  let college: string | null = null;
  try {
    const inst = await getDb().query.institutions.findFirst({
      where: eq(institutions.id, profile.institutionId),
      columns: { name: true },
    });
    college = inst?.name ?? null;
  } catch {}
  return {
    first_name: firstName(profile.displayName),
    college,
    branch: profile.branch,
    interests: (Array.isArray(profile.interests) ? profile.interests : []).slice(0, 8),
  };
}

export async function loadRealData(profile: UserProfile, now = new Date()): Promise<RealData> {
  const db = getDb();
  const data: RealData = {};

  const postersToday = async () => {
    const [row] = await db
      .select({ n: sql<number>`count(distinct ${posts.authorId})::int` })
      .from(posts)
      .innerJoin(userProfiles, eq(userProfiles.id, posts.authorId))
      .where(
        and(
          eq(posts.institutionId, profile.institutionId),
          eq(posts.status, "PUBLISHED"),
          eq(posts.isAnonymous, false),
          gte(posts.createdAt, istDayStart(now)),
          eq(userProfiles.isSeeded, false),
          eq(userProfiles.isAi, false),
          ne(userProfiles.id, profile.id)
        )
      );
    data.college_activity = { people_posted_today: row?.n ?? 0 };
  };

  const upcomingEvents = async () => {
    const rows = await db
      .select({ id: events.id, slug: events.slug, title: events.title, startDate: events.startDate })
      .from(events)
      .where(and(eq(events.status, "PUBLISHED"), eq(events.visibility, "PUBLIC"), gte(events.startDate, now)))
      .orderBy(sql`case when ${events.institutionId} = ${profile.institutionId} then 0 else 1 end`, events.startDate)
      .limit(3);
    data.events = rows.map((e) => ({
      title: e.title,
      when: istWhen(e.startDate),
      url: `${SITE}/events/${e.slug || e.id}`,
    }));
  };

  const matchingCommunities = async () => {
    const interests = (Array.isArray(profile.interests) ? profile.interests : [])
      .map((s) => s.toLowerCase())
      .slice(0, 6);
    const rows = await db
      .select({
        id: communities.id,
        name: communities.name,
        category: communities.category,
        description: communities.description,
      })
      .from(communities)
      .where(eq(communities.privacy, "PUBLIC"))
      .orderBy(desc(communities.points))
      .limit(40);
    const score = (c: (typeof rows)[number]) => {
      const hay = `${c.name} ${c.category} ${c.description ?? ""}`.toLowerCase();
      return interests.reduce((n, i) => n + (i && hay.includes(i) ? 1 : 0), 0);
    };
    data.communities = rows
      .map((c) => ({ c, s: score(c) }))
      .sort((a, b) => b.s - a.s)
      .slice(0, 2)
      .map(({ c }) => ({ name: c.name, url: `${SITE}/communities/${c.id}` }));
  };

  const people = async () => {
    const rows = await db
      .select({
        username: userProfiles.username,
        displayName: userProfiles.displayName,
        branch: userProfiles.branch,
      })
      .from(userProfiles)
      .where(
        and(
          eq(userProfiles.institutionId, profile.institutionId),
          eq(userProfiles.onboardingCompleted, true),
          eq(userProfiles.status, "ACTIVE"),
          eq(userProfiles.isSeeded, false),
          eq(userProfiles.isAi, false),
          ne(userProfiles.id, profile.id)
        )
      )
      .orderBy(
        sql`case when ${userProfiles.branch} = ${profile.branch ?? ""} then 0 else 1 end`,
        sql`${userProfiles.lastSeenAt} desc nulls last`
      )
      .limit(3);
    data.people = rows.map((p) => ({
      username: p.username,
      name: firstName(p.displayName) ?? p.username,
      why: p.branch && p.branch === profile.branch ? `same branch (${p.branch})` : "same college",
      url: `${SITE}/${p.username}`,
    }));
  };

  const results = await Promise.allSettled([postersToday(), upcomingEvents(), matchingCommunities(), people()]);
  for (const r of results) if (r.status === "rejected") console.warn("[ai-buddy] context query failed:", r.reason);
  return data;
}

/** Full CONTEXT for a member: first name, college, branch, features and real activity. */
export async function buildMemberContext(profile: UserProfile, extra: Partial<BuddyContext> = {}): Promise<BuddyContext> {
  const [facts, real] = await Promise.all([loadMemberFacts(profile), loadRealData(profile)]);
  return { ...facts, features: buildFeatures(), ...real, ...extra };
}

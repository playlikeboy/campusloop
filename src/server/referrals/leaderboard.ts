import { and, desc, eq, gt, ne } from "drizzle-orm";
import { getDb } from "@/server/db";
import { institutions, userProfiles } from "@/server/db/schema";
import { countryName, normalizeCountryCode } from "@/lib/country";
import { VIEWER_INSTITUTION_SLUG } from "@/server/auth/viewer";

export interface InviteLeader {
  rank: number;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  invites: number;
  college: string | null;
}

export const INVITE_LEADERBOARD_MAX = 50;

export type InviteLeaderboardScope = "campus" | "country" | "all";

/** The two groups a member can be ranked in besides everyone. Null when they have none. */
export interface InviteBoards {
  institutionId: string | null;
  country: { code: string; name: string } | null;
}

/** Clamps a requested page size to 1..INVITE_LEADERBOARD_MAX (default 25). */
export function clampLeaderboardLimit(raw: string | number | null | undefined): number {
  const n = Math.floor(Number(raw));
  if (!Number.isFinite(n) || n < 1) return 25;
  return Math.min(n, INVITE_LEADERBOARD_MAX);
}

/** Reads the `scope` query value. Anything unknown means the member's own college. */
export function parseLeaderboardScope(raw: string | null | undefined): InviteLeaderboardScope {
  return raw === "all" || raw === "country" ? raw : "campus";
}

/**
 * The boards a member belongs to. Campus Preview is a holding place, not a
 * college, so its members have neither a college board nor a country board.
 */
export function inviteBoardsFor(
  institution: { id: string; slug: string; country?: string | null; countryCode?: string | null } | null | undefined
): InviteBoards {
  if (!institution || institution.slug === VIEWER_INSTITUTION_SLUG) return { institutionId: null, country: null };
  const code = normalizeCountryCode(institution.countryCode);
  return {
    institutionId: institution.id,
    country: code ? { code, name: countryName(code, institution.country) } : null,
  };
}

/** Adds 1-based ranks; students with the same invite count share a rank. */
export function rankLeaders<T extends { invites: number }>(rows: T[]): (T & { rank: number })[] {
  let rank = 0;
  let previous = Number.NaN;
  return rows.map((row, index) => {
    if (row.invites !== previous) {
      rank = index + 1;
      previous = row.invites;
    }
    return { ...row, rank };
  });
}

/**
 * Students with the most credited invites: at one college, in one country, or on
 * all of CampusLoop. A college or country scope without a value returns nobody.
 * It must never widen to everyone, or the board would name the wrong group.
 */
export async function getInviteLeaderboard(
  options: { limit?: number } & (
    | { scope: "all" }
    | { scope: "campus"; institutionId: string | null }
    | { scope: "country"; countryCode: string | null }
  )
): Promise<InviteLeader[]> {
  if (options.scope === "campus" && !options.institutionId) return [];
  if (options.scope === "country" && !options.countryCode) return [];

  const db = getDb();
  const rows = await db
    .select({
      username: userProfiles.username,
      displayName: userProfiles.displayName,
      avatarUrl: userProfiles.avatarUrl,
      invites: userProfiles.referralCount,
      college: institutions.name,
    })
    .from(userProfiles)
    .leftJoin(institutions, eq(institutions.id, userProfiles.institutionId))
    .where(
      and(
        gt(userProfiles.referralCount, 0),
        eq(userProfiles.status, "ACTIVE"),
        eq(userProfiles.isAi, false),
        eq(userProfiles.isSeeded, false),
        options.scope === "campus" && options.institutionId
          ? eq(userProfiles.institutionId, options.institutionId)
          : undefined,
        options.scope === "country" && options.countryCode
          ? and(eq(institutions.countryCode, options.countryCode), ne(institutions.slug, VIEWER_INSTITUTION_SLUG))
          : undefined
      )
    )
    .orderBy(desc(userProfiles.referralCount), userProfiles.username)
    .limit(clampLeaderboardLimit(options.limit));

  return rankLeaders(rows);
}

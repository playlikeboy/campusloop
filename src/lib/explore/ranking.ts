/**
 * Pure ranking helpers for the Explore page (`/api/explore/home`).
 * No database access here, so every rule is unit-tested in ranking.test.ts.
 */

export interface EngagementCounts {
  votes: number;
  comments: number;
  shares?: number;
  saves?: number;
}

/**
 * "Hot this week" score: engagement over a gravity term on age, the same shape
 * as Hacker News ranking. Comments and shares count more than votes because
 * they show a conversation, not a passing tap. A post with no engagement still
 * gets a small base so a brand-new post can fill an empty campus.
 */
export function trendScore(counts: EngagementCounts, createdAt: Date | string, now: Date = new Date()): number {
  const created = typeof createdAt === "string" ? new Date(createdAt) : createdAt;
  const hours = Math.max(0, (now.getTime() - created.getTime()) / 3_600_000);
  const points =
    1 +
    Math.max(0, counts.votes) +
    2 * Math.max(0, counts.comments) +
    3 * Math.max(0, counts.shares ?? 0) +
    2 * Math.max(0, counts.saves ?? 0);
  return points / (hours + 2) ** 1.5;
}

/** Sorts rows by `trendScore`, highest first, and keeps `limit`. Ties keep the newer post. */
export function rankByTrend<T extends EngagementCounts & { createdAt: Date | string }>(
  rows: T[],
  limit: number,
  now: Date = new Date()
): T[] {
  return rows
    .map((row) => ({ row, score: trendScore(row, row.createdAt, now), t: new Date(row.createdAt).getTime() }))
    .sort((a, b) => b.score - a.score || b.t - a.t)
    .slice(0, limit)
    .map((x) => x.row);
}

/** One person repeating a tag is not a trend. */
const MIN_PEOPLE_PER_TAG = 2;
// Latin letters, digits, underscore and Devanagari, so Hindi tags count too.
const HASHTAG_RE = /#([a-zA-Z0-9_ऀ-ॿ]{2,40})/g;

/**
 * Counts hashtags across post bodies. A tag counts once per post, so one post
 * that repeats `#fest` five times cannot push it to the top. Pure numbers
 * (`#1`, `#2024`) are skipped: they are list markers, not topics.
 *
 * A tag needs two different people, so one account repeating itself never
 * trends. Tags used by more people rank higher.
 */
export function countHashtags(
  posts: Array<{ body: string | null | undefined; who: string }>,
  limit: number
): Array<{ tag: string; count: number }> {
  const counts = new Map<string, { count: number; people: Set<string> }>();
  for (const { body, who } of posts) {
    if (!body) continue;
    const seen = new Set<string>();
    for (const match of body.matchAll(HASHTAG_RE)) {
      const tag = match[1].toLowerCase();
      if (/^\d+$/.test(tag) || seen.has(tag)) continue;
      seen.add(tag);
      const entry = counts.get(tag);
      counts.set(tag, { count: (entry?.count ?? 0) + 1, people: new Set(entry?.people).add(who) });
    }
  }
  return [...counts.entries()]
    .filter(([, { people }]) => people.size >= MIN_PEOPLE_PER_TAG)
    .sort(([a, x], [b, y]) => y.people.size - x.people.size || y.count - x.count || a.localeCompare(b))
    .slice(0, limit)
    .map(([tag, { count }]) => ({ tag, count }));
}

/** Keeps the first row of each named author, so one person can't take the whole list. */
export function onePerAuthor<T extends { isAnonymous: boolean; authorUsername: string | null }>(rows: T[]): T[] {
  const seen = new Set<string>();
  return rows.filter((row) => {
    if (row.isAnonymous || !row.authorUsername) return true;
    if (seen.has(row.authorUsername)) return false;
    seen.add(row.authorUsername);
    return true;
  });
}

const BRANCH_KEYS: Array<[RegExp, string]> = [
  [/artificial intelligence|machine learning|\bai\b|\baiml\b|\bai\/ml\b/, "ai"],
  [/data science|\bds\b/, "ds"],
  [/computer science|computer engineering|\bcse\b|\bcs\b|\bcomp\b/, "cse"],
  [/information tech|\bit\b/, "it"],
  [/electronics.*communication|\bece\b|\bentc\b/, "ece"],
  [/electrical|\beee\b|\bee\b/, "ee"],
  [/mechanical|\bme\b|\bmech\b/, "mech"],
  [/civil|\bce\b/, "civil"],
  [/chemical|\bche\b/, "chem"],
  [/biotech/, "biotech"],
  [/aerospace|aeronautic/, "aero"],
  [/production|industrial/, "prod"],
];

/**
 * A short key for a branch name so "Computer Science and Engineering",
 * "CSE" and "Computer Science" match each other. Returns null for empty or
 * catch-all values ("All", "General").
 */
export function branchKey(branch: string | null | undefined): string | null {
  const b = (branch ?? "").trim().toLowerCase();
  if (!b || b === "all" || b === "general" || b === "common") return null;
  for (const [re, key] of BRANCH_KEYS) if (re.test(b)) return key;
  return b.replace(/[^a-z0-9]+/g, " ").trim() || null;
}

/**
 * Orders study material for a viewer: their branch first, then material for
 * every branch, then the rest; newest first inside each group.
 */
export function rankStudyMaterial<T extends { branch: string | null; createdAt: Date | string }>(
  rows: T[],
  viewerBranch: string | null | undefined,
  limit: number
): T[] {
  const mine = branchKey(viewerBranch);
  const group = (row: T) => {
    const key = branchKey(row.branch);
    if (mine && key === mine) return 0;
    if (key === null) return 1;
    return 2;
  };
  return [...rows]
    .sort((a, b) => group(a) - group(b) || new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, limit);
}

/** "48 posts", "1 post". */
export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n.toLocaleString("en-IN")} ${n === 1 ? one : many}`;
}

/** Compact age for dense rows: "now", "12m", "5h", "3d", "6 Dec". */
export function shortAgo(date: Date | string, now: Date = new Date()): string {
  const d = typeof date === "string" ? new Date(date) : date;
  const mins = Math.floor((now.getTime() - d.getTime()) / 60_000);
  if (mins < 1) return "now";
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d`;
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
}

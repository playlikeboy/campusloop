/**
 * Cold-start seed activity: posts, comments, replies, upvotes, poll votes and
 * comment likes, all written by seeded persona accounts.
 *
 * Guarantees:
 * - Every author, commenter and voter is a row in user_profiles with
 *   is_seeded = true that has never signed in (no email, no last_seen_at, not
 *   college verified, no GitHub link). Every INSERT re-checks is_seeded in SQL.
 * - Every post is written with posts.is_seeded = true.
 * - No notifications, follows or DMs are created. No existing row is edited.
 * - Every body goes through runSafetyCheck; anything not PUBLISHED is dropped.
 * - Ids are deterministic (`seedact_2611_…`), so a re-run inserts nothing new
 *   and --rollback removes exactly these rows.
 *
 * Usage:
 *   bun run scripts/db/seed-activity.ts               dry run (default): counts + 10 samples, no writes
 *   bun run scripts/db/seed-activity.ts --apply       write the rows
 *   bun run scripts/db/seed-activity.ts --rollback    delete the rows this script wrote
 *
 * --samples=N   number of sample posts printed in a dry run (default 10).
 * --include-real-interactions   with --rollback: also delete seeded posts that real
 *               members have commented or voted on (their rows cascade away).
 */
import { type NeonQueryFunction, neon } from "@neondatabase/serverless";

import { loadLocalEnv } from "../../src/server/platform/load-env";
import { runSafetyCheck } from "../../src/server/moderation/rules";
import { SEED_POSTS, type SeedLang, type SeedPostType } from "./seed-activity-content";

const ID_PREFIX = "seedact_2611_";
const RNG_SEED = "campusloop-seedact-2611";
const WINDOW_DAYS = 21;
const MAX_COMMENT_CHARS = 300;
/** Personas with an avatar (tier A) may post more often than the rest. */
const MAX_POSTS_PER_AUTHOR = { A: 6, B: 2, C: 2 } as const;
const ACTIVE_CAMPUS_COUNT = 24;
const MIN_CAMPUS_PERSONAS = 6;
const CHUNK = 400;

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const IST_OFFSET = 5.5 * HOUR;

/** Relative posting weight for each IST hour: peaks 12-14h and 21-01h, few at 04-08h. */
const HOUR_WEIGHTS = [
  7, 4.5, 2, 0.8, 0.2, 0.2, 0.4, 0.7, 1.5, 2.5, 3, 4, 7.5, 7.5, 5, 3.5, 4, 4.5, 5, 5, 6, 8.5, 9, 8,
];

/**
 * Regional-language posts are written by personas from these states. When no
 * eligible persona lives there, the post goes out India-wide or global instead.
 */
const LANG_STATES: Partial<Record<SeedLang, string[]>> = {
  ta: ["Tamil Nadu", "Puducherry", "Karnataka"],
  te: ["Andhra Pradesh", "Telangana"],
  bn: ["West Bengal"],
  mr: ["Maharashtra"],
};

/** Campuses where posts about hostels, messes and labs would read oddly. */
const UNLIKELY_CAMPUS =
  /open university|children|yoga|museum|transplant|fisheries|veterinary|horticulture|sports|skill|aspirant|sanskrit|police/i;
const RESIDENTIAL_TECH_CAMPUS = /institute of technology|information technology|technological|engineering/i;
const TECH_TOPIC =
  /\b(dsa|code|coding|coded|debug\w*|bug|lab|circuit|hackathon|gate|api|apis|ml|python|java|c\+\+|js|html|css|web dev|compiler|recursion|deploy\w*|laptop|open source|pr|website|variable|function|thermodynamics|numerical|viva|competitive programming|web|git|linux)\b/i;
const TECH_BRANCH = /comput|engineer|electr|mechan|civil|data|\bai\b|information|tech|\bit\b|\bcse\b|\bece\b/i;

type Scope = "CAMPUS" | "INDIA" | "GLOBAL";

interface Persona {
  id: string;
  username: string;
  displayName: string;
  institutionId: string;
  institutionName: string;
  state: string;
  branch: string;
  /** A: own username + avatar. B: own username, no avatar. C: `seed_` username. */
  tier: "A" | "B" | "C";
}

interface PlannedComment {
  id: string;
  postId: string;
  authorId: string;
  parentId: string | null;
  replyToUserId: string | null;
  body: string;
  createdAt: number;
  likes: string[];
}

interface PlannedPost {
  id: string;
  index: number;
  type: SeedPostType;
  lang: SeedLang;
  scope: Scope;
  authorId: string;
  institutionId: string;
  body: string;
  riskScore: number;
  createdAt: number;
  options: { id: string; text: string }[];
  comments: PlannedComment[];
  votes: { id: string; userId: string; value: number; createdAt: number }[];
  pollVotes: { id: string; userId: string; optionId: string; createdAt: number }[];
}

// ───────────────────────── deterministic RNG ─────────────────────────

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function makeRng(key: string): () => number {
  let a = hashString(`${RNG_SEED}:${key}`);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pickWeighted<T>(rng: () => number, items: readonly T[], weight: (item: T) => number): T {
  const total = items.reduce((sum, item) => sum + weight(item), 0);
  let roll = rng() * total;
  for (const item of items) {
    roll -= weight(item);
    if (roll <= 0) return item;
  }
  return items[items.length - 1];
}

function shuffled<T>(rng: () => number, items: readonly T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Log-uniform delay between min and max milliseconds: most are short, a few are long. */
function logDelay(rng: () => number, min: number, max: number): number {
  return Math.round(min * (max / min) ** rng());
}

const pad = (n: number, width: number) => String(n).padStart(width, "0");

// ───────────────────────── planning ─────────────────────────

function istHour(ms: number): number {
  return new Date(ms + IST_OFFSET).getUTCHours();
}

/** A post time in the last WINDOW_DAYS days, at a realistic IST hour, at least 3h old. */
function postTime(rng: () => number, now: number): number {
  const istDayStart = Math.floor((now + IST_OFFSET) / DAY) * DAY - IST_OFFSET;
  const hours = HOUR_WEIGHTS.map((_, hour) => hour);
  let daysAgo = Math.floor(rng() * WINDOW_DAYS);
  const hour = pickWeighted(rng, hours, (h) => HOUR_WEIGHTS[h]);
  const offset = hour * HOUR + Math.floor(rng() * HOUR);
  while (istDayStart - daysAgo * DAY + offset > now - 3 * HOUR) daysAgo++;
  return istDayStart - daysAgo * DAY + offset;
}

/** Push activity that would land at 02-07h IST to the morning, and keep it between `earliest` and `latest`. */
function humanise(rng: () => number, ms: number, earliest: number, latest: number): number {
  let out = ms;
  const hour = istHour(out);
  if (hour >= 2 && hour < 7 && rng() < 0.85) out += (7 - hour) * HOUR + Math.floor(rng() * 2 * HOUR);
  // A recent post has less time behind it: spread its activity over that time instead of piling it at the end.
  if (out > latest) out = earliest + Math.floor(rng() * Math.max(latest - earliest, 0));
  return Math.max(out, earliest);
}

function plan(personas: Persona[], now: number) {
  const dropped: string[] = [];
  const latest = now - MINUTE;

  const byInstitution = new Map<string, Persona[]>();
  for (const p of personas) {
    const list = byInstitution.get(p.institutionId) ?? [];
    list.push(p);
    byInstitution.set(p.institutionId, list);
  }

  // Activity is concentrated on a fixed set of campuses so each one looks alive.
  const campusScore = (list: Persona[]) =>
    list.length +
    6 * list.filter((p) => p.tier === "A").length +
    (RESIDENTIAL_TECH_CAMPUS.test(list[0].institutionName) ? 3 : 0);
  const rankedCampuses = [...byInstitution.entries()]
    .filter(([, list]) => list.length >= MIN_CAMPUS_PERSONAS && !UNLIKELY_CAMPUS.test(list[0].institutionName))
    .sort((a, b) => campusScore(b[1]) - campusScore(a[1]) || a[0].localeCompare(b[0]));
  const activeCampuses = rankedCampuses.slice(0, ACTIVE_CAMPUS_COUNT).map(([id]) => id);
  for (const states of Object.values(LANG_STATES)) {
    const regional = rankedCampuses.filter(([, list]) => states.includes(list[0].state)).slice(0, 3);
    for (const [id] of regional) if (!activeCampuses.includes(id)) activeCampuses.push(id);
  }
  const activePersonas = activeCampuses.flatMap((id) => byInstitution.get(id) ?? []);
  const tierWeight = (p: Persona) => (p.tier === "A" ? 4 : p.tier === "B" ? 1 : 0.5);

  const postsByAuthor = new Map<string, number>();
  const used = new Set<string>();
  const posts: PlannedPost[] = [];
  let commentSeq = 0;

  SEED_POSTS.forEach((source, i) => {
    const index = i + 1;
    const rng = makeRng(`post:${index}`);
    const postId = `${ID_PREFIX}p_${pad(index, 3)}`;

    // Comment ids are numbered over the whole content file before any filtering,
    // so dropping one item never renumbers the others.
    const threads = source.comments.map((entry) => {
      const [top, ...replies] = typeof entry === "string" ? [entry] : entry;
      const topId = `${ID_PREFIX}c_${pad(++commentSeq, 4)}`;
      const replyIds = replies.map(() => `${ID_PREFIX}c_${pad(++commentSeq, 4)}`);
      return { top, topId, replies, replyIds };
    });

    const safety = runSafetyCheck({ body: [source.body, ...(source.options ?? [])].join("\n") });
    if (safety.status !== "PUBLISHED") {
      dropped.push(`post ${index}: ${safety.messages.join(" ")}`);
      return;
    }
    if (source.type === "POLL" && (!source.options || source.options.length < 2 || source.options.length > 4)) {
      dropped.push(`post ${index}: a poll needs 2-4 options`);
      return;
    }

    // Author: regional-language posts come from that state, the rest from an active campus.
    const states = LANG_STATES[source.lang];
    const regionalPool = states ? personas.filter((p) => states.includes(p.state)) : [];
    const languagePool = regionalPool.length > 0 ? regionalPool : activePersonas;
    // A post about code, labs or placements is written by someone in a technical branch.
    const technicalPool = TECH_TOPIC.test(source.body) ? languagePool.filter((p) => TECH_BRANCH.test(p.branch)) : [];
    const authorPool = technicalPool.length >= 10 ? technicalPool : languagePool;
    let author = pickWeighted(rng, authorPool, tierWeight);
    for (
      let tries = 0;
      tries < 40 && (postsByAuthor.get(author.id) ?? 0) >= MAX_POSTS_PER_AUTHOR[author.tier];
      tries++
    ) {
      author = pickWeighted(rng, authorPool, tierWeight);
    }
    postsByAuthor.set(author.id, (postsByAuthor.get(author.id) ?? 0) + 1);
    used.add(author.id);

    const campusOthers = (byInstitution.get(author.institutionId) ?? []).filter((p) => p.id !== author.id);
    const everyoneElse = activePersonas.filter((p) => p.id !== author.id);

    // A campus post only gets activity from its own campus, so it needs enough personas there.
    const scopeRoll = rng();
    let scope: Scope = scopeRoll < 0.45 ? "CAMPUS" : scopeRoll < 0.65 ? "INDIA" : "GLOBAL";
    const campusNeeds = source.type === "POLL" ? 20 : threads.length + 3;
    // A regional-language post with no persona from that state is not pinned to an unrelated campus.
    const offRegion = Boolean(states) && regionalPool.length === 0;
    if (scope === "CAMPUS" && (offRegion || campusOthers.length < campusNeeds)) scope = rng() < 0.4 ? "INDIA" : "GLOBAL";
    const audience = scope === "CAMPUS" ? campusOthers : everyoneElse;
    // Outside a campus post, people from the author's own campus still show up more often.
    const pickVoice = (exclude: Set<string>): Persona => {
      const local = campusOthers.filter((p) => !exclude.has(p.id));
      const wide = audience.filter((p) => !exclude.has(p.id));
      const pool = local.length > 0 && (scope === "CAMPUS" || rng() < 0.5) ? local : wide;
      return pickWeighted(rng, pool.length > 0 ? pool : audience, tierWeight);
    };

    const createdAt = postTime(rng, now);
    const options = (source.options ?? []).map((text, n) => ({ id: `${ID_PREFIX}o_${pad(index, 3)}_${n + 1}`, text }));

    const comments: PlannedComment[] = [];
    const topAuthors = new Set<string>();
    // Top-level comments keep the order they were written in, since later ones can refer to earlier ones.
    const topTimes = threads
      .map(() =>
        humanise(
          rng,
          createdAt + logDelay(rng, 5 * MINUTE, 2 * DAY),
          createdAt + 5 * MINUTE,
          Math.min(latest, createdAt + 2 * DAY)
        )
      )
      .sort((a, b) => a - b);
    for (const [threadIndex, thread] of threads.entries()) {
      if (thread.top.length > MAX_COMMENT_CHARS || runSafetyCheck({ body: thread.top }).status !== "PUBLISHED") {
        dropped.push(`comment ${thread.topId} (and its replies)`);
        continue;
      }
      const topAuthor = pickVoice(topAuthors);
      topAuthors.add(topAuthor.id);
      used.add(topAuthor.id);
      const topAt = topTimes[threadIndex];
      const top: PlannedComment = {
        id: thread.topId,
        postId,
        authorId: topAuthor.id,
        parentId: null,
        replyToUserId: null,
        body: thread.top,
        createdAt: topAt,
        likes: [],
      };
      comments.push(top);

      let previousAt = topAt;
      let previousAuthor = topAuthor.id;
      thread.replies.forEach((body, n) => {
        if (body.length > MAX_COMMENT_CHARS || runSafetyCheck({ body }).status !== "PUBLISHED") {
          dropped.push(`reply ${thread.replyIds[n]}`);
          return;
        }
        const replyAuthor = pickVoice(new Set([topAuthor.id, previousAuthor]));
        used.add(replyAuthor.id);
        const wanted = previousAt + logDelay(rng, 2 * MINUTE, 6 * HOUR);
        const room = Math.max(latest - previousAt, 0);
        const at = Math.max(wanted <= latest ? wanted : previousAt + Math.floor(rng() * room), previousAt + 20_000);
        comments.push({
          id: thread.replyIds[n],
          postId,
          authorId: replyAuthor.id,
          parentId: top.id,
          replyToUserId: topAuthor.id,
          body,
          createdAt: at,
          likes: [],
        });
        previousAt = at;
        previousAuthor = replyAuthor.id;
      });
    }

    // Comment likes: 0-8, skewed low, never by the comment's own author or the post author.
    for (const comment of comments) {
      const wanted = Math.floor(9 * rng() ** 3);
      const likers = shuffled(
        rng,
        audience.filter((p) => p.id !== comment.authorId)
      ).slice(0, wanted);
      comment.likes = likers.map((p) => p.id);
      for (const p of likers) used.add(p.id);
    }

    // Upvotes: 0-40, skewed low, a few downvotes. Never the author.
    // A post people replied to has at least a couple of upvotes.
    const baseVotes = Math.floor(41 * rng() ** 2.3);
    const floorVotes = comments.length > 0 ? 1 + Math.floor(rng() * Math.min(comments.length, 4)) : 0;
    const voteCount = Math.min(audience.length, Math.max(baseVotes, floorVotes));
    const votes = shuffled(rng, audience)
      .slice(0, voteCount)
      .map((p, n) => {
        used.add(p.id);
        return {
          id: `${ID_PREFIX}v_${pad(index, 3)}_${pad(n + 1, 2)}`,
          userId: p.id,
          value: rng() < 0.06 ? -1 : 1,
          createdAt: humanise(rng, createdAt + logDelay(rng, MINUTE, 3 * DAY), createdAt + 30_000, latest),
        };
      });

    // Poll votes: 5-60 per poll, with one option usually ahead.
    const pollVotes: PlannedPost["pollVotes"] = [];
    if (options.length > 0) {
      const optionWeights = options.map(() => 0.3 + rng() ** 2 * 3);
      const pollCount = Math.min(audience.length, 5 + Math.floor(56 * rng() ** 1.8));
      shuffled(rng, audience)
        .slice(0, pollCount)
        .forEach((p, n) => {
          used.add(p.id);
          const option = pickWeighted(rng, options, (o) => optionWeights[options.indexOf(o)]);
          pollVotes.push({
            id: `${ID_PREFIX}pv_${pad(index, 3)}_${pad(n + 1, 2)}`,
            userId: p.id,
            optionId: option.id,
            createdAt: humanise(rng, createdAt + logDelay(rng, MINUTE, 3 * DAY), createdAt + 30_000, latest),
          });
        });
    }

    posts.push({
      id: postId,
      index,
      type: source.type,
      lang: source.lang,
      scope,
      authorId: author.id,
      institutionId: author.institutionId,
      body: source.body,
      riskScore: safety.riskScore,
      createdAt,
      options,
      comments,
      votes,
      pollVotes,
    });
  });

  return { posts, dropped, personasUsed: used.size, activeCampuses: activeCampuses.length };
}

/** Invariants the plan must hold before anything is written. */
function verify(posts: PlannedPost[], personaIds: Set<string>, now: number): string[] {
  const problems: string[] = [];
  for (const post of posts) {
    const people = [
      post.authorId,
      ...post.comments.flatMap((c) => [c.authorId, ...c.likes]),
      ...post.votes.map((v) => v.userId),
      ...post.pollVotes.map((v) => v.userId),
    ];
    if (people.some((id) => !personaIds.has(id))) problems.push(`${post.id}: uses a non-persona account`);
    if (post.comments.some((c) => c.authorId === post.authorId)) problems.push(`${post.id}: author comments on own post`);
    if (post.votes.some((v) => v.userId === post.authorId)) problems.push(`${post.id}: author votes on own post`);
    if (post.createdAt > now) problems.push(`${post.id}: post is in the future`);
    if (new Set(post.votes.map((v) => v.userId)).size !== post.votes.length) problems.push(`${post.id}: duplicate voter`);
    if (new Set(post.pollVotes.map((v) => v.userId)).size !== post.pollVotes.length)
      problems.push(`${post.id}: duplicate poll voter`);
    for (const c of post.comments) {
      const parent = c.parentId ? post.comments.find((x) => x.id === c.parentId) : null;
      if (c.createdAt > now) problems.push(`${c.id}: comment is in the future`);
      if (c.createdAt < post.createdAt + 5 * MINUTE) problems.push(`${c.id}: comment is too close to its post`);
      if (!c.parentId && c.createdAt > post.createdAt + 2 * DAY) problems.push(`${c.id}: comment is over 2 days after its post`);
      if (c.parentId && (!parent || c.createdAt <= parent.createdAt)) problems.push(`${c.id}: reply is not after its parent`);
      if (c.likes.includes(c.authorId)) problems.push(`${c.id}: author likes own comment`);
    }
  }
  return problems;
}

// ───────────────────────── database ─────────────────────────

type Sql = NeonQueryFunction<false, false>;

async function rows<T>(sql: Sql, text: string, params: unknown[] = []): Promise<T[]> {
  return (await sql.query(text, params)) as T[];
}

/** Seeded personas that no person has ever signed in to. */
async function loadPersonas(sql: Sql): Promise<Persona[]> {
  const found = await rows<{
    id: string;
    username: string;
    display_name: string;
    institution_id: string;
    institution_name: string;
    state: string;
    branch: string;
    has_avatar: boolean;
  }>(
    sql,
    `select u.id, u.username, u.display_name, u.institution_id, i.name as institution_name, i.state, u.branch,
            (u.avatar_url is not null) as has_avatar
       from user_profiles u
       join institutions i on i.id = u.institution_id
      where u.is_seeded = true
        and u.status = 'ACTIVE'
        and u.role = 'STUDENT'
        and u.branch is not null
        and u.display_name not like 'r/%'
        and u.email is null
        and u.last_seen_at is null
        and u.is_college_verified = false
        and u.github_user_id is null
        and i.state is not null
      order by u.id`
  );
  return found.map((r) => ({
    id: r.id,
    username: r.username,
    displayName: r.display_name,
    institutionId: r.institution_id,
    institutionName: r.institution_name,
    state: r.state,
    branch: r.branch,
    tier: r.username.startsWith("seed_") ? "C" : r.has_avatar ? "A" : "B",
  }));
}

/** Multi-row insert through unnest(), in chunks. Logs how many rows were actually inserted. */
async function insertRows(
  sql: Sql,
  label: string,
  statement: (source: string) => string,
  casts: string[],
  data: unknown[][]
): Promise<void> {
  let inserted = 0;
  for (let start = 0; start < data.length; start += CHUNK) {
    const chunk = data.slice(start, start + CHUNK);
    const columns = casts.map((_, col) => chunk.map((row) => row[col]));
    const source = `unnest(${casts.map((cast, n) => `$${n + 1}::${cast}[]`).join(", ")})`;
    const result = await rows<{ id: string }>(sql, `${statement(source)} on conflict do nothing returning id`, columns);
    inserted += result.length;
  }
  console.log(`  ${label}: ${inserted} inserted, ${data.length - inserted} already there or skipped`);
}

const iso = (ms: number) => new Date(ms).toISOString();

/** The author/voter must still be a seeded persona when the row is written. */
const SEEDED = (column: string) =>
  `exists (select 1 from user_profiles u where u.id = ${column} and u.is_seeded = true)`;

async function apply(sql: Sql, posts: PlannedPost[]) {
  const allComments = posts.flatMap((p) => p.comments);

  await insertRows(
    sql,
    "posts",
    (source) =>
      `insert into posts (id, author_id, institution_id, type, scope, body, status, risk_score, is_seeded, created_at, updated_at)
       select t.id, t.author_id, t.institution_id, t.type::post_type, t.scope::post_scope, t.body, 'PUBLISHED', t.risk, true, t.at, t.at
         from ${source} as t(id, author_id, institution_id, type, scope, body, risk, at)
        where ${SEEDED("t.author_id")}`,
    ["text", "text", "text", "text", "text", "text", "int", "timestamptz"],
    posts.map((p) => [p.id, p.authorId, p.institutionId, p.type, p.scope, p.body, p.riskScore, iso(p.createdAt)])
  );

  // Options are read back ordered by created_at, so each one is a millisecond after the last.
  await insertRows(
    sql,
    "poll options",
    (source) =>
      `insert into poll_options (id, post_id, text, created_at)
       select t.id, t.post_id, t.text, t.at from ${source} as t(id, post_id, text, at)
        where exists (select 1 from posts p where p.id = t.post_id and p.is_seeded = true)`,
    ["text", "text", "text", "timestamptz"],
    posts.flatMap((p) => p.options.map((o, n) => [o.id, p.id, o.text, iso(p.createdAt + n)]))
  );

  const commentStatement = (source: string) =>
    `insert into comments (id, post_id, author_id, parent_id, reply_to_user_id, body, status, created_at, updated_at)
     select t.id, t.post_id, t.author_id, t.parent_id, t.reply_to, t.body, 'PUBLISHED', t.at, t.at
       from ${source} as t(id, post_id, author_id, parent_id, reply_to, body, at)
      where ${SEEDED("t.author_id")}
        and exists (select 1 from posts p where p.id = t.post_id and p.is_seeded = true)
        and (t.parent_id is null or exists (select 1 from comments c where c.id = t.parent_id))`;
  const commentCasts = ["text", "text", "text", "text", "text", "text", "timestamptz"];
  const commentRow = (c: PlannedComment) => [
    c.id,
    c.postId,
    c.authorId,
    c.parentId,
    c.replyToUserId,
    c.body,
    iso(c.createdAt),
  ];
  await insertRows(sql, "comments", commentStatement, commentCasts, allComments.filter((c) => !c.parentId).map(commentRow));
  await insertRows(sql, "replies", commentStatement, commentCasts, allComments.filter((c) => c.parentId).map(commentRow));

  await insertRows(
    sql,
    "votes",
    (source) =>
      `insert into votes (id, post_id, user_id, value, created_at)
       select t.id, t.post_id, t.user_id, t.value, t.at from ${source} as t(id, post_id, user_id, value, at)
        where ${SEEDED("t.user_id")}
          and exists (select 1 from posts p where p.id = t.post_id and p.is_seeded = true)`,
    ["text", "text", "text", "int", "timestamptz"],
    posts.flatMap((p) => p.votes.map((v) => [v.id, p.id, v.userId, v.value, iso(v.createdAt)]))
  );

  await insertRows(
    sql,
    "poll votes",
    (source) =>
      `insert into poll_votes (id, post_id, option_id, user_id, created_at)
       select t.id, t.post_id, t.option_id, t.user_id, t.at from ${source} as t(id, post_id, option_id, user_id, at)
        where ${SEEDED("t.user_id")}
          and exists (select 1 from poll_options o where o.id = t.option_id)`,
    ["text", "text", "text", "text", "timestamptz"],
    posts.flatMap((p) => p.pollVotes.map((v) => [v.id, p.id, v.optionId, v.userId, iso(v.createdAt)]))
  );

  await insertRows(
    sql,
    "comment likes",
    (source) =>
      `insert into comment_votes (id, comment_id, user_id, value, created_at)
       select t.id, t.comment_id, t.user_id, 1, t.at from ${source} as t(id, comment_id, user_id, at)
        where ${SEEDED("t.user_id")}
          and exists (select 1 from comments c where c.id = t.comment_id)`,
    ["text", "text", "text", "timestamptz"],
    allComments.flatMap((c) =>
      c.likes.map((userId, n) => [
        `${c.id.replace("_c_", "_cv_")}_${n + 1}`,
        c.id,
        userId,
        iso(Math.min(c.createdAt + (n + 1) * 7 * MINUTE, Date.now() - 30_000)),
      ])
    )
  );

  // Counters are recomputed from the rows that exist, so a re-run cannot double count.
  await sql.query(
    `update comments c
        set likes_count = (select count(*) from comment_votes v where v.comment_id = c.id and v.value = 1),
            replies_count = (select count(*) from comments r where r.parent_id = c.id and r.status = 'PUBLISHED')
      where starts_with(c.id, $1)`,
    [ID_PREFIX]
  );
  console.log("  comments.likes_count and replies_count recomputed");

  // Same counters as scripts/db/backfill-post-engagement-stats.ts, for these posts only.
  const [{ exists }] = await rows<{ exists: boolean }>(
    sql,
    `select to_regclass('public.post_engagement_stats') is not null as exists`
  );
  if (!exists) {
    console.log("  post_engagement_stats is missing: skipped (ranking falls back to v2)");
    return;
  }
  await sql.query(
    `insert into post_engagement_stats (post_id, votes, comments, updated_at)
     select p.id,
            (select count(*) from votes v where v.post_id = p.id and v.value = 1)::int,
            (select count(*) from comments c where c.post_id = p.id and c.status = 'PUBLISHED')::int,
            greatest(p.created_at,
                     (select max(v.created_at) from votes v where v.post_id = p.id),
                     (select max(c.created_at) from comments c where c.post_id = p.id))
       from posts p
      where starts_with(p.id, $1)
     on conflict (post_id) do update set
       votes = greatest(post_engagement_stats.votes, excluded.votes),
       comments = greatest(post_engagement_stats.comments, excluded.comments),
       updated_at = greatest(post_engagement_stats.updated_at, excluded.updated_at)`,
    [ID_PREFIX]
  );
  console.log("  post_engagement_stats upserted for the seeded posts");
}

async function existingCounts(sql: Sql) {
  const [row] = await rows<Record<string, string>>(
    sql,
    `select (select count(*) from posts where starts_with(id, $1)) as posts,
            (select count(*) from comments where starts_with(id, $1)) as comments,
            (select count(*) from poll_options where starts_with(id, $1)) as poll_options,
            (select count(*) from votes where starts_with(id, $1)) as votes,
            (select count(*) from poll_votes where starts_with(id, $1)) as poll_votes,
            (select count(*) from comment_votes where starts_with(id, $1)) as comment_votes`,
    [ID_PREFIX]
  );
  return row;
}

async function rollback(sql: Sql, includeReal: boolean) {
  console.log("rows with this prefix before rollback:", await existingCounts(sql));

  // Deleting a post cascades to everything on it, including what real members added later.
  const [real] = await rows<{ comments: string; votes: string; poll_votes: string; comment_likes: string }>(
    sql,
    `select (select count(*) from comments c where starts_with(c.post_id, $1) and not starts_with(c.id, $1)) as comments,
            (select count(*) from votes v where starts_with(v.post_id, $1) and not starts_with(v.id, $1)) as votes,
            (select count(*) from poll_votes v where starts_with(v.post_id, $1) and not starts_with(v.id, $1)) as poll_votes,
            (select count(*) from comment_votes v where starts_with(v.comment_id, $1) and not starts_with(v.id, $1)) as comment_likes`,
    [ID_PREFIX]
  );
  const realTotal =
    Number(real.comments) + Number(real.votes) + Number(real.poll_votes) + Number(real.comment_likes);
  if (realTotal > 0) console.log("rows on these posts that this script did not write:", real);

  for (const table of ["comment_votes", "poll_votes", "votes"]) {
    await sql.query(`delete from ${table} where starts_with(id, $1)`, [ID_PREFIX]);
  }
  // Replies first, so a reply by a real member under a seeded comment is the only thing that can cascade.
  await sql.query(`delete from comments where starts_with(id, $1) and parent_id is not null`, [ID_PREFIX]);
  const keepTouched = realTotal > 0 && !includeReal;
  const untouched = `not exists (select 1 from comments c where c.post_id = posts.id)
                 and not exists (select 1 from votes v where v.post_id = posts.id and not starts_with(v.id, $1))
                 and not exists (select 1 from poll_votes v where v.post_id = posts.id and not starts_with(v.id, $1))`;
  if (keepTouched) {
    // Keep the seeded post, its poll options and the seeded comments that others replied to.
    await sql.query(
      `delete from comments where starts_with(id, $1)
          and not exists (select 1 from comments r where r.parent_id = comments.id)
          and not exists (select 1 from comment_votes v where v.comment_id = comments.id)`,
      [ID_PREFIX]
    );
    await sql.query(`delete from posts where starts_with(id, $1) and ${untouched}`, [ID_PREFIX]);
    console.log("Kept the seeded posts that real members interacted with. Pass --include-real-interactions to delete those too.");
  } else {
    await sql.query(`delete from comments where starts_with(id, $1)`, [ID_PREFIX]);
    await sql.query(`delete from poll_options where starts_with(id, $1)`, [ID_PREFIX]);
    await sql.query(`delete from posts where starts_with(id, $1)`, [ID_PREFIX]);
  }
  console.log("rows with this prefix after rollback:", await existingCounts(sql));
}

// ───────────────────────── report ─────────────────────────

function countBy<T>(items: T[], key: (item: T) => string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const item of items) out[key(item)] = (out[key(item)] ?? 0) + 1;
  return out;
}

function report(planned: ReturnType<typeof plan>, personas: Persona[], sampleCount: number) {
  const { posts, dropped } = planned;
  const comments = posts.flatMap((p) => p.comments);
  const votes = posts.flatMap((p) => p.votes);
  const hours = countBy(posts, (p) => pad(istHour(p.createdAt), 2));

  console.log(`personas eligible: ${personas.length} (tiers ${JSON.stringify(countBy(personas, (p) => p.tier))})`);
  console.log(`personas used: ${planned.personasUsed}, authors: ${new Set(posts.map((p) => p.authorId)).size}`);
  console.log(`campuses with activity: ${new Set(posts.map((p) => p.institutionId)).size} (active set ${planned.activeCampuses})`);
  console.log(`posts: ${posts.length} of ${SEED_POSTS.length} written`);
  console.log("  by type:", countBy(posts, (p) => p.type));
  console.log("  by language:", countBy(posts, (p) => p.lang));
  console.log("  by scope:", countBy(posts, (p) => p.scope));
  console.log("  with hashtags:", posts.filter((p) => /#[A-Za-z]/.test(p.body)).length);
  console.log("  with risk score > 0:", posts.filter((p) => p.riskScore > 0).length);
  console.log(
    "  by IST hour:",
    Object.keys(hours)
      .sort()
      .map((h) => `${h}h=${hours[h]}`)
      .join(" ")
  );
  console.log(`comments: ${comments.length} (top level ${comments.filter((c) => !c.parentId).length}, replies ${comments.filter((c) => c.parentId).length})`);
  console.log(`poll options: ${posts.reduce((n, p) => n + p.options.length, 0)}`);
  console.log(`votes: ${votes.length} (up ${votes.filter((v) => v.value === 1).length}, down ${votes.filter((v) => v.value === -1).length})`);
  console.log(`poll votes: ${posts.reduce((n, p) => n + p.pollVotes.length, 0)}`);
  console.log(`comment likes: ${comments.reduce((n, c) => n + c.likes.length, 0)}`);
  if (dropped.length > 0) console.log(`dropped by the safety check or limits (${dropped.length}):\n  ${dropped.join("\n  ")}`);

  const byId = new Map(personas.map((p) => [p.id, p]));
  const name = (id: string) => `@${byId.get(id)?.username}`;
  const stamp = (ms: number) => `${new Date(ms + IST_OFFSET).toISOString().slice(0, 16).replace("T", " ")} IST`;
  const samples = shuffled(Math.random, posts).slice(0, sampleCount);
  console.log(`\n${samples.length} random samples:`);
  for (const post of samples) {
    const author = byId.get(post.authorId);
    console.log(`\n[${post.id}] ${post.type} ${post.lang} ${post.scope} | ${stamp(post.createdAt)} | ${name(post.authorId)} (${author?.institutionName})`);
    console.log(`  ${post.body.replace(/\n/g, "\n  ")}`);
    if (post.options.length > 0) {
      const tally = countBy(post.pollVotes, (v) => v.optionId);
      console.log(`  options: ${post.options.map((o) => `${o.text} (${tally[o.id] ?? 0})`).join(" | ")}`);
    }
    console.log(`  upvotes ${post.votes.filter((v) => v.value === 1).length}, downvotes ${post.votes.filter((v) => v.value === -1).length}`);
    for (const c of post.comments) {
      console.log(`  ${c.parentId ? "    ↳" : "-"} ${name(c.authorId)} ${stamp(c.createdAt)} [${c.likes.length} likes]: ${c.body}`);
    }
  }
}

async function main() {
  const args = process.argv.slice(2);
  const doApply = args.includes("--apply");
  const doRollback = args.includes("--rollback");
  const sampleArg = args.find((a) => a.startsWith("--samples="));
  const sampleCount = sampleArg ? Number(sampleArg.split("=")[1]) || 10 : 10;
  if (doApply && doRollback) {
    console.error("Pass --apply or --rollback, not both.");
    process.exit(1);
  }

  loadLocalEnv();
  const url = process.env.DATABASE_URL ?? process.env.DB_URL;
  if (!url) {
    console.error("DATABASE_URL (or DB_URL) is not set.");
    process.exit(1);
  }
  const sql = neon(url);

  if (doRollback) {
    await rollback(sql, args.includes("--include-real-interactions"));
    return;
  }

  const now = Date.now();
  const personas = await loadPersonas(sql);
  if (personas.length < 50) {
    console.error(`Only ${personas.length} eligible seeded personas: not enough to seed activity.`);
    process.exit(1);
  }
  const planned = plan(personas, now);
  console.log(`seed activity ${doApply ? "[APPLY]" : "[dry run, no writes]"} prefix=${ID_PREFIX}`);
  report(planned, personas, doApply ? 0 : sampleCount);

  const problems = verify(planned.posts, new Set(personas.map((p) => p.id)), now);
  if (problems.length > 0) {
    console.error(`\n${problems.length} problem(s) in the plan, nothing written:\n  ${problems.slice(0, 20).join("\n  ")}`);
    process.exit(1);
  }
  console.log("\nplan checks passed: persona-only authors, no self comments or votes, no future timestamps, replies after parents");
  console.log("rows already in the database with this prefix:", await existingCounts(sql));

  if (!doApply) {
    console.log("\nDry run only. Re-run with --apply to write.");
    return;
  }
  const started = performance.now();
  await apply(sql, planned.posts);
  console.log(`done in ${((performance.now() - started) / 1000).toFixed(1)}s`);
  console.log("rows in the database with this prefix:", await existingCounts(sql));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

/**
 * Posts starter questions and polls to the worldwide feed, a few at a time.
 *
 * Guarantees:
 * - Authors are existing seeded personas at colleges outside India that no
 *   person has ever signed in to. No accounts are created. The INSERT re-checks
 *   this in SQL.
 * - Every post is written with is_seeded = true, so the feed labels it "Starter
 *   post" and keeps it out of Latest.
 * - Only the question is written. No comments, likes or poll votes are made up,
 *   and posts carry the real time they were written.
 * - Every body goes through runSafetyCheck; one that is not PUBLISHED stops the run.
 * - Ids are deterministic (`seedgs_2612_…`): a prompt is never posted twice, and
 *   --rollback removes only these rows.
 *
 * Usage:
 *   bun run scripts/db/seed-global-starters.ts                dry run (default): prints the next batch, no writes
 *   bun run scripts/db/seed-global-starters.ts --apply        write the next batch
 *   bun run scripts/db/seed-global-starters.ts --rollback     delete the ones no member has answered
 *
 * --count=N   prompts per batch (default 6). Running it every two or three days
 *             keeps the feed fresh; posting all of them at once does not.
 */
import { type NeonQueryFunction, neon } from "@neondatabase/serverless";

import { loadLocalEnv } from "../../src/server/platform/load-env";
import { runSafetyCheck } from "../../src/server/moderation/rules";
import { STARTER_PROMPTS, type StarterPrompt } from "./seed-global-starters-content";

const ID_PREFIX = "seedgs_2612_";
const DEFAULT_COUNT = 6;
const MIN_POLL_OPTIONS = 2;
const MAX_POLL_OPTIONS = 4;

type Sql = NeonQueryFunction<false, false>;

interface Persona {
  id: string;
  username: string;
  institution_name: string;
  country_code: string;
}

interface PlannedStarter {
  id: string;
  prompt: StarterPrompt;
  author: Persona;
  riskScore: number;
}

/** A seeded persona that no person has ever signed in to, at a college outside India. */
const PERSONA_WHERE = `u.is_seeded = true and u.is_ai = false and u.status = 'ACTIVE' and u.role = 'STUDENT'
  and u.email is null and u.last_seen_at is null and u.is_college_verified = false
  and u.github_user_id is null and i.country_code <> 'IN'`;

async function rows<T>(sql: Sql, text: string, params: unknown[] = []): Promise<T[]> {
  return (await sql.query(text, params)) as T[];
}

function loadPersonas(sql: Sql): Promise<Persona[]> {
  return rows<Persona>(
    sql,
    `select u.id, u.username, i.name as institution_name, i.country_code
       from user_profiles u join institutions i on i.id = u.institution_id
      where ${PERSONA_WHERE}
      order by md5(u.id)`
  );
}

const promptId = (index: number) => `${ID_PREFIX}p_${String(index + 1).padStart(3, "0")}`;

function checkPrompt(prompt: StarterPrompt, position: number): number {
  const options = prompt.options?.length;
  if (options !== undefined && (options < MIN_POLL_OPTIONS || options > MAX_POLL_OPTIONS)) {
    throw new Error(`Prompt ${position}: a poll needs ${MIN_POLL_OPTIONS} to ${MAX_POLL_OPTIONS} options.`);
  }
  const safety = runSafetyCheck({ body: [prompt.body, ...(prompt.options ?? [])].join("\n") });
  if (safety.status !== "PUBLISHED") throw new Error(`Prompt ${position}: ${safety.messages.join(" ")}`);
  return safety.riskScore;
}

/** One author per prompt: local prompts from their own country, the rest spread over all countries in turn. */
function planStarters(prompts: readonly StarterPrompt[], personas: readonly Persona[]): PlannedStarter[] {
  const countries = [...new Set(personas.map((p) => p.country_code))].sort();
  const used = new Set<string>();
  return prompts.map((prompt, index) => {
    const riskScore = checkPrompt(prompt, index + 1);
    const country = prompt.country ?? countries[index % countries.length];
    const author = personas.find((p) => p.country_code === country && !used.has(p.id));
    if (!author) throw new Error(`Prompt ${index + 1}: no unused persona left in ${country}.`);
    used.add(author.id);
    return { id: promptId(index), prompt, author, riskScore };
  });
}

/** The post and its poll options are written together, or not at all. */
async function writeStarter(sql: Sql, { id, prompt, author, riskScore }: PlannedStarter): Promise<boolean> {
  const options = prompt.options ?? [];
  const [inserted] = await sql.transaction([
    sql.query(
      `insert into posts (id, author_id, institution_id, type, scope, body, status, risk_score, is_seeded)
       select $1, u.id, u.institution_id, $3::post_type, 'GLOBAL'::post_scope, $4, 'PUBLISHED', $5::int, true
         from user_profiles u join institutions i on i.id = u.institution_id
        where u.id = $2 and ${PERSONA_WHERE}
       on conflict do nothing returning id`,
      [id, author.id, options.length > 0 ? "POLL" : "QUESTION", prompt.body, riskScore]
    ),
    // Options are read back ordered by created_at, so each one is a millisecond after the last.
    sql.query(
      `insert into poll_options (id, post_id, text, created_at)
       select t.id, $3, t.text, now() + t.n * interval '1 millisecond'
         from unnest($1::text[], $2::text[]) with ordinality as t(id, text, n)
        where exists (select 1 from posts p where p.id = $3 and p.is_seeded = true)
       on conflict do nothing`,
      [options.map((_, n) => `${id.replace("_p_", "_o_")}_${n + 1}`), options, id]
    ),
  ]);
  return (inserted as unknown[]).length > 0;
}

/** Deleting a post would take members' answers with it, so answered posts stay. */
async function rollback(sql: Sql): Promise<void> {
  const deleted = await rows<{ id: string }>(
    sql,
    `delete from posts p
      where starts_with(p.id, $1) and p.is_seeded = true
        and not exists (select 1 from comments c where c.post_id = p.id)
        and not exists (select 1 from votes v where v.post_id = p.id)
        and not exists (select 1 from poll_votes v where v.post_id = p.id)
        and not exists (select 1 from posts r where r.repost_of_id = p.id)
      returning p.id`,
    [ID_PREFIX]
  );
  const kept = await rows<{ id: string }>(sql, `select id from posts where starts_with(id, $1) order by id`, [
    ID_PREFIX,
  ]);
  console.log(`deleted ${deleted.length} starter posts`);
  if (kept.length > 0) console.log(`kept ${kept.length} that members answered: ${kept.map((r) => r.id).join(", ")}`);
}

function parseCount(args: readonly string[]): number {
  const raw = args.find((a) => a.startsWith("--count="))?.split("=")[1];
  if (raw === undefined) return DEFAULT_COUNT;
  const count = Number(raw);
  if (!Number.isInteger(count) || count < 1) throw new Error(`--count must be a whole number above 0, got "${raw}".`);
  return count;
}

function printStarter({ id, prompt, author }: PlannedStarter): void {
  const type = prompt.options ? "POLL" : "QUESTION";
  console.log(`\n[${id}] ${type} by @${author.username}, ${author.institution_name} (${author.country_code})`);
  console.log(`  ${prompt.body}`);
  if (prompt.options) console.log(`  options: ${prompt.options.join(" | ")}`);
}

function connect(): Sql {
  loadLocalEnv();
  const url = process.env.DATABASE_URL ?? process.env.DB_URL;
  if (!url) throw new Error("DATABASE_URL (or DB_URL) is not set.");
  return neon(url);
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const doApply = args.includes("--apply");
  const doRollback = args.includes("--rollback");
  if (doApply && doRollback) throw new Error("Pass --apply or --rollback, not both.");
  const count = parseCount(args);
  const sql = connect();
  if (doRollback) return rollback(sql);

  const [personas, existing] = await Promise.all([
    loadPersonas(sql),
    rows<{ id: string }>(sql, `select id from posts where starts_with(id, $1)`, [ID_PREFIX]),
  ]);
  const planned = planStarters(STARTER_PROMPTS, personas);
  const posted = new Set(existing.map((r) => r.id));
  const batch = planned.filter((s) => !posted.has(s.id)).slice(0, count);

  console.log(
    `global starters ${doApply ? "[APPLY]" : "[dry run, no writes]"}: ${planned.length} prompts, ${posted.size} already posted, ${personas.length} eligible personas`
  );
  for (const starter of batch) printStarter(starter);
  if (batch.length === 0) {
    console.log("Nothing left to post. Add prompts to seed-global-starters-content.ts.");
    return;
  }
  if (!doApply) {
    console.log(`\nDry run only. Re-run with --apply to post these ${batch.length}.`);
    return;
  }
  let written = 0;
  for (const starter of batch) if (await writeStarter(sql, starter)) written++;
  console.log(`\nposted ${written} of ${batch.length}`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});

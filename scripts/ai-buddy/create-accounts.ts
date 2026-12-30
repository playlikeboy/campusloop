/**
 * Create (or refresh) the AI persona accounts: Loopy, Byte, Scout, Chai, Dot.
 * Each is an `is_ai` profile on the placeholder campus with a bio that says it
 * is a CampusLoop AI. Safe to run more than once: existing AI rows are updated,
 * and the script refuses to touch a username that belongs to a real member.
 *
 * Needs drizzle/manual/0022_ai_buddy.sql applied first.
 *
 * Usage: bun run scripts/ai-buddy/create-accounts.ts [--dry-run]
 */
import { randomUUID } from "node:crypto";
import { neon } from "@neondatabase/serverless";
import { PERSONAS } from "../../src/server/ai-buddy/personas";
import { loadLocalEnv } from "../../src/server/platform/load-env";

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  loadLocalEnv();
  const url = process.env.DATABASE_URL ?? process.env.DB_URL;
  if (!url) throw new Error("DATABASE_URL (or DB_URL) is not set.");
  const sql = neon(url);

  const [hub] = (await sql`select id from institutions where slug = 'viewer-hub' or id = 'viewer-hub' limit 1`) as { id: string }[];
  if (!hub) throw new Error("Placeholder institution 'viewer-hub' not found.");

  for (const p of PERSONAS) {
    const [existing] = (await sql`select id, is_ai from user_profiles where username = ${p.username}`) as {
      id: string;
      is_ai: boolean;
    }[];
    if (existing && !existing.is_ai) {
      console.error(`@${p.username} belongs to a real member (${existing.id}). Skipped: rename the persona instead.`);
      continue;
    }
    if (dryRun) {
      console.log(`${existing ? "update" : "create"} @${p.username}`);
      continue;
    }
    if (existing) {
      await sql`update user_profiles set display_name = ${p.displayName}, bio = ${p.bio}, headline = ${p.headline},
        avatar_url = ${p.avatarUrl}, is_ai = true, is_seeded = false, onboarding_completed = true, status = 'ACTIVE',
        updated_at = now() where id = ${existing.id}`;
      console.log(`updated @${p.username} (${existing.id})`);
    } else {
      const id = randomUUID();
      await sql`insert into user_profiles (id, user_id, username, display_name, headline, bio, avatar_url, institution_id,
        onboarding_completed, role, status, is_ai, is_seeded, interests)
        values (${id}, ${`ai:${p.username}`}, ${p.username}, ${p.displayName}, ${p.headline}, ${p.bio}, ${p.avatarUrl},
        ${hub.id}, true, 'STUDENT', 'ACTIVE', true, false, ${JSON.stringify(p.topics)}::jsonb)`;
      console.log(`created @${p.username} (${id})`);
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

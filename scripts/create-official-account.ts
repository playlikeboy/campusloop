/**
 * Create (or refresh) the official @campusloop account that sends welcome DMs.
 * It has no login: it is a profile row only, like the AI persona accounts,
 * but it is not marked as AI. Safe to run more than once, and it refuses to
 * touch a @campusloop username that belongs to someone with a real login.
 *
 * Usage: bun run scripts/create-official-account.ts [--dry-run]
 */
import { randomUUID } from "node:crypto";
import { neon } from "@neondatabase/serverless";
import { loadLocalEnv } from "../src/server/platform/load-env";

const ACCOUNT = {
  username: "campusloop",
  displayName: "CampusLoop",
  headline: "Official CampusLoop account",
  bio: "The official CampusLoop account. Updates, welcomes and the occasional meme. Questions? Message @sh20raj.",
  avatarUrl: "/icons/icon-512x512.png",
  userId: "official:campusloop",
};

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  loadLocalEnv();
  const url = process.env.DATABASE_URL ?? process.env.DB_URL;
  if (!url) throw new Error("DATABASE_URL (or DB_URL) is not set.");
  const sql = neon(url);

  const [hub] = (await sql`select id from institutions where slug = 'viewer-hub' or id = 'viewer-hub' limit 1`) as { id: string }[];
  if (!hub) throw new Error("Placeholder institution 'viewer-hub' not found.");

  const [existing] = (await sql`select id, user_id from user_profiles where username = ${ACCOUNT.username}`) as {
    id: string;
    user_id: string | null;
  }[];
  if (existing && existing.user_id !== ACCOUNT.userId) {
    throw new Error(`@${ACCOUNT.username} already belongs to another account (${existing.id}). Nothing changed.`);
  }
  if (dryRun) {
    console.log(`${existing ? "update" : "create"} @${ACCOUNT.username}`);
    return;
  }
  if (existing) {
    await sql`update user_profiles set display_name = ${ACCOUNT.displayName}, headline = ${ACCOUNT.headline},
      bio = ${ACCOUNT.bio}, avatar_url = ${ACCOUNT.avatarUrl}, onboarding_completed = true, status = 'ACTIVE',
      updated_at = now() where id = ${existing.id}`;
    console.log(`updated @${ACCOUNT.username} (${existing.id})`);
  } else {
    const id = randomUUID();
    await sql`insert into user_profiles (id, user_id, username, display_name, headline, bio, avatar_url, institution_id,
      onboarding_completed, role, status, is_ai, is_seeded, interests)
      values (${id}, ${ACCOUNT.userId}, ${ACCOUNT.username}, ${ACCOUNT.displayName}, ${ACCOUNT.headline}, ${ACCOUNT.bio},
      ${ACCOUNT.avatarUrl}, ${hub.id}, true, 'STUDENT', 'ACTIVE', false, false, '[]'::jsonb)`;
    console.log(`created @${ACCOUNT.username} (${id})`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

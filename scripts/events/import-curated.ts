/**
 * Import researched, source-verified events and tidy existing ones.
 *
 * Idempotent: every curated record is upserted by its stable slug (`key`), or
 * by `updatesSlug` when it corrects an event that already exists. Nothing is
 * deleted. Re-running with the same data changes nothing new.
 *
 *   bun run scripts/events/import-curated.ts --dry-run
 *   bun run scripts/events/import-curated.ts
 *   bun run scripts/events/import-curated.ts --data scripts/events/data/other.json
 *
 * What it does, in order:
 *   1. Validates each record (src/lib/events/curated-import.ts).
 *   2. Inserts new events as the official CampusLoop account, linked to the
 *      host college when `institutionId` is set, else to the "viewer-hub"
 *      placeholder (the no-college institution that directories hide).
 *   3. Updates matching events. Events made by the official account get the
 *      verified facts; events made by anyone else only get empty fields filled.
 *   4. `hide`: sets visibility UNLISTED on listed duplicates (reversible).
 *   5. `relink`: moves listed events off a wrong fallback college.
 *      `retire`: marks listed official events COMPLETED (verified as over).
 *   6. Marks PUBLISHED events whose end date has passed as COMPLETED.
 *   7. Pings IndexNow for new and changed public pages when INDEXNOW_KEY is set.
 *
 * Requires drizzle/manual/0028_events_source_url.sql.
 */
// Timestamps are stored as UTC wall-clock values without a zone; the driver
// reads them in the process time zone, so pin it before anything loads.
process.env.TZ = "UTC";

import { readFileSync } from "node:fs";

import { neon } from "@neondatabase/serverless";

import {
  type CuratedEvent,
  canonicalUrl,
  finalDescription,
  findDuplicate,
  istDate,
  titleKey,
  validateCurated,
} from "../../src/lib/events/curated-import";
import { loadLocalEnv } from "../../src/server/platform/load-env";

const OFFICIAL_ORGANIZER_ID = "e446595b-d8fe-4376-9a53-d80f863dc3df";
const OFFICIAL_ORGANIZERS = new Set([OFFICIAL_ORGANIZER_ID, "bit_user_shaswat_raj"]);
const VIEWER_HUB_SLUG = "viewer-hub";
const SITE_URL = "https://campusloop.space";

type DataFile = {
  events: CuratedEvent[];
  hide?: { slug: string; reason: string }[];
  relink?: { slug: string; toInstitutionId?: string | null; reason: string }[];
  /** Official-account events verified as over (or never real as listed): marked COMPLETED. */
  retire?: { slug: string; reason: string }[];
};

type Row = {
  id: string;
  slug: string;
  title: string;
  start_date: Date;
  end_date: Date;
  organizer_profile_id: string;
  institution_id: string;
  status: string;
  visibility: string;
  meeting_url: string | null;
  venue: string | null;
  banner_url: string | null;
  registration_deadline: Date | null;
  source_url: string | null;
  [column: string]: unknown;
};

/** Same value for the purpose of deciding whether a column changes. */
function sameValue(before: unknown, after: unknown): boolean {
  if (after === null || after === undefined) return before === null || before === undefined;
  if (before === null || before === undefined) return false;
  if (after instanceof Date) return before instanceof Date && before.getTime() === after.getTime();
  return String(before) === String(after);
}

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const dataPath = arg("--data") ?? "scripts/events/data/curated-2026-12.json";
  loadLocalEnv();
  const url = process.env.DATABASE_URL ?? process.env.DB_URL;
  if (!url) throw new Error("DATABASE_URL (or DB_URL) is not set.");
  const sql = neon(url);

  const data = JSON.parse(readFileSync(dataPath, "utf8")) as DataFile;
  const now = new Date();
  console.log(`${dataPath}: ${data.events.length} curated record(s)${dryRun ? " [DRY RUN]" : ""}`);

  const [hub] = (await sql`select id from institutions where slug = ${VIEWER_HUB_SLUG}`) as { id: string }[];
  if (!hub) throw new Error("viewer-hub institution missing");

  const instIds = [...new Set(data.events.map((e) => e.institutionId).filter(Boolean))] as string[];
  const knownInst = new Set(
    ((await sql`select id from institutions where id = any(${instIds})`) as { id: string }[]).map((r) => r.id)
  );

  if (new Date(0).getTimezoneOffset() !== 0) throw new Error("Run with TZ=UTC");
  const rows = (await sql`select * from events`) as Row[];
  const refs = rows.map((r) => ({ id: r.id, slug: r.slug, title: r.title, startDate: r.start_date, sourceUrl: r.source_url }));

  const inserted: string[] = [];
  const updated: { slug: string; fields: string[] }[] = [];
  const invalid: { key: string; errors: string[] }[] = [];
  const unchanged: string[] = [];
  const pingPaths: string[] = [];
  const seenKeys = new Set<string>();
  const possible: string[] = [];

  for (const ev of data.events) {
    const errors = validateCurated(ev);
    if (ev.institutionId && !knownInst.has(ev.institutionId)) errors.push(`unknown institutionId ${ev.institutionId}`);
    if (seenKeys.has(ev.key)) errors.push("duplicate key in data file");
    seenKeys.add(ev.key);
    if (errors.length) {
      invalid.push({ key: ev.key, errors });
      continue;
    }

    const start = istDate(ev.startDate);
    const end = istDate(ev.endDate, true);
    const deadline = ev.registrationDeadline ? istDate(ev.registrationDeadline, true) : null;
    const regUrl = canonicalUrl(ev.registrationUrl) ? ev.registrationUrl!.trim() : ev.sourceUrl.trim();
    const facts = {
      title: ev.title.trim(),
      tagline: ev.tagline?.trim() || null,
      description: finalDescription(ev),
      banner_url: ev.bannerUrl?.trim() || null,
      club_name: ev.clubName.trim(),
      institution_id: ev.institutionId || hub.id,
      event_type: ev.eventType,
      mode: ev.mode,
      venue: ev.mode === "ONLINE" ? ev.venue?.trim() || "Online" : ev.venue?.trim() || null,
      meeting_url: regUrl,
      start_date: start,
      end_date: end,
      registration_deadline: deadline,
      participation_type: ev.participationType ?? "BOTH",
      min_team_size: ev.minTeamSize ?? null,
      max_team_size: ev.maxTeamSize ?? null,
      is_paid: Boolean(ev.isPaid),
      entry_fee: ev.entryFee?.trim() || null,
      prizes_description: ev.prizesDescription?.trim() || null,
      source_url: ev.sourceUrl.trim(),
    };

    const dup = findDuplicate(ev, refs);
    if (!dup) {
      // Same first word of the title within 120 days: probably the same event
      // under a different name. Report it so the data file can set updatesSlug.
      const first = titleKey(ev.title).split(" ")[0];
      const near = refs.filter(
        (r) =>
          first.length >= 4 &&
          titleKey(r.title).split(" ")[0] === first &&
          Math.abs(r.startDate.getTime() - start.getTime()) <= 120 * 24 * 60 * 60 * 1000
      );
      if (near.length) possible.push(`${ev.key} ~ ${near.map((r) => r.slug).join(", ")}`);
      const slugTaken = rows.some((r) => r.slug === ev.key);
      if (slugTaken) {
        invalid.push({ key: ev.key, errors: ["slug already used by an unrelated event"] });
        continue;
      }
      inserted.push(ev.key);
      pingPaths.push(`/e/${ev.key}`);
      if (!dryRun) {
        await sql`
          insert into events (
            id, slug, title, tagline, description, banner_url, club_name, organizer_profile_id, institution_id,
            eligible_institution_ids, event_type, mode, venue, meeting_url, start_date, end_date,
            registration_deadline, participation_type, min_team_size, max_team_size, is_paid, entry_fee,
            prizes_description, perks, loop_points_reward, status, visibility, source_url, created_at, updated_at
          ) values (
            ${`cur_${ev.key}`}, ${ev.key}, ${facts.title}, ${facts.tagline}, ${facts.description}, ${facts.banner_url},
            ${facts.club_name}, ${OFFICIAL_ORGANIZER_ID}, ${facts.institution_id}, ${JSON.stringify(["ALL"])}::jsonb,
            ${facts.event_type}, ${facts.mode}, ${facts.venue}, ${facts.meeting_url}, ${facts.start_date.toISOString()}::timestamp,
            ${facts.end_date.toISOString()}::timestamp, ${facts.registration_deadline?.toISOString() ?? null}::timestamp,
            ${facts.participation_type}, ${facts.min_team_size}, ${facts.max_team_size}, ${facts.is_paid}, ${facts.entry_fee},
            ${facts.prizes_description}, ${JSON.stringify(["Loop Points"])}::jsonb, 25,
            ${end < now ? "COMPLETED" : "PUBLISHED"}, 'PUBLIC', ${facts.source_url}, now(), now()
          ) on conflict (slug) do nothing`;
      }
      continue;
    }

    const row = rows.find((r) => r.id === dup.id)!;
    const official = OFFICIAL_ORGANIZERS.has(row.organizer_profile_id);
    // Official rows take the verified facts; user rows only get blanks filled.
    const candidate: Record<string, unknown> = official
      ? facts
      : {
          ...(row.meeting_url ? {} : { meeting_url: facts.meeting_url }),
          ...(row.venue ? {} : { venue: facts.venue }),
          ...(row.banner_url ? {} : { banner_url: facts.banner_url }),
          ...(row.registration_deadline ? {} : { registration_deadline: facts.registration_deadline }),
          ...(row.source_url ? {} : { source_url: facts.source_url }),
        };
    // Official rows keep their institution when the record has no host college,
    // and reopen or close with the verified dates.
    if (official && !ev.institutionId) delete candidate.institution_id;
    if (official && row.status !== "CANCELLED" && row.status !== "DRAFT") {
      candidate.status = end < now ? "COMPLETED" : "PUBLISHED";
    }
    // Official rows: the verified record replaces seeded facts, so an
    // unverified prize, fee or deadline (null in the record) is cleared too.
    // A missing banner never wipes one that is already there.
    if (official && !candidate.banner_url) delete candidate.banner_url;
    const fields = Object.keys(candidate).filter((k) => !sameValue(row[k], candidate[k]));
    if (fields.length === 0) {
      unchanged.push(row.slug);
      continue;
    }
    updated.push({ slug: row.slug, fields });
    pingPaths.push(`/e/${row.slug}`);
    if (!dryRun) {
      const set = Object.fromEntries(fields.map((f) => [f, candidate[f]]));
      const cols = Object.keys(set);
      const assignments = cols.map((c, i) => `${c} = $${i + 2}`).join(", ");
      const values = cols.map((c) => {
        const v = set[c];
        return v instanceof Date ? v.toISOString().replace("Z", "") : v;
      });
      await sql.query(`update events set ${assignments}, updated_at = now() where id = $1`, [row.id, ...values]);
    }
  }

  // Duplicates: hide, never delete.
  const hidden: string[] = [];
  for (const h of data.hide ?? []) {
    const row = rows.find((r) => r.slug === h.slug);
    if (!row || row.visibility === "UNLISTED") continue;
    hidden.push(`${h.slug} (${h.reason})`);
    if (!dryRun) await sql`update events set visibility = 'UNLISTED', updated_at = now() where id = ${row.id}`;
  }

  // Events that were filed under a fallback college.
  const relinked: string[] = [];
  for (const r of data.relink ?? []) {
    const row = rows.find((x) => x.slug === r.slug);
    const target = r.toInstitutionId || hub.id;
    if (!row || row.institution_id === target) continue;
    relinked.push(`${r.slug} (${r.reason})`);
    if (!dryRun) await sql`update events set institution_id = ${target}, updated_at = now() where id = ${row.id}`;
  }

  const retired: string[] = [];
  for (const r of data.retire ?? []) {
    const row = rows.find((x) => x.slug === r.slug);
    if (!row || row.status !== "PUBLISHED" || !OFFICIAL_ORGANIZERS.has(row.organizer_profile_id)) continue;
    retired.push(`${r.slug} (${r.reason})`);
    if (!dryRun) await sql`update events set status = 'COMPLETED', updated_at = now() where id = ${row.id}`;
  }

  // Lifecycle: past events still shown as live.
  const past = rows.filter((r) => r.status === "PUBLISHED" && r.end_date < now);
  const pastAfterUpdate = past.filter((r) => !data.events.some((e) => (e.updatesSlug ?? e.key) === r.slug && istDate(e.endDate, true) >= now));
  if (!dryRun && pastAfterUpdate.length) {
    await sql`update events set status = 'COMPLETED', updated_at = now()
              where id = any(${pastAfterUpdate.map((r) => r.id)}) and status = 'PUBLISHED' and end_date < now()`;
  }

  console.log(`\nInserted (${inserted.length}):`);
  for (const k of inserted) console.log(`  + ${k}`);
  console.log(`\nUpdated (${updated.length}):`);
  for (const u of updated) console.log(`  ~ ${u.slug}: ${u.fields.join(", ")}`);
  console.log(`\nUnchanged (${unchanged.length}): ${unchanged.join(", ")}`);
  console.log(`\nInvalid / skipped (${invalid.length}):`);
  for (const i of invalid) console.log(`  ! ${i.key}: ${i.errors.join("; ")}`);
  console.log(`\nPossible duplicates inserted as new (${possible.length}):`);
  for (const p of possible) console.log(`  ? ${p}`);
  console.log(`\nHidden duplicates (${hidden.length}):`);
  for (const h of hidden) console.log(`  - ${h}`);
  console.log(`\nRelinked to correct institution (${relinked.length}):`);
  for (const r of relinked) console.log(`  > ${r}`);
  console.log(`\nRetired as COMPLETED (${retired.length}):`);
  for (const r of retired) console.log(`  x ${r}`);
  console.log(`\nMarked COMPLETED (${pastAfterUpdate.length}): ${pastAfterUpdate.map((r) => r.slug).join(", ")}`);

  const key = process.env.INDEXNOW_KEY;
  if (dryRun || !key || pingPaths.length === 0) {
    console.log(`\nIndexNow: skipped (${dryRun ? "dry run" : !key ? "INDEXNOW_KEY not set" : "nothing changed"}); ${pingPaths.length} path(s).`);
  } else {
    const host = new URL(SITE_URL).host;
    const urlList = [...new Set([...pingPaths, "/events"])].map((p) => new URL(p, SITE_URL).toString());
    const res = await fetch("https://api.indexnow.org/indexnow", {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify({ host, key, keyLocation: `${SITE_URL}/${key}.txt`, urlList }),
    });
    console.log(`\nIndexNow: HTTP ${res.status} for ${urlList.length} URL(s).`);
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });

#!/usr/bin/env bun
/**
 * Builds the static catalog behind /play/games.
 *
 *   bun run scripts/games/import-games.ts            # download and write the catalog
 *   bun run scripts/games/import-games.ts --dry      # print the counts only
 *   bun run scripts/games/import-games.ts --target=1200
 *
 * Source: the GameMonetize publisher feed (rss.gamemonetize.com), a catalog
 * that GameMonetize publishes for third-party sites to embed. It needs no
 * account. Games are embedded from their host in an iframe; nothing is
 * copied or re-hosted. Registering campusloop.space as a publisher in their
 * dashboard is optional and only adds ad revenue share.
 *
 * Every row goes through `src/lib/games/filter.ts`: adult, gambling and
 * gory titles are dropped, so are knock-offs that use someone else's
 * trademark, rows with no https embed URL or thumbnail, weak descriptions
 * and duplicate titles. To remove one game by hand, add its slug to
 * `scripts/games/blocklist.txt` and run this script again. The output is one
 * compact JSON file because it ships inside the Worker bundle.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import {
  blockReason,
  clampSentence,
  cleanFeedText,
  cleanTags,
  embedKey,
  GAME_CATEGORIES,
  type GameCategorySlug,
  gameSlug,
  isCleanTitle,
  mapCategory,
  RESERVED_GAME_SLUGS,
  tidyTitle,
  titleKey,
} from "../../src/lib/games/filter";

type FeedRow = {
  id: string;
  title: string;
  description: string;
  instructions: string;
  url: string;
  category: string;
  tags: string;
  thumb: string;
  width: string;
  height: string;
};

/** One catalog row. Keys are single letters to keep the bundled file small. */
type CatalogRow = {
  /** Feed id. */
  i: number;
  /** Slug, unique in the catalog. */
  s: string;
  /** Title. */
  t: string;
  /** Description, plain text, 100 to 480 characters. */
  d: string;
  /** How to play, when the feed gives instructions. */
  h?: string;
  /** Category slug. */
  c: GameCategorySlug;
  /** Up to 5 tags. */
  g: string[];
  /** Game key: builds both the embed URL and the thumbnail URL. */
  k: string;
  /** Native width and height of the game. */
  x: number;
  y: number;
  /** 1 when the feed lists the game as playable on phones. */
  m: 0 | 1;
};

const FEED = "https://rss.gamemonetize.com/rssfeed.php?format=json&category=All&company=All&amount=All";
const OUT = join(process.cwd(), "src/server/data/games/catalog.json");
/** Hand-kept list of slugs to leave out, one per line. Lines starting with # are comments. */
const BLOCKLIST = join(process.cwd(), "scripts/games/blocklist.txt");
const DRY = process.argv.includes("--dry");
const TARGET = Number(process.argv.find((a) => a.startsWith("--target="))?.split("=")[1] ?? 1400);
/** No category may fill more than this share of the catalog. */
const MAX_CATEGORY_SHARE = 0.2;
const DESCRIPTION_MIN = 100;
const DESCRIPTION_MAX = 480;
const HOW_TO_MAX = 260;

async function fetchFeed(type: "html5" | "mobile", popularity: "bestgames" | "mostplayed"): Promise<FeedRow[]> {
  const url = `${FEED}&type=${type}&popularity=${popularity}`;
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, { headers: { "user-agent": "games-catalog-import/1.0", accept: "application/json" } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const rows = (await res.json()) as FeedRow[];
      if (!Array.isArray(rows) || rows.length === 0) throw new Error("empty feed");
      console.log(`  ${type}/${popularity}: ${rows.length} rows`);
      return rows;
    } catch (e) {
      if (attempt === 3) throw new Error(`Feed ${type}/${popularity} failed: ${(e as Error).message}`);
      await new Promise((r) => setTimeout(r, 1500 * attempt));
    }
  }
}

function toRow(raw: FeedRow, mobileKeys: Set<string>, blockedSlugs: Set<string>): CatalogRow | string {
  const key = embedKey(raw.url ?? "", raw.thumb ?? "");
  if (!key) return "no https embed or thumbnail";

  const title = tidyTitle(cleanFeedText(raw.title));
  if (!isCleanTitle(title)) return "title";

  const fullDescription = cleanFeedText(raw.description);
  const blocked = blockReason(title, raw.tags ?? "", `${fullDescription} ${raw.instructions ?? ""}`);
  if (blocked) return blocked;
  if (fullDescription.length < DESCRIPTION_MIN) return "short description";
  // A description that only repeats the title says nothing about the game.
  if (titleKey(fullDescription).length < titleKey(title).length + 60) return "short description";

  const slug = gameSlug(title);
  if (slug.length < 3 || RESERVED_GAME_SLUGS.has(slug)) return "title";
  if (blockedSlugs.has(slug)) return "blocklist";

  const width = Number(raw.width);
  const height = Number(raw.height);
  if (!(width >= 240 && width <= 2560 && height >= 240 && height <= 2560)) return "size";

  const tags = cleanTags(raw.tags ?? "");
  const howTo = cleanFeedText(raw.instructions);
  const row: CatalogRow = {
    i: Number(raw.id),
    s: slug,
    t: title,
    d: clampSentence(fullDescription, DESCRIPTION_MAX),
    c: mapCategory(raw.category ?? "", tags),
    g: tags,
    k: key,
    x: width,
    y: height,
    m: mobileKeys.has(key) ? 1 : 0,
  };
  if (howTo.length >= 12 && titleKey(howTo) !== titleKey(fullDescription)) row.h = clampSentence(howTo, HOW_TO_MAX);
  return row;
}

async function main() {
  console.log("Downloading GameMonetize publisher feeds");
  const [best, mobileBest, most, mobileMost] = await Promise.all([
    fetchFeed("html5", "bestgames"),
    fetchFeed("mobile", "bestgames"),
    fetchFeed("html5", "mostplayed"),
    fetchFeed("mobile", "mostplayed"),
  ]);

  const mobileKeys = new Set<string>();
  for (const raw of [...mobileBest, ...mobileMost]) {
    const key = embedKey(raw.url ?? "", raw.thumb ?? "");
    if (key) mobileKeys.add(key);
  }

  const blockedSlugs = new Set(
    existsSync(BLOCKLIST)
      ? readFileSync(BLOCKLIST, "utf8")
          .split("\n")
          .map((line) => line.trim())
          .filter((line) => line && !line.startsWith("#"))
      : []
  );

  // "Best games" first, then "most played": that order is the catalog rank.
  const dropped = new Map<string, number>();
  const seenKeys = new Set<string>();
  const seenTitles = new Set<string>();
  const seenSlugs = new Set<string>();
  const kept: CatalogRow[] = [];
  const drop = (why: string) => dropped.set(why, (dropped.get(why) ?? 0) + 1);

  for (const raw of [...best, ...mobileBest, ...most, ...mobileMost]) {
    const rawKey = embedKey(raw.url ?? "", raw.thumb ?? "");
    if (rawKey && seenKeys.has(rawKey)) continue;
    if (rawKey) seenKeys.add(rawKey);

    const row = toRow(raw, mobileKeys, blockedSlugs);
    if (typeof row === "string") {
      drop(row);
      continue;
    }
    const tKey = titleKey(row.t);
    if (seenTitles.has(tKey) || seenSlugs.has(row.s)) {
      drop("duplicate title");
      continue;
    }
    seenTitles.add(tKey);
    seenSlugs.add(row.s);
    kept.push(row);
  }

  const cap = Math.ceil(TARGET * MAX_CATEGORY_SHARE);
  const perCategory = new Map<GameCategorySlug, number>();
  const catalog: CatalogRow[] = [];
  for (const row of kept) {
    if (catalog.length === TARGET) break;
    const n = perCategory.get(row.c) ?? 0;
    if (n >= cap) continue;
    perCategory.set(row.c, n + 1);
    catalog.push(row);
  }

  console.log(`\nUnique feed games: ${seenKeys.size}. Passed the filters: ${kept.length}. In the catalog: ${catalog.length}.`);
  console.log("Dropped:");
  for (const [why, n] of [...dropped].sort((a, b) => b[1] - a[1])) console.log(`  ${why}: ${n}`);
  console.log("Per category:");
  for (const { slug, name } of GAME_CATEGORIES) console.log(`  ${name}: ${perCategory.get(slug) ?? 0}`);
  console.log(`Mobile friendly: ${catalog.filter((r) => r.m).length}. With how-to-play text: ${catalog.filter((r) => r.h).length}.`);

  if (catalog.length < 1000) throw new Error(`Only ${catalog.length} games passed; refusing to write a thin catalog.`);

  // One row per line: small on disk and a readable diff when the feed changes.
  const json = `[\n${catalog.map((row) => JSON.stringify(row)).join(",\n")}\n]\n`;
  console.log(`Catalog size: ${(Buffer.byteLength(json) / 1024).toFixed(0)} KB`);
  if (DRY) return;
  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, json);
  console.log(`Wrote ${OUT}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

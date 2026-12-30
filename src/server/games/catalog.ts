/**
 * Read side of the embeddable games catalog (/play/games).
 *
 * The catalog is a static JSON file written by `scripts/games/import-games.ts`
 * and bundled with the server. Import this module from server components and
 * route handlers only, so the file never reaches the browser.
 */
import rows from "@/server/data/games/catalog.json";
import { clampText } from "@/lib/seo/describe";
import { GAME_CATEGORIES, type GameCategorySlug, gameEmbedUrl, gameThumbUrl } from "@/lib/games/filter";

export const GAMES_PATH = "/play/games";
export const GAMES_PER_PAGE = 36;
/** Game pages with less description text than this are not indexed (thin content). */
export const INDEXABLE_DESCRIPTION_MIN = 80;
/** Thumbnails in the feed are all 512x384. */
export const GAME_THUMB_WIDTH = 512;
export const GAME_THUMB_HEIGHT = 384;

export type Game = {
  id: number;
  slug: string;
  title: string;
  /** Full description from the feed, plain text. */
  description: string;
  /** One or two lines for cards and meta tags, 160 characters at most. */
  summary: string;
  howToPlay: string | null;
  category: GameCategorySlug;
  categoryName: string;
  tags: string[];
  thumb: string;
  embedUrl: string;
  width: number;
  height: number;
  mobile: boolean;
};

type Row = {
  i: number;
  s: string;
  t: string;
  d: string;
  h?: string;
  c: string;
  g: string[];
  k: string;
  x: number;
  y: number;
  m: number;
};

const CATEGORY_NAME = new Map<string, string>(GAME_CATEGORIES.map((c) => [c.slug, c.name]));

function toGame(row: Row): Game {
  return {
    id: row.i,
    slug: row.s,
    title: row.t,
    description: row.d,
    summary: clampText(row.d, 160),
    howToPlay: row.h ?? null,
    category: row.c as GameCategorySlug,
    categoryName: CATEGORY_NAME.get(row.c) ?? "Arcade",
    tags: row.g,
    thumb: gameThumbUrl(row.k),
    embedUrl: gameEmbedUrl(row.k),
    width: row.x,
    height: row.y,
    mobile: row.m === 1,
  };
}

const GAMES: Game[] = (rows as Row[]).map(toGame);
const BY_SLUG = new Map(GAMES.map((g) => [g.slug, g]));
const BY_CATEGORY = new Map<GameCategorySlug, Game[]>();
for (const game of GAMES) {
  const list = BY_CATEGORY.get(game.category);
  if (list) list.push(game);
  else BY_CATEGORY.set(game.category, [game]);
}

export const TOTAL_GAMES = GAMES.length;

/** "1,400+" from 1,437: a round number that stays true as the catalog changes. */
export function roundedGameCount(total = TOTAL_GAMES): string {
  const step = total >= 1000 ? 100 : 10;
  return `${(Math.floor(total / step) * step).toLocaleString("en-IN")}+`;
}

export function allGames(): Game[] {
  return GAMES;
}

export function getGame(slug: string): Game | null {
  return BY_SLUG.get(slug) ?? null;
}

export type GameCategory = { slug: GameCategorySlug; name: string; count: number };

/** Categories that have games, in display order. */
export function gameCategories(): GameCategory[] {
  return GAME_CATEGORIES.map((c) => ({ ...c, count: BY_CATEGORY.get(c.slug)?.length ?? 0 })).filter((c) => c.count > 0);
}

export function getGameCategory(slug: string): GameCategory | null {
  return gameCategories().find((c) => c.slug === slug) ?? null;
}

export function gamesInCategory(slug: GameCategorySlug): Game[] {
  return BY_CATEGORY.get(slug) ?? [];
}

/** Reads `?page=`; anything that is not a whole number from 1 up becomes 1. */
export function parsePage(value: string | string[] | undefined): number {
  const raw = Array.isArray(value) ? value[0] : value;
  if (!raw || !/^\d{1,4}$/.test(raw)) return 1;
  return Math.max(1, Number(raw));
}

export type GamePage = { games: Game[]; page: number; pages: number; total: number };

export function paginate(list: Game[], page: number, perPage = GAMES_PER_PAGE): GamePage {
  const pages = Math.max(1, Math.ceil(list.length / perPage));
  const safe = Math.min(Math.max(1, page), pages);
  return { games: list.slice((safe - 1) * perPage, safe * perPage), page: safe, pages, total: list.length };
}

/** Lower-cased search text with punctuation removed. At most 60 characters are used. */
export function normalizeQuery(value: string | string[] | undefined): string {
  const raw = Array.isArray(value) ? value[0] : value;
  return (raw ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60);
}

/**
 * Every word of the query must appear in the title, tags or category.
 * Title matches come first, then catalog order.
 */
export function searchGames(query: string, list: Game[] = GAMES): Game[] {
  const words = normalizeQuery(query).split(" ").filter(Boolean);
  if (words.length === 0) return list;
  const inTitle: Game[] = [];
  const elsewhere: Game[] = [];
  for (const game of list) {
    const title = game.title.toLowerCase();
    const rest = `${game.tags.join(" ")} ${game.categoryName.toLowerCase()}`;
    if (words.every((w) => title.includes(w))) inTitle.push(game);
    else if (words.every((w) => title.includes(w) || rest.includes(w))) elsewhere.push(game);
  }
  return [...inTitle, ...elsewhere];
}

/** Other games from the same category, picked around this game's place in the list. */
export function relatedGames(game: Game, count = 8): Game[] {
  const list = gamesInCategory(game.category);
  const at = list.findIndex((g) => g.slug === game.slug);
  const out: Game[] = [];
  for (let step = 1; out.length < count && step < list.length; step++) {
    out.push(list[(at + step) % list.length]);
  }
  return out;
}

/** Top games taken in turn from each category, so the row is a mix. */
export function featuredGames(count = 12): Game[] {
  const lists = gameCategories().map((c) => gamesInCategory(c.slug));
  const out: Game[] = [];
  for (let depth = 0; out.length < count; depth++) {
    let added = false;
    for (const list of lists) {
      // Phones are most of the traffic: only feature games the feed marks as mobile friendly.
      const pick = list.filter((g) => g.mobile)[depth];
      if (!pick) continue;
      out.push(pick);
      added = true;
      if (out.length === count) break;
    }
    if (!added) break;
  }
  return out;
}

export function isIndexableGame(game: Game): boolean {
  return game.description.length >= INDEXABLE_DESCRIPTION_MIN;
}

export function gamePath(slug: string): string {
  return `${GAMES_PATH}/${slug}`;
}

export function gameCategoryPath(slug: string): string {
  return `${GAMES_PATH}/category/${slug}`;
}

/** Listing URL with its query. Page 1 has no `?page=` so it has a single URL. */
export function gameListHref(base: string, page: number, q?: string): string {
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return query ? `${base}?${query}` : base;
}

/** Page numbers to link, with gaps: [1, "gap", 4, 5, 6, "gap", 12]. */
export function pageWindow(page: number, pages: number): Array<number | "gap"> {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1);
  const out: Array<number | "gap"> = [1];
  const from = Math.max(2, Math.min(page - 1, pages - 3));
  const to = Math.min(pages - 1, Math.max(page + 1, 4));
  if (from > 2) out.push("gap");
  for (let n = from; n <= to; n++) out.push(n);
  if (to < pages - 1) out.push("gap");
  out.push(pages);
  return out;
}

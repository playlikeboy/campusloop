/** URLs and page numbers for the games catalogue. Safe to import in the browser. */
export const GAMES_PATH = "/play/games";

/** Thumbnails in the feed are all 512x384. */
export const GAME_THUMB_WIDTH = 512;
export const GAME_THUMB_HEIGHT = 384;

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

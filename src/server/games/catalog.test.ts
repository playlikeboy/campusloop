import { describe, expect, it } from "vitest";
import { allGames, featuredGames, gameCategories, GAMES_PER_PAGE, gamesInCategory, getGame, isIndexableGame, normalizeQuery, paginate, parsePage, relatedGames, roundedGameCount, searchGames, TOTAL_GAMES } from "./catalog";
import { gameListHref, pageWindow } from "@/lib/games/paths";
import { blockReason, GAME_EMBED_HOST, GAME_THUMB_HOST, RESERVED_GAME_SLUGS } from "@/lib/games/filter";

describe("games catalog file", () => {
  const games = allGames();

  it("has at least 1000 games with unique slugs, titles and ids", () => {
    expect(TOTAL_GAMES).toBeGreaterThanOrEqual(1000);
    expect(new Set(games.map((g) => g.slug)).size).toBe(games.length);
    expect(new Set(games.map((g) => g.title.toLowerCase())).size).toBe(games.length);
    expect(new Set(games.map((g) => g.embedUrl)).size).toBe(games.length);
  });

  it("only holds https URLs on the feed's hosts, safe slugs and capped fields", () => {
    for (const g of games) {
      expect(new URL(g.embedUrl).protocol).toBe("https:");
      expect(new URL(g.embedUrl).host).toBe(GAME_EMBED_HOST);
      expect(new URL(g.thumb).host).toBe(GAME_THUMB_HOST);
      expect(g.slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      expect(RESERVED_GAME_SLUGS.has(g.slug)).toBe(false);
      expect(g.summary.length).toBeLessThanOrEqual(160);
      expect(g.tags.length).toBeLessThanOrEqual(5);
      expect(g.width).toBeGreaterThan(0);
      expect(g.height).toBeGreaterThan(0);
    }
  });

  it("holds nothing the import filter blocks", () => {
    const blocked = games.filter((g) => blockReason(g.title, g.tags.join(", "), `${g.description} ${g.howToPlay ?? ""}`));
    expect(blocked.map((g) => g.title)).toEqual([]);
  });

  it("gives every game enough text to be indexed", () => {
    expect(games.filter((g) => !isIndexableGame(g))).toHaveLength(0);
  });
});

describe("lookups", () => {
  it("finds a game by slug and returns null for unknown slugs", () => {
    const first = allGames()[0];
    expect(getGame(first.slug)?.title).toBe(first.title);
    expect(getGame("no-such-game-here")).toBeNull();
  });

  it("category counts add up to the catalog", () => {
    const categories = gameCategories();
    expect(categories.reduce((n, c) => n + c.count, 0)).toBe(TOTAL_GAMES);
    for (const c of categories) expect(gamesInCategory(c.slug)).toHaveLength(c.count);
  });

  it("related games share the category and never include the game itself", () => {
    const game = allGames()[10];
    const related = relatedGames(game, 8);
    expect(related).toHaveLength(8);
    expect(related.every((g) => g.category === game.category && g.slug !== game.slug)).toBe(true);
  });

  it("features a mixed, mobile-friendly dozen", () => {
    const featured = featuredGames(12);
    expect(featured).toHaveLength(12);
    expect(featured.every((g) => g.mobile)).toBe(true);
    expect(new Set(featured.map((g) => g.category)).size).toBeGreaterThan(5);
  });
});

describe("paging", () => {
  it("parses ?page= safely", () => {
    expect(parsePage("3")).toBe(3);
    expect(parsePage(["2", "9"])).toBe(2);
    for (const bad of [undefined, "", "0", "-1", "abc", "1.5", "99999"]) expect(parsePage(bad)).toBe(1);
  });

  it("clamps to the last page", () => {
    const all = allGames();
    const last = Math.ceil(all.length / GAMES_PER_PAGE);
    expect(paginate(all, 1).games).toHaveLength(GAMES_PER_PAGE);
    expect(paginate(all, 9999).page).toBe(last);
    expect(paginate([], 4)).toMatchObject({ page: 1, pages: 1, total: 0 });
  });

  it("builds list links with one URL for page 1", () => {
    expect(gameListHref("/play/games", 1)).toBe("/play/games");
    expect(gameListHref("/play/games", 3)).toBe("/play/games?page=3");
    expect(gameListHref("/play/games", 2, "car race")).toBe("/play/games?q=car+race&page=2");
  });

  it("shows a short window of page numbers", () => {
    expect(pageWindow(1, 5)).toEqual([1, 2, 3, 4, 5]);
    expect(pageWindow(1, 39)).toEqual([1, 2, 3, 4, "gap", 39]);
    expect(pageWindow(20, 39)).toEqual([1, "gap", 19, 20, 21, "gap", 39]);
    expect(pageWindow(39, 39)).toEqual([1, "gap", 36, 37, 38, 39]);
  });
});

describe("search", () => {
  it("normalizes the query", () => {
    expect(normalizeQuery("  Car   RACE!! ")).toBe("car race");
    expect(normalizeQuery("<script>")).toBe("script");
    expect(normalizeQuery(undefined)).toBe("");
    expect(normalizeQuery("x".repeat(200))).toHaveLength(60);
  });

  it("matches every word and puts title matches first", () => {
    const results = searchGames("car");
    expect(results.length).toBeGreaterThan(5);
    expect(results[0].title.toLowerCase()).toContain("car");
    expect(searchGames("zzzzqqqq")).toHaveLength(0);
    expect(searchGames("")).toHaveLength(TOTAL_GAMES);
  });
});

describe("roundedGameCount", () => {
  it("rounds down so the claim stays true", () => {
    expect(roundedGameCount(1437)).toBe("1,400+");
    expect(roundedGameCount(1000)).toBe("1,000+");
    expect(roundedGameCount(87)).toBe("80+");
  });
});

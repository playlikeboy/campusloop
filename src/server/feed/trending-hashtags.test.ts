import { describe, expect, it } from "vitest";
import { getTrendingHashtags } from "./trending-hashtags";

describe("trending-hashtags engine", () => {
  it("returns suggestions without inventing a post count for them", async () => {
    const list = await getTrendingHashtags({ limit: 8 });
    expect(list.length).toBeGreaterThan(0);
    expect(list.length).toBeLessThanOrEqual(8);

    const first = list[0];
    expect(first.tag.startsWith("#")).toBe(true);
    for (const item of list.filter((t) => t.source === "social")) {
      expect(item.count).toBe(0);
      expect(item.formattedCount).toBe("Suggested");
    }
    expect(first.category).toBeDefined();
  });

  it("filters hashtags by query prefix", async () => {
    const list = await getTrendingHashtags({ query: "tech", limit: 5 });
    expect(list.length).toBeGreaterThan(0);
    for (const item of list) {
      expect(item.tag.toLowerCase()).toContain("tech");
    }
  });

  it("handles query starting with hash symbol #", async () => {
    const list = await getTrendingHashtags({ query: "#hostel", limit: 5 });
    expect(list.length).toBeGreaterThan(0);
    expect(list.some((item) => item.tag.toLowerCase().includes("hostel"))).toBe(true);
  });

  it("assigns valid sources", async () => {
    const list = await getTrendingHashtags({ limit: 10 });
    for (const item of list) {
      expect(["campus", "social", "global"]).toContain(item.source);
    }
  });

  it("generates /hashtag/[tag] link instead of /explore?q=", async () => {
    const list = await getTrendingHashtags({ limit: 5 });
    for (const item of list) {
      expect(item.href).toBeDefined();
      expect(item.href).toMatch(/^\/hashtag\/[a-z0-9_]+$/i);
      expect(item.href).not.toContain("explore?q=");
      expect(item.href).not.toContain("#");
    }
  });
});

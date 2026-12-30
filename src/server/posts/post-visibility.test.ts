import { readFileSync } from "node:fs";
import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import { campusOnlyVisibleSql, isCampusOnlyPost } from "./post-visibility";

const render = (viewer: string | null) => {
  const q = new PgDialect().sqlToQuery(campusOnlyVisibleSql(viewer));
  return { text: q.sql.replace(/\s+/g, " "), params: q.params };
};

describe("campusOnlyVisibleSql", () => {
  it("hides posts for one college from signed-out visitors", () => {
    const { text, params } = render(null);
    expect(text).toContain(`"posts"."scope" <> 'CAMPUS'`);
    expect(text).not.toContain("user_profiles");
    expect(params).toHaveLength(0);
  });

  it("shows them to students of that college, followers of the college and the author", () => {
    const { text } = render("prof_1");
    expect(text).toContain('"posts"."institution_id" = (select vis_u.institution_id');
    expect(text).toContain("vis_t.target_institution_ids");
    expect(text).toContain('"posts"."author_id" = $');
  });

  it("binds the viewer id instead of writing it into the query", () => {
    const { text, params } = render("prof_1' or 1=1 --");
    expect(text).not.toContain("prof_1");
    expect(params).toContain("prof_1' or 1=1 --");
  });

  it("leaves community posts to the community and starter posts alone", () => {
    const { text } = render(null);
    expect(text).toContain('"posts"."community_id" is not null');
    expect(text).toContain('"posts"."is_seeded" = true');
  });

  it("is used by every listing that students of other colleges can see", () => {
    for (const file of [
      "src/app/api/feed/route.ts",
      "src/app/api/search/route.ts",
      "src/app/api/trends/route.ts",
      "src/app/(app)/(main)/college/[id]/page.tsx",
      "src/app/(app)/(post)/post/[id]/page.tsx",
      "src/app/(app)/(main)/profile/load-profile-posts.ts",
      "src/server/seo/public-posts.ts",
      "src/server/recommendations/related-posts.ts",
      "src/server/feed/trending-hashtags.ts",
      "src/server/mcp/tool-executors.ts",
    ]) {
      expect(readFileSync(file, "utf8"), file).toMatch(/campusOnlyVisibleSql\(/);
    }
  });
});

describe("isCampusOnlyPost", () => {
  const post = { scope: "CAMPUS", communityId: null, isSeeded: false };

  it("is true only for a member's own post for their college", () => {
    expect(isCampusOnlyPost(post)).toBe(true);
    expect(isCampusOnlyPost({ ...post, scope: "GLOBAL" })).toBe(false);
    expect(isCampusOnlyPost({ ...post, communityId: "c1" })).toBe(false);
    expect(isCampusOnlyPost({ ...post, isSeeded: true })).toBe(false);
  });
});

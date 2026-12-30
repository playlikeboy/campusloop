import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import { AUTHOR_WEEKLY_CAP, authorWeeklyCapSql, OFFICIAL_ROUTINE_WEEKLY_CAP } from "./feed-author-cap";

const render = (options?: Parameters<typeof authorWeeklyCapSql>[0]) => {
  const q = new PgDialect().sqlToQuery(authorWeeklyCapSql(options));
  return { text: q.sql.replace(/\s+/g, " "), params: q.params };
};

describe("authorWeeklyCapSql", () => {
  it("counts an author's newer posts of the same type in the following week, so posting daily does not get around it", () => {
    const { text, params } = render();
    expect(text).toContain("newer.author_id = \"posts\".\"author_id\"");
    expect(text).toContain("newer.type = \"posts\".\"type\"");
    expect(text).toContain("newer.created_at < \"posts\".\"created_at\" + interval '7 days'");
    expect(params).toContain(AUTHOR_WEEKLY_CAP);
  });

  it("never limits anonymous posts or confessions, so the cap cannot hint at who wrote them", () => {
    const { text } = render();
    expect(text).toContain('"posts"."author_id" is null');
    expect(text).toContain('"posts"."is_anonymous" = true');
    expect(text).toContain("\"posts\".\"type\" = 'CONFESSION'");
    expect(text).toContain("newer.is_anonymous = false");
  });

  it("limits automatic @campusloop posts harder than member posts, and leaves its announcements to the member cap", () => {
    const { text, params } = render();
    expect(params).toContain("campusloop");
    expect(params).toContain(OFFICIAL_ROUTINE_WEEKLY_CAP);
    expect(OFFICIAL_ROUTINE_WEEKLY_CAP).toBeLessThan(AUTHOR_WEEKLY_CAP);
    expect(params.join(" ")).toContain("#NewOnCampusLoop");
    expect(params.join(" ")).toContain("#CampusLoopConnector");
    expect(params.join(" ")).toContain("#CampusLoopMilestone");
    expect(text).toContain("(newer.type = 'POLL' or newer.body ~*");
  });

  it("counts within one campus on a campus feed, so every campus keeps its own welcome post", () => {
    const sameCampus = 'interval \'7 days\' and (newer.scope <> \'CAMPUS\' or newer.community_id is not null or ("posts"."scope" = \'CAMPUS\' and newer.institution_id = "posts"."institution_id")) and newer.institution_id = "posts"."institution_id"';
    expect(render().text).not.toContain(sameCampus);
    expect(render({ perCampus: true }).text).toContain(sameCampus);
  });

  it("counts from the same snapshot as the page, so scrolling does not reshuffle", () => {
    const before = new Date("2026-12-28T10:00:00Z");
    expect(render().params).not.toContain(before.toISOString());
    expect(render({ before }).params).toContain(before.toISOString());
  });

  it("does not count posts the viewer may not see", () => {
    const { text } = render();
    expect(text).toContain("(newer.scope <> 'CAMPUS' or newer.community_id is not null");
    expect(text).toContain(`"posts"."scope" = 'CAMPUS' and newer.institution_id = "posts"."institution_id"`);
    expect(text).toContain("newer.status = 'PUBLISHED'");
    expect(text).toContain('newer.community_id is not distinct from "posts"."community_id"');
  });
});

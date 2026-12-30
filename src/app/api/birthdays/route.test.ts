import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeDb, type FakeDb, fakeProfile } from "@/test/fake-db";

let db: FakeDb;
let profile = fakeProfile({ dob: "2001-06-05", isDobPrivate: true });

vi.mock("@/server/db", () => ({ getDb: () => db }));
vi.mock("@/server/auth/require-profile", () => ({
  requireProfile: vi.fn(async () => ({ ok: true, user: { id: "user-me" }, profile })),
}));

const { GET } = await import("./route");

const person = (id: string, dob: string) => ({
  id,
  username: id,
  displayName: id,
  avatarUrl: null,
  course: null,
  branch: null,
  dob,
  institution: null,
});

beforeEach(() => {
  db = createFakeDb();
  profile = fakeProfile({ dob: "2001-06-05", isDobPrivate: true });
});

describe("GET /api/birthdays", () => {
  it("sends the day and month of other members and never the year", async () => {
    db.rows.userProfiles = [person("asha", "1999-08-23")];
    const res = await GET(new Request("http://x/api/birthdays?date=08-23&month=8"));
    const text = await res.text();
    const body = JSON.parse(text);
    expect(body.today).toEqual([
      expect.objectContaining({ id: "asha", birthMonth: 8, birthDay: 23 }),
    ]);
    expect(body.byMonth).toHaveLength(1);
    expect(text).not.toContain("1999");
    expect(text).not.toContain('"dob"');
  });

  it("keeps the viewer's own date whole for the viewer", async () => {
    const res = await GET(new Request("http://x/api/birthdays"));
    expect(await res.json()).toMatchObject({ currentUserDob: "2001-06-05", currentUserIsPrivate: true });
  });

  it("leaves members under 18 out for everyone but themselves", async () => {
    await GET(new Request("http://x/api/birthdays"));
    const { where } = db.query.userProfiles.findMany.mock.calls[0][0] as { where: SQL };
    const { sql, params } = new PgDialect().sqlToQuery(where);
    expect(sql).toMatch(/\(not coalesce\(.*, false\) or "user_profiles"\."id" = \$\d+\)/);
    expect(params).toContain("me");
  });
});

import { PgDialect } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeDb, type FakeDb } from "@/test/fake-db";

let db: FakeDb;
vi.mock("@/server/db", () => ({ getDb: () => db }));

const { currentAgeStatus, isAdultSql, isNotMinorSql, requireAdult } = await import("./dating-age");

const ADULT = "2001-06-05";
const MINOR = `${new Date().getUTCFullYear() - 15}-01-01`;

beforeEach(() => {
  db = createFakeDb();
});

describe("currentAgeStatus", () => {
  it("trusts an adult birth date without a query", async () => {
    expect(await currentAgeStatus({ id: "me", dob: ADULT })).toBe("adult");
    expect(db.query.userProfiles.findFirst).not.toHaveBeenCalled();
  });

  it("reads the birth date again when the cached row has none, so a fresh answer counts at once", async () => {
    db.rows.userProfiles = [{ dob: ADULT }];
    expect(await currentAgeStatus({ id: "me", dob: null })).toBe("adult");
  });

  it("stays unknown when the profile is gone", async () => {
    expect(await currentAgeStatus({ id: "me", dob: null })).toBe("unknown");
  });
});

describe("requireAdult", () => {
  it("lets an adult through", async () => {
    expect(await requireAdult({ id: "me", dob: ADULT })).toBeNull();
  });

  it.each([
    [null, "AGE_REQUIRED"],
    ["2005-02-30", "AGE_REQUIRED"],
    [MINOR, "AGE_UNDER_18"],
  ])("answers 403 for %s with %s and a plain message", async (dob, code) => {
    db.rows.userProfiles = [{ dob }];
    const res = await requireAdult({ id: "me", dob });
    expect(res?.status).toBe(403);
    const body = (await res?.json()) as { code: string; error: string };
    expect(body.code).toBe(code);
    expect(body.error).toMatch(/18 and over/);
  });
});

describe("query filters", () => {
  const dialect = new PgDialect();
  const NOW = new Date("2026-12-30T12:00:00Z");

  it("binds the cutoff dates for adults", () => {
    const { sql, params } = dialect.sqlToQuery(isAdultSql(NOW));
    expect(sql).not.toContain("coalesce");
    expect(params).toEqual(["1905-12-30", "2008-12-30"]);
  });

  it("only leaves out a known minor, so a missing date passes", () => {
    const { sql, params } = dialect.sqlToQuery(isNotMinorSql(NOW));
    expect(sql).toMatch(/^not coalesce\(.*, false\)$/);
    expect(params).toEqual(["2008-12-30", "2026-12-30"]);
  });
});

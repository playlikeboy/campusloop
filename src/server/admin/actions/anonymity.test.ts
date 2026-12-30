import { beforeEach, describe, expect, it, vi } from "vitest";
import { moderationActions } from "@/server/db/schema";
import { createFakeDb, type FakeDb, fakeProfile } from "@/test/fake-db";

let db: FakeDb;

vi.mock("@/server/admin/guard", () => ({
  requireAdminProfile: vi.fn(async () => ({ db, profile: fakeProfile({ id: "admin", role: "ADMIN" }) })),
}));
vi.mock("@/server/posts/anonymity", () => ({ openSealedIdentity: () => "author" }));

const { revealAnonymousAuthor } = await import("./anonymity");
const { cleanRevealReason, REVEAL_REASON_MAX } = await import("@/lib/admin/reveal-reason");

beforeEach(() => {
  db = createFakeDb();
});

describe("cleanRevealReason", () => {
  it.each([undefined, null, 12345678901, "", "short", "         x         ", "a         b"])("refuses %j", (raw) => {
    expect(cleanRevealReason(raw)).toBeNull();
  });

  it("trims, and cuts a very long reason", () => {
    expect(cleanRevealReason("  Threat to a student  ")).toBe("Threat to a student");
    expect(cleanRevealReason("x".repeat(900))).toHaveLength(REVEAL_REASON_MAX);
  });
});

describe("revealAnonymousAuthor", () => {
  it.each(["", "too short", undefined])("refuses the reason %j before it reads anything", async (reason) => {
    await expect(revealAnonymousAuthor("POST", "p1", reason as string)).rejects.toThrow(/at least 10 characters/);
    expect(db.select).not.toHaveBeenCalled();
    expect(db.writes).toHaveLength(0);
  });

  it("writes the admin's own words to the audit log", async () => {
    db.selectResults.push([{ pseudonym: "QuietOwl" }], [{ sealedIdentity: "sealed" }]);
    db.rows.userProfiles = [{ username: "asha", displayName: "Asha", status: "ACTIVE", institution: null }];
    const identity = await revealAnonymousAuthor("POST", "p1", "Threat to a named student");
    expect(identity.username).toBe("asha");
    expect(db.writes).toEqual([
      {
        op: "insert",
        table: moderationActions,
        data: expect.objectContaining({
          moderatorId: "admin",
          targetId: "p1",
          action: "REVEAL_ANONYMOUS_AUTHOR",
          reason: "Threat to a named student (handle QuietOwl)",
        }),
      },
    ]);
  });
});

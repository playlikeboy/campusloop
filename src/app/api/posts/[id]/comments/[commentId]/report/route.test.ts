import { beforeEach, describe, expect, it, vi } from "vitest";
import { comments, reports } from "@/server/db/schema";
import { createFakeDb, type FakeDb, fakeProfile } from "@/test/fake-db";

let db: FakeDb;

vi.mock("@/server/db", () => ({ getDb: () => db }));
vi.mock("@/server/auth/require-profile", () => ({
  requireProfile: vi.fn(async () => ({ ok: true, user: { id: "user-me" }, profile: fakeProfile() })),
}));
vi.mock("@/server/telegram/admin-log", () => ({ logAdminEvent: vi.fn() }));

const { POST } = await import("./route");

const report = (body: unknown = { reason: "Harassment", details: "Names a student" }) =>
  POST(new Request("http://x", { method: "POST", body: JSON.stringify(body) }), {
    params: Promise.resolve({ id: "p1", commentId: "c1" }),
  });

beforeEach(() => {
  db = createFakeDb();
  db.rows.comments = [{ id: "c1", status: "PUBLISHED", authorId: "them" }];
});

describe("POST /api/posts/[id]/comments/[commentId]/report", () => {
  it("files a report on the comment", async () => {
    expect((await report()).status).toBe(201);
    expect(db.writes).toEqual([
      {
        op: "insert",
        table: reports,
        data: expect.objectContaining({
          reporterId: "me",
          targetType: "COMMENT",
          targetId: "c1",
          reason: "Harassment",
          details: "Names a student",
          status: "OPEN",
        }),
      },
    ]);
  });

  it("takes one report per person", async () => {
    db.rows.reports = [{ id: "r1" }];
    expect((await report()).status).toBe(409);
    expect(db.writes).toHaveLength(0);
  });

  it.each([{}, { reason: "  " }, { reason: 5 }])("needs a reason: %j", async (body) => {
    expect((await report(body)).status).toBe(400);
    expect(db.writes).toHaveLength(0);
  });

  it("refuses your own comment", async () => {
    db.rows.comments = [{ id: "c1", status: "PUBLISHED", authorId: "me" }];
    expect((await report()).status).toBe(400);
  });

  it("answers 404 for a missing or deleted comment", async () => {
    db.rows.comments = [{ id: "c1", status: "DELETED", authorId: "them" }];
    expect((await report()).status).toBe(404);
    db.rows.comments = [];
    expect((await report()).status).toBe(404);
  });

  it.each([
    [4, 0],
    [5, 1],
  ])("with %i different reporters, holds the comment %i time(s)", async (count, holds) => {
    db.selectResults.push([{ count }]);
    await report();
    const held = db.writes.filter((w) => w.op === "update" && w.table === comments);
    expect(held).toHaveLength(holds);
    if (holds) expect(held[0].data).toEqual({ status: "PENDING_REVIEW" });
  });
});

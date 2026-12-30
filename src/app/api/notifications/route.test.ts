import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeDb, type FakeDb, fakeProfile } from "@/test/fake-db";

let db: FakeDb;
const profile = fakeProfile({ id: "me" });

vi.mock("@/server/db", () => ({ getDb: () => db }));
vi.mock("@/server/auth/require-profile", () => ({
  requireProfile: vi.fn(async () => ({ ok: true, user: { id: "user-me" }, profile })),
}));

const { GET } = await import("./route");

const row = (i: number, actor: Record<string, unknown> = {}) => ({
  id: `n${i}`,
  type: "LIKE",
  actorId: "a",
  createdAt: new Date(Date.UTC(2026, 11, 1, 10, 0, 0, 0) - i * 1000),
  actor: { id: "a", points: 0, isCollegeVerified: true, ...actor },
});

beforeEach(() => {
  db = createFakeDb();
  db.selectResults.push([{ count: 0 }]);
});

describe("GET /api/notifications", () => {
  it("returns one page plus a cursor for the next", async () => {
    db.rows.notifications = [row(1), row(2), row(3)];
    const res = await GET(new Request("http://x/api/notifications?limit=2") as never);
    const body = (await res.json()) as { notifications: { id: string }[]; nextCursor: string | null };
    expect(body.notifications.map((n) => n.id)).toEqual(["n1", "n2"]);
    expect(body.nextCursor).toBe(`${row(2).createdAt.toISOString()}_n2`);
    const call = db.query.notifications.findMany.mock.calls[0][0] as { limit: number };
    expect(call.limit).toBe(3);
  });

  it("has no cursor on the last page", async () => {
    db.rows.notifications = [row(1)];
    const res = await GET(new Request("http://x/api/notifications?limit=2") as never);
    expect(((await res.json()) as { nextCursor: string | null }).nextCursor).toBeNull();
  });

  it("filters the verified tab in SQL, not by points in memory", async () => {
    // A verified actor with 0 points used to be dropped by the old `points >= 150` filter.
    db.rows.notifications = [row(1, { points: 0, isCollegeVerified: true })];
    const res = await GET(new Request("http://x/api/notifications?tab=verified") as never);
    const body = (await res.json()) as { notifications: unknown[] };
    expect(body.notifications).toHaveLength(1);
  });
});

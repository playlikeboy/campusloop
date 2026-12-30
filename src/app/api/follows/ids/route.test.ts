import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeDb, type FakeDb, fakeProfile } from "@/test/fake-db";

let db: FakeDb;
let signedIn = true;

vi.mock("@/server/db", () => ({ getDb: () => db }));
vi.mock("@/server/auth/require-profile", () => ({
  requireProfile: vi.fn(async () =>
    signedIn
      ? { ok: true, user: { id: "user-me" }, profile: fakeProfile() }
      : { ok: false, response: new Response(null, { status: 401 }) }
  ),
}));

const { GET } = await import("./route");

beforeEach(() => {
  db = createFakeDb();
  signedIn = true;
});

describe("GET /api/follows/ids", () => {
  it("returns the ids the viewer follows", async () => {
    db.selectResults.push([{ id: "p2" }, { id: "p3" }]);
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ids: ["p2", "p3"] });
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
  });

  it("refuses signed-out visitors", async () => {
    signedIn = false;
    const res = await GET();
    expect(res.status).toBe(401);
  });
});

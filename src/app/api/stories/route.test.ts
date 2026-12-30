import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeDb, type FakeDb, fakeProfile } from "@/test/fake-db";

let db: FakeDb;
let profile = fakeProfile();

vi.mock("@/server/db", () => ({ getDb: () => db }));
vi.mock("@/server/auth/require-profile", () => ({
  requireProfile: vi.fn(async () => ({ ok: true, user: { id: "user-me" }, profile })),
}));
vi.mock("@/server/auth/trust-server", () => ({ requireCapability: vi.fn(async () => null) }));
vi.mock("@/server/recommendations/viewer-affinity", () => ({ getViewerAffinity: vi.fn() }));
vi.mock("@/server/recommendations/experiments", () => ({ getRankingVariant: vi.fn() }));
const safety = { status: "PUBLISHED", blocked: false };
const runSafetyCheck = vi.fn(() => ({ ...safety, riskScore: 0, messages: ["Remove contact details."] }));
vi.mock("@/server/moderation/rules", () => ({ runSafetyCheck }));

const { POST } = await import("./route");
const { DELETE } = await import("./[id]/route");

const create = (body: Record<string, unknown>) =>
  POST(new Request("http://x/api/stories", { method: "POST", body: JSON.stringify(body) }));

beforeEach(() => {
  db = createFakeDb();
  profile = fakeProfile();
  safety.status = "PUBLISHED";
  safety.blocked = false;
  runSafetyCheck.mockClear();
});

describe("POST /api/stories", () => {
  it("creates a text story", async () => {
    const res = await create({ text: "Library is packed today" });
    expect(res.status).toBe(201);
  });

  it("runs the safety check on the text and refuses a blocked story", async () => {
    safety.blocked = true;
    safety.status = "PENDING_REVIEW";
    const res = await create({ text: "call me on 9876543210" });
    expect(runSafetyCheck).toHaveBeenCalledWith({ body: "call me on 9876543210" });
    expect(res.status).toBe(400);
    expect(db.writes).toHaveLength(0);
  });

  it("refuses text the checker would hold, since stories have no review queue", async () => {
    safety.status = "PENDING_REVIEW";
    const res = await create({ text: "borderline" });
    expect(res.status).toBe(400);
  });

  it("refuses a photo from a host we did not upload to", async () => {
    const res = await create({ mediaUrl: "https://evil.example/x.jpg" });
    expect(res.status).toBe(400);
    expect(db.writes).toHaveLength(0);
  });

  it("accepts a photo from our uploader", async () => {
    const res = await create({ mediaUrl: "https://i.ibb.co/abc/x.jpg" });
    expect(res.status).toBe(201);
  });
});

describe("DELETE /api/stories/[id]", () => {
  const params = { params: Promise.resolve({ id: "s1" }) };
  const del = () => DELETE(new Request("http://x", { method: "DELETE" }), params);

  it("lets the owner delete (soft) their story", async () => {
    db.rows.stories = [{ id: "s1", userId: "me", deletedAt: null }];
    const res = await del();
    expect(res.status).toBe(200);
    expect(db.writes[0].op).toBe("update");
    expect((db.writes[0].data as { deletedAt: Date }).deletedAt).toBeInstanceOf(Date);
  });

  it("refuses someone else's story", async () => {
    db.rows.stories = [{ id: "s1", userId: "other", deletedAt: null }];
    expect((await del()).status).toBe(403);
  });

  it("lets staff delete any story", async () => {
    profile = fakeProfile({ role: "ADMIN" });
    db.rows.stories = [{ id: "s1", userId: "other", deletedAt: null }];
    expect((await del()).status).toBe(200);
  });

  it("404s for a story already deleted", async () => {
    db.rows.stories = [{ id: "s1", userId: "me", deletedAt: new Date() }];
    expect((await del()).status).toBe(404);
  });
});

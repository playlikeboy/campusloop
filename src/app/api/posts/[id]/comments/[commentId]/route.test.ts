import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeDb, type FakeDb, fakeProfile } from "@/test/fake-db";

let db: FakeDb;
let profile = fakeProfile();
const awardPoints = vi.fn(async () => ({ credited: -2 }));

vi.mock("@/server/db", () => ({ getDb: () => db }));
vi.mock("@/server/auth/require-profile", () => ({
  requireProfile: vi.fn(async () => ({ ok: true, user: { id: "user-me" }, profile })),
}));
vi.mock("@/server/social/gamification-server", () => ({ awardPoints }));
vi.mock("@/server/posts/anonymity", () => ({
  deriveAnonHandle: (id: string) => `anon_${id}`,
  openSealedIdentity: (sealed: string) => sealed.replace("sealed:", ""),
}));

const { DELETE } = await import("./route");

const params = { params: Promise.resolve({ id: "p1", commentId: "c1" }) };
const del = () => DELETE(new Request("http://x", { method: "DELETE" }), params);
const comment = (overrides: Record<string, unknown> = {}) => ({
  id: "c1",
  postId: "p1",
  authorId: "me",
  isAnonymous: false,
  pseudonym: null,
  parentId: null,
  status: "PUBLISHED",
  ...overrides,
});

beforeEach(() => {
  db = createFakeDb();
  profile = fakeProfile();
  awardPoints.mockClear();
});

describe("DELETE /api/posts/[id]/comments/[commentId]", () => {
  it("lets the author soft-delete their comment and takes back its points", async () => {
    db.rows.comments = [comment()];
    db.updateResults.push([{ id: "c1" }]);
    const res = await del();
    expect(res.status).toBe(200);
    expect((db.writes[0].data as { status: string }).status).toBe("DELETED");
    expect(db.writes.some((w) => w.op === "delete")).toBe(false);
    expect(awardPoints).toHaveBeenCalledWith("me", -2, "DELETE_COMMENT", { bypassCaps: true });
  });

  it("drops the parent's reply count when a reply is deleted", async () => {
    db.rows.comments = [comment({ parentId: "root" })];
    db.updateResults.push([{ id: "c1" }]);
    await del();
    expect(db.writes.filter((w) => w.op === "update")).toHaveLength(2);
  });

  it("refuses someone else's comment", async () => {
    db.rows.comments = [comment({ authorId: "other" })];
    const res = await del();
    expect(res.status).toBe(403);
    expect(db.writes).toHaveLength(0);
  });

  it("lets a moderator delete anyone's comment", async () => {
    profile = fakeProfile({ role: "MODERATOR" });
    db.rows.comments = [comment({ authorId: "other" })];
    db.updateResults.push([{ id: "c1" }]);
    const res = await del();
    expect(res.status).toBe(200);
    expect(awardPoints).toHaveBeenCalledWith("other", -2, "DELETE_COMMENT", { bypassCaps: true });
  });

  it("lets the owner of an anonymous comment delete it", async () => {
    db.rows.comments = [comment({ authorId: null, isAnonymous: true, pseudonym: "anon_me" })];
    db.rows.anonIdentityVault = [{ handle: "anon_me", sealedIdentity: "sealed:me" }];
    db.updateResults.push([{ id: "c1" }]);
    const res = await del();
    expect(res.status).toBe(200);
  });

  it("404s for an already deleted comment, so counts move once", async () => {
    db.rows.comments = [comment({ status: "DELETED" })];
    const res = await del();
    expect(res.status).toBe(404);
    expect(awardPoints).not.toHaveBeenCalled();
  });
});

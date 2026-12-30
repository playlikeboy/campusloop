import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeDb, type FakeDb, fakeProfile } from "@/test/fake-db";

let db: FakeDb;
let authUser: { id: string } | null = null;

vi.mock("@/server/db", () => ({ getDb: () => db }));
vi.mock("@/server/auth/require-profile", () => ({ requireProfile: vi.fn() }));
vi.mock("@/server/qdrant/indexer", () => ({ indexPostVector: vi.fn(async () => {}) }));
vi.mock("@/server/platform/server-cache", () => ({ getCachedAuthUser: vi.fn(async () => authUser) }));
vi.mock("@/server/social/gamification-server", () => ({ awardPoints: vi.fn() }));

const { GET } = await import("./route");

const open = () => GET(new Request("http://x/api/posts/p1"), { params: Promise.resolve({ id: "p1" }) });

const post = (overrides: Record<string, unknown> = {}) => ({
  id: "p1",
  type: "NORMAL",
  status: "PUBLISHED",
  scope: "CAMPUS",
  title: null,
  body: "Hello campus",
  isAnonymous: false,
  pseudonym: null,
  authorId: "author",
  communityId: null,
  institutionId: "inst-1",
  riskScore: 42,
  ...overrides,
});

/** Signs in with this profile; without a call the viewer is a guest. */
function signInAs(overrides: Record<string, unknown> = {}) {
  authUser = { id: "user-me" };
  db.rows.userProfiles = [fakeProfile(overrides)];
}

beforeEach(() => {
  db = createFakeDb();
  authUser = null;
});

describe("which posts can be opened", () => {
  it.each(["STUDENT", "MODERATOR", "ADMIN"])(
    "answers 404 for a deleted post, also to a viewer with role %s",
    async (role) => {
      signInAs({ role });
      db.rows.posts = [post({ status: "DELETED" })];
      const res = await open();
      expect(res.status).toBe(404);
      expect(await res.json()).toEqual({ error: "Post not found" });
    }
  );

  it.each([
    ["a guest", null],
    ["another student", {}],
  ])("hides a post that waits for review from %s", async (_case, viewer) => {
    if (viewer) signInAs(viewer);
    db.rows.posts = [post({ status: "PENDING_REVIEW" })];
    const res = await open();
    expect(res.status).toBe(404);
    expect(JSON.stringify(await res.json())).not.toContain("Hello campus");
  });

  it.each([
    ["its author", { id: "author" }],
    ["a moderator", { role: "MODERATOR" }],
    ["an admin", { role: "ADMIN" }],
  ])("shows a post that waits for review to %s", async (_case, viewer) => {
    signInAs(viewer);
    db.rows.posts = [post({ status: "PENDING_REVIEW" })];
    const res = await open();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ id: "p1", status: "PENDING_REVIEW" });
  });

  it("opens a private community's post for active members only", async () => {
    signInAs();
    db.rows.posts = [post({ communityId: "club" })];
    db.rows.communities = [{ id: "club", privacy: "PRIVATE", creatorId: "founder" }];
    expect((await open()).status).toBe(404);
    db.rows.communityMembers = [{ status: "PENDING" }];
    expect((await open()).status).toBe(404);
    db.rows.communityMembers = [{ status: "ACTIVE" }];
    expect((await open()).status).toBe(200);
  });
});

describe("what an opened post gives away", () => {
  it("sends vote totals and the viewer's own vote, never who voted", async () => {
    signInAs();
    db.rows.posts = [post()];
    db.rows.votes = [{ id: "vote-1", userId: "me", value: 1 }];
    db.selectResults.push([{ up: 2, down: 1 }], [{ count: 1 }]);
    const body = (await (await open()).json()) as Record<string, unknown>;
    expect(body).toMatchObject({ upvotesCount: 2, downvotesCount: 1, votesCount: 1, userVote: 1 });
    expect(body).not.toHaveProperty("votes");
    expect(body).not.toHaveProperty("voterIds");
    expect(JSON.stringify(body)).not.toContain("vote-1");
    expect(db.query.votes.findMany).not.toHaveBeenCalled();
  });

  it("keeps the moderation risk score on the server", async () => {
    db.rows.posts = [post()];
    const body = await (await open()).json();
    expect(body).toMatchObject({ body: "Hello campus" });
    expect(body).not.toHaveProperty("riskScore");
  });

  it("shows the handle of an anonymous author, not the person", async () => {
    db.rows.posts = [
      post({
        isAnonymous: true,
        pseudonym: "PhantomPanda",
        authorId: "secret-author",
        author: {
          id: "secret-author",
          username: "realname",
          displayName: "Real Name",
          avatarUrl: "face.png",
        },
      }),
    ];
    const body = await (await open()).json();
    expect(body).toMatchObject({
      isAnonymous: true,
      pseudonym: "PhantomPanda",
      author: null,
      authorId: null,
    });
    expect(JSON.stringify(body)).not.toMatch(/secret-author|realname|Real Name|face\.png/);
  });

  it("shows the handle of an anonymous commenter, not the person", async () => {
    db.rows.posts = [post()];
    db.rows.comments = [
      {
        id: "c1",
        postId: "p1",
        body: "same here",
        isAnonymous: true,
        pseudonym: "GhostRider",
        authorId: "secret-commenter",
        author: { id: "secret-commenter", username: "realcommenter", displayName: "Real Commenter" },
      },
    ];
    const body = (await (await open()).json()) as { comments: unknown[] };
    expect(body.comments).toHaveLength(1);
    expect(body.comments[0]).toMatchObject({ pseudonym: "GhostRider", author: null, authorId: null });
    expect(JSON.stringify(body)).not.toMatch(/secret-commenter|realcommenter|Real Commenter/);
  });
});

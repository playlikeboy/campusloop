import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_POST_CHARS } from "@/config/feed";
import { anonIdentityVault, pollOptions, posts } from "@/server/db/schema";
import { createFakeDb, type FakeDb, fakeProfile } from "@/test/fake-db";

let db: FakeDb;
let profile = fakeProfile();
const requireCapability = vi.fn(
  async (_profile: unknown, _capability: string): Promise<Response | null> => null
);

vi.mock("@/server/db", () => ({ getDb: () => db }));
vi.mock("@/server/auth/require-profile", () => ({
  requireProfile: vi.fn(async () => ({ ok: true, user: { id: "user-me" }, profile })),
}));
vi.mock("@/server/auth/trust-server", () => ({ requireCapability }));
vi.mock("@/server/moderation/post-status", () => ({
  decidePostStatus: vi.fn(async () => ({ ok: true, status: "PUBLISHED", riskScore: 0, heldFor: null })),
}));
vi.mock("@/server/notifications/notifications", () => ({ notifyMentions: vi.fn(async () => {}) }));
vi.mock("@/server/posts/post-notifications", () => ({ notifyFollowersOfNewPost: vi.fn(async () => {}) }));
vi.mock("@/server/qdrant/indexer", () => ({ indexPostVector: vi.fn(async () => {}) }));
vi.mock("@/server/streaks/streak-service", () => ({ recordStreakActivity: vi.fn(async () => {}) }));
vi.mock("@/server/social/gamification-server", () => ({ awardPoints: vi.fn(async () => ({ credited: 5 })) }));
vi.mock("@/server/telegram/admin-log", () => ({ logAdminEvent: vi.fn() }));
vi.mock("@/server/platform/background", () => ({ runInBackground: vi.fn() }));

const { POST } = await import("./route");

const publish = (body: Record<string, unknown>) =>
  POST(new Request("http://x/api/posts", { method: "POST", body: JSON.stringify(body) }));

const insertedInto = (table: unknown) =>
  db.writes
    .filter((w) => w.op === "insert" && w.table === table)
    .map((w) => w.data as Record<string, unknown>);

async function expectRejected(body: Record<string, unknown>, message: string) {
  const res = await publish(body);
  expect(res.status).toBe(400);
  expect(((await res.json()) as { error: string }).error).toContain(message);
  expect(db.writes).toHaveLength(0);
}

beforeEach(() => {
  db = createFakeDb();
  profile = fakeProfile();
  requireCapability.mockReset().mockResolvedValue(null);
});

describe("what a new post must contain", () => {
  it.each([
    ["no body", {}],
    ["a body of spaces", { body: "   " }],
    ["a body that is not text", { body: { $ne: null } }],
  ])("rejects a post with %s", async (_case, body) => {
    await expectRejected(body, "Post body cannot be empty");
  });

  it("rejects a body over the limit and takes one at the limit", async () => {
    await expectRejected(
      { body: "a".repeat(MAX_POST_CHARS + 1) },
      `cannot exceed ${MAX_POST_CHARS} characters`
    );
    expect((await publish({ body: "a".repeat(MAX_POST_CHARS) })).status).toBe(201);
  });

  it("rejects a title over 200 characters", async () => {
    await expectRejected({ body: "Hello", title: "t".repeat(201) }, "title cannot exceed 200 characters");
  });

  it("rejects an unknown post type", async () => {
    await expectRejected({ body: "Hello", type: "SUPER_SECRET" }, "Invalid post type");
  });

  it("rejects an unknown scope", async () => {
    await expectRejected({ body: "Hello", scope: "MARS" }, "Invalid post scope");
  });

  it("stores a valid post under the signed-in student, whatever author the body names", async () => {
    const res = await publish({
      body: " Hello campus ",
      scope: "campus",
      authorId: "someone-else",
      status: "HIDDEN",
    });
    expect(res.status).toBe(201);
    expect(insertedInto(posts)).toEqual([
      expect.objectContaining({
        authorId: "me",
        body: "Hello campus",
        type: "NORMAL",
        scope: "CAMPUS",
        status: "PUBLISHED",
        isAnonymous: false,
      }),
    ]);
  });
});

describe("poll options", () => {
  const poll = (options: unknown) => ({ body: "Best canteen?", type: "POLL", options });

  it.each([
    ["options that are not a list", "Mess, Canteen", "must be an array"],
    ["the same option twice", ["Same", " Same ", "   "], "at least 2 distinct non-empty options"],
    ["one real option among other values", ["Mess", 7, null], "at least 2 distinct non-empty options"],
    ["seven options", ["1", "2", "3", "4", "5", "6", "7"], "cannot have more than 6 options"],
  ])("rejects a poll with %s", async (_case, options, message) => {
    await expectRejected(poll(options), message);
  });

  it("stores each distinct option once, trimmed", async () => {
    const res = await publish(poll([" Mess ", "Canteen", "Mess"]));
    expect(res.status).toBe(201);
    const [options] = insertedInto(pollOptions) as unknown as { text: string }[][];
    expect(options.map((o) => o.text)).toEqual(["Mess", "Canteen"]);
  });
});

describe("anonymous posts", () => {
  beforeEach(() => {
    vi.stubEnv("ANON_PEPPER", "test-pepper-secret-0123456789abcdef");
    vi.stubEnv("ANON_VAULT_SECRET", "test-vault-secret-0123456789abcdef");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("makes a confession anonymous even when the client sends it as a named post", async () => {
    const res = await publish({ body: "I like the mess food", type: "CONFESSION", isAnonymous: false });
    expect(res.status).toBe(201);
    const [stored] = insertedInto(posts);
    expect(stored).toMatchObject({ isAnonymous: true, authorId: null });
    expect(stored.pseudonym).toMatch(/^anon_[0-9a-f]{12}$/);
    // The author is kept only as a sealed value, never as a readable id.
    const [vault] = insertedInto(anonIdentityVault) as { sealedIdentity: string }[];
    expect(vault.sealedIdentity).toMatch(/^v1\./);
    expect(await res.json()).toMatchObject({ authorId: null });
  });

  it("needs the anonymous_post capability for a confession", async () => {
    requireCapability.mockImplementation(async (_profile, capability) =>
      capability === "anonymous_post" ? Response.json({ code: "VERIFY_TO_UNLOCK" }, { status: 403 }) : null
    );
    const res = await publish({ body: "I like the mess food", type: "CONFESSION" });
    expect(res.status).toBe(403);
    expect(db.writes).toHaveLength(0);
  });
});

describe("posting into a community", () => {
  const club = { id: "club", privacy: "PRIVATE", creatorId: "founder", allowAnonymousPosts: false };

  it.each([
    ["404 when it does not exist", null, {}, 404, "Community not found"],
    ["403 to someone who is not a member", club, {}, 403, "Only active members"],
    ["400 to an anonymous post when the club turned them off", club, { isAnonymous: true }, 400, "disabled"],
  ])("answers %s", async (_case, community, extra, status, message) => {
    if (community) db.rows.communities = [community];
    const res = await publish({ body: "Hello club", communityId: "club", ...extra });
    expect(res.status).toBe(status);
    expect(((await res.json()) as { error: string }).error).toContain(message);
    expect(db.writes).toHaveLength(0);
  });

  it("answers 403 to a banned member, also in a public community", async () => {
    db.rows.communities = [{ ...club, privacy: "PUBLIC" }];
    db.rows.communityMembers = [{ status: "BANNED" }];
    const res = await publish({ body: "Hello club", communityId: "club" });
    expect(res.status).toBe(403);
    expect(((await res.json()) as { error: string }).error).toBe("You are banned from this community");
    expect(db.writes).toHaveLength(0);
  });

  it("stores an active member's post in the community", async () => {
    db.rows.communities = [club];
    db.rows.communityMembers = [{ status: "ACTIVE" }];
    const res = await publish({ body: "Hello club", communityId: "club" });
    expect(res.status).toBe(201);
    expect(insertedInto(posts)).toEqual([expect.objectContaining({ communityId: "club", authorId: "me" })]);
  });
});

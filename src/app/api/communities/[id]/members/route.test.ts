import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { communities, communityMembers } from "@/server/db/schema";
import { createFakeDb, type FakeDb, fakeProfile } from "@/test/fake-db";

let db: FakeDb;
let profile: ReturnType<typeof fakeProfile> | null = fakeProfile();
const notifyCommunityJoinApproved = vi.fn(async () => {});

vi.mock("@/server/db", () => ({ getDb: () => db }));
vi.mock("@/server/auth/require-profile", () => ({
  requireProfile: vi.fn(async () =>
    profile
      ? { ok: true, user: { id: "user-me" }, profile }
      : { ok: false, response: Response.json({ error: "Unauthorized" }, { status: 401 }) }
  ),
}));
vi.mock("@/server/communities/community-notifications", () => ({ notifyCommunityJoinApproved }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const { GET, PATCH, DELETE } = await import("./route");

const member = (user_id: string, role = "MEMBER", status = "ACTIVE"): Record<string, string> => ({
  community_id: "club",
  user_id,
  role,
  status,
});

/** Everyone with a row in the club, which "founder" created. */
const MEMBERS = [
  member("founder", "ADMIN"),
  member("admin", "ADMIN"),
  member("other-admin", "ADMIN"),
  member("banned-admin", "ADMIN", "BANNED"),
  member("moderator", "MODERATOR"),
  member("student"),
  member("newcomer", "MEMBER", "PENDING"),
];

/** Looks a member up by the `column = value` pairs in the route's WHERE clause. */
async function findMember({ where }: { where: SQL }) {
  const { sql, params } = new PgDialect().sqlToQuery(where);
  const pairs = [...sql.matchAll(/"(\w+)" = \$(\d+)/g)];
  return MEMBERS.find((row) => pairs.every(([, column, index]) => row[column] === params[Number(index) - 1]));
}

const signInAs = (id: string, role = "STUDENT") => {
  profile = fakeProfile({ id, role });
};
const signOut = () => {
  profile = null;
};

const params = { params: Promise.resolve({ id: "club" }) };
const change = (body: Record<string, unknown>) =>
  PATCH(
    new Request("http://x/api/communities/club/members", { method: "PATCH", body: JSON.stringify(body) }),
    params
  );
const remove = (userId: string) =>
  DELETE(new Request(`http://x/api/communities/club/members?userId=${userId}`, { method: "DELETE" }), params);

async function expectRefused(res: Response, status: number, message: string) {
  expect(res.status).toBe(status);
  expect(((await res.json()) as { message: string }).message).toBe(message);
  expect(db.writes).toHaveLength(0);
}

const NOT_AN_ADMIN = [
  ["a member", "student"],
  ["a moderator", "moderator"],
  ["a banned admin", "banned-admin"],
  ["someone outside the community", "stranger"],
];

beforeEach(() => {
  db = createFakeDb();
  db.rows.communities = [{ id: "club", slug: "coding-club", creatorId: "founder" }];
  db.query.communityMembers.findFirst.mockImplementation(findMember);
  notifyCommunityJoinApproved.mockClear();
});

describe("listing members", () => {
  const row = { userId: "student", status: "ACTIVE" };

  const list = async (query = "", privacy = "PUBLIC") => {
    db.rows.communities = [{ id: "club", slug: "coding-club", creatorId: "founder", privacy }];
    db.selectResults.push([{ count: 1 }], [row]);
    return GET(new Request(`http://x/api/communities/club/members${query}`), params);
  };

  async function expectList(res: Response) {
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ members: [row], page: 1, limit: 30, totalCount: 1, count: 1, totalPages: 1 });
  }

  async function expectNoList(res: Response, status: number) {
    expect(res.status).toBe(status);
    expect(await res.json()).not.toHaveProperty("members");
    expect(db.select).not.toHaveBeenCalled();
  }

  it.each(["PUBLIC", "UNLISTED"])("shows the active members of a %s club without sign-in", async (privacy) => {
    signOut();
    await expectList(await list("", privacy));
  });

  describe.each(["PENDING", "BANNED"])("with the status %s", (status) => {
    it("needs sign-in", async () => {
      signOut();
      await expectNoList(await list(`?status=${status}`), 401);
    });

    it.each(NOT_AN_ADMIN)("is refused to %s", async (_case, id) => {
      signInAs(id);
      await expectNoList(await list(`?status=${status}`), 403);
    });

    it("is refused to a site admin who does not run the club", async () => {
      signInAs("stranger", "ADMIN");
      await expectNoList(await list(`?status=${status}`), 403);
    });

    it.each(["admin", "founder"])("is shown to the club's %s", async (id) => {
      signInAs(id);
      await expectList(await list(`?status=${status}`));
    });
  });

  describe("of a private club", () => {
    it("needs sign-in", async () => {
      signOut();
      await expectNoList(await list("", "PRIVATE"), 401);
    });

    it.each(["stranger", "newcomer", "banned-admin"])("is refused to a %s", async (id) => {
      signInAs(id);
      await expectNoList(await list("", "PRIVATE"), 403);
    });

    it.each(["student", "moderator", "admin", "founder"])("is shown to a %s", async (id) => {
      signInAs(id);
      await expectList(await list("", "PRIVATE"));
    });
  });
});

describe("changing a member's role or status", () => {
  it.each(NOT_AN_ADMIN)("is refused to %s", async (_case, id) => {
    signInAs(id);
    await expectRefused(
      await change({ targetUserId: id, role: "ADMIN", status: "ACTIVE" }),
      403,
      "Only active community admins can manage member roles or status"
    );
  });

  it.each([
    ["admin", { role: "MEMBER" }],
    ["admin", { status: "BANNED" }],
    ["founder", { role: "MEMBER" }],
  ])("never touches the founding creator (%s sends %j)", async (id, update) => {
    signInAs(id);
    await expectRefused(
      await change({ targetUserId: "founder", ...update }),
      403,
      "The founding creator's role or status cannot be modified"
    );
  });

  it("does not let an admin change their own role or status", async () => {
    signInAs("admin");
    await expectRefused(
      await change({ targetUserId: "admin", role: "ADMIN" }),
      403,
      "Admins cannot modify their own role or status"
    );
  });

  it.each([{ role: "MEMBER" }, { status: "BANNED" }])(
    "does not let an admin change another admin (%j)",
    async (update) => {
      signInAs("admin");
      await expectRefused(
        await change({ targetUserId: "other-admin", ...update }),
        403,
        "Only the founding creator can modify other admins"
      );
    }
  );

  it("does not let an admin make someone else an admin", async () => {
    signInAs("admin");
    await expectRefused(
      await change({ targetUserId: "student", role: "ADMIN" }),
      403,
      "Only the founding creator can assign the ADMIN role"
    );
  });

  it("lets the founder make someone an admin", async () => {
    signInAs("founder");
    expect((await change({ targetUserId: "student", role: "ADMIN" })).status).toBe(200);
    expect(db.writes).toEqual([{ op: "update", table: communityMembers, data: { role: "ADMIN" } }]);
  });

  it("lets an admin ban a member and make one a moderator", async () => {
    signInAs("admin");
    expect((await change({ targetUserId: "student", status: "BANNED" })).status).toBe(200);
    expect((await change({ targetUserId: "student", role: "MODERATOR" })).status).toBe(200);
    expect(db.writes.map((w) => w.data)).toEqual([{ status: "BANNED" }, { role: "MODERATOR" }]);
  });

  it("tells a student once their request to join is approved", async () => {
    signInAs("admin");
    expect((await change({ targetUserId: "newcomer", status: "ACTIVE" })).status).toBe(200);
    expect(db.writes.map((w) => w.table)).toEqual([communityMembers, communities]);
    expect(notifyCommunityJoinApproved).toHaveBeenCalledWith(
      expect.objectContaining({ id: "club" }),
      "newcomer",
      "admin"
    );
  });

  it.each([
    ["no member", { role: "ADMIN" }, 400, "targetUserId is required"],
    [
      "someone who is not a member",
      { targetUserId: "stranger", role: "MEMBER" },
      404,
      "Target member not found in this community",
    ],
    [
      "an unknown role and status",
      { targetUserId: "student", role: "OWNER", status: "GOD" },
      400,
      "No valid status or role provided",
    ],
  ])("rejects a request with %s", async (_case, body, status, message) => {
    signInAs("founder");
    await expectRefused(await change(body), status, message);
  });
});

describe("removing a member", () => {
  it.each(NOT_AN_ADMIN)("is refused to %s", async (_case, id) => {
    signInAs(id);
    await expectRefused(await remove("newcomer"), 403, "Only community admins can remove members");
  });

  it("never removes the founding creator", async () => {
    signInAs("admin");
    await expectRefused(await remove("founder"), 403, "The founding creator cannot be removed");
  });

  it("does not let an admin remove another admin", async () => {
    signInAs("admin");
    await expectRefused(await remove("other-admin"), 403, "Only the founding creator can remove an admin");
  });

  it.each([
    ["an admin remove a member", "admin", "student"],
    ["the founder remove an admin", "founder", "other-admin"],
  ])("lets %s", async (_case, id, target) => {
    signInAs(id);
    expect((await remove(target)).status).toBe(200);
    expect(db.writes).toEqual([{ op: "delete", table: communityMembers }]);
  });
});

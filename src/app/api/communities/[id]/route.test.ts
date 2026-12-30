import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeDb, type FakeDb, fakeProfile } from "@/test/fake-db";
import { CLUB_MEMBERS } from "@/test/fake-members";

let db: FakeDb;
let signedIn = true;

vi.mock("@/server/db", () => ({ getDb: () => db }));
vi.mock("@/server/platform/server-cache", () => ({
  getCachedAuthUser: vi.fn(async () => (signedIn ? { id: "user-me" } : null)),
}));
vi.mock("@/server/platform/platform-config", () => ({ getShowSeededPosts: vi.fn(async () => false) }));
vi.mock("@/server/auth/require-profile", () => ({ requireProfile: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const { GET } = await import("./route");

const open = async (viewer: string | null, privacy = "PUBLIC") => {
  signedIn = viewer !== null;
  db.rows.userProfiles = [fakeProfile({ id: viewer })];
  db.rows.communities = [
    { id: "club", slug: "chess", privacy, creatorId: "founder", inviteCode: "secret", members: CLUB_MEMBERS },
  ];
  db.selectResults.push([{ count: 5 }]);
  const res = await GET(new Request("http://x"), { params: Promise.resolve({ id: "club" }) });
  const body = (await res.json()) as { members: Array<{ userId: string }> } & Record<string, unknown>;
  return { ...body, members: body.members.map((row) => row.userId) };
};

beforeEach(() => {
  db = createFakeDb();
});

describe("GET /api/communities/[id]", () => {
  it.each([null, "stranger", "student", "newcomer", "banned-admin"])(
    "shows only the active members of a public club to %s",
    async (viewer) => {
      const club = await open(viewer);
      expect(club.members).toEqual(["founder", "student"]);
      expect(club).toMatchObject({ membersCount: 2, postsCount: 5, isAdmin: false });
      expect(club).not.toHaveProperty("inviteCode");
    }
  );

  it.each([null, "stranger", "newcomer", "banned-admin"])(
    "keeps the names of a private club from %s, and still counts them",
    async (viewer) => {
      expect(await open(viewer, "PRIVATE")).toMatchObject({ members: [], membersCount: 2, isMember: false });
    }
  );

  it("shows the members of a private club to a member", async () => {
    expect(await open("student", "PRIVATE")).toMatchObject({ members: ["founder", "student"], isMember: true });
  });

  it("shows requests, bans and the invite code to the club's admins", async () => {
    expect(await open("founder")).toMatchObject({
      members: ["founder", "student", "newcomer", "banned-admin"],
      inviteCode: "secret",
      isAdmin: true,
    });
  });

  it("tells a person their own status", async () => {
    expect(await open("newcomer")).toMatchObject({ memberRole: "MEMBER", memberStatus: "PENDING" });
    expect(await open("banned-admin")).toMatchObject({ memberRole: "ADMIN", memberStatus: "BANNED" });
    expect(await open(null)).toMatchObject({ memberRole: null, memberStatus: "NONE" });
  });
});

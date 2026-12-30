import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeDb, type FakeDb, fakeProfile } from "@/test/fake-db";
import { CLUB_MEMBERS, keepMembers } from "@/test/fake-members";

let db: FakeDb;
let viewer: string | null = null;
let privacy = "PUBLIC";

vi.mock("@/server/db", () => ({ getDb: () => db }));
vi.mock("@/server/platform/server-cache", () => ({
  getCachedAuthUser: vi.fn(async () => (viewer ? { id: "user-me" } : null)),
  getCachedUserProfile: vi.fn(async () => fakeProfile({ id: viewer })),
  getCachedCommunity: vi.fn(async () => ({
    id: "club",
    slug: "chess",
    name: "Chess",
    privacy,
    creatorId: "founder",
    inviteCode: "join_secret",
    createdAt: new Date(0),
    members: CLUB_MEMBERS,
  })),
}));
vi.mock("@/features/communities/components/community-detail-client", () => ({ CommunityDetailClient: () => null }));

const { default: CommunityDetailPage } = await import("./page");

/** Everything the page sends to the browser of this person. */
const sentTo = async (person: string | null, clubPrivacy = "PUBLIC") => {
  viewer = person;
  privacy = clubPrivacy;
  return JSON.stringify(await CommunityDetailPage({ params: Promise.resolve({ id: "club" }) }));
};

beforeEach(() => {
  db = createFakeDb();
  keepMembers(db, CLUB_MEMBERS);
});

describe("the members on the page of a club", () => {
  it.each([null, "stranger", "student", "founder"])("are the active ones of a public club for %s", async (person) => {
    const page = await sentTo(person);
    expect(page).toContain('"displayName":"student"');
    expect(page).not.toContain("newcomer");
    expect(page).not.toContain("banned-admin");
    expect(page).not.toContain("join_secret");
  });

  it.each(["stranger", "newcomer", "banned-admin"])("of a private club are not sent to a %s", async (person) => {
    const page = await sentTo(person, "PRIVATE");
    expect(page).not.toContain('"displayName"');
    expect(page).toContain('"initialMembersCount":2');
  });

  it("of a private club are sent to a member", async () => {
    expect(await sentTo("student", "PRIVATE")).toContain('"displayName":"founder"');
  });

  it("do not make a banned admin an admin", async () => {
    expect(await sentTo("banned-admin")).toContain('"isAdmin":false');
    expect(await sentTo("founder")).toContain('"isAdmin":true');
  });
});

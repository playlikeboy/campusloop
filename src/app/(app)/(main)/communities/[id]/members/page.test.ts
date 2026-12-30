import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeDb, type FakeDb, fakeProfile } from "@/test/fake-db";
import { CLUB_MEMBERS } from "@/test/fake-members";

let db: FakeDb;
let viewer = "student";
let privacy = "PUBLIC";

vi.mock("@/server/db", () => ({ getDb: () => db }));
vi.mock("@/server/platform/server-cache", () => ({
  getCachedAuthUser: vi.fn(async () => ({ id: "user-me" })),
  getCachedUserProfile: vi.fn(async () => fakeProfile({ id: viewer })),
  getCachedCommunity: vi.fn(async () => ({
    id: "club",
    slug: "chess",
    name: "Chess",
    privacy,
    creatorId: "founder",
    inviteCode: "join_secret",
    members: CLUB_MEMBERS,
  })),
}));
vi.mock("next/navigation", () => ({
  notFound: vi.fn(),
  redirect: vi.fn((path: string) => {
    throw new Error(`redirect to ${path}`);
  }),
}));
vi.mock("@/features/communities/components/community-header", () => ({ CommunityHeader: () => null }));
vi.mock("@/features/communities/components/community-members-client", () => ({ CommunityMembersClient: () => null }));

const { default: CommunityMembersPage } = await import("./page");

/** Everything the page sends to the browser of this person. */
const sentTo = async (person: string, clubPrivacy = "PUBLIC") => {
  viewer = person;
  privacy = clubPrivacy;
  return JSON.stringify(await CommunityMembersPage({ params: Promise.resolve({ id: "club" }) }));
};

beforeEach(() => {
  db = createFakeDb();
});

describe("the members page of a club", () => {
  it.each(["stranger", "student", "newcomer", "banned-admin"])(
    "sends no requests, bans or invite code to a %s",
    async (person) => {
      const page = await sentTo(person);
      expect(page).toContain('"displayName":"student"');
      expect(page).not.toContain('"displayName":"newcomer"');
      expect(page).not.toContain('"displayName":"banned-admin"');
      expect(page).not.toContain("join_secret");
      expect(page).toContain('"isAdmin":false');
    }
  );

  it("sends the requests to the club's admins", async () => {
    const page = await sentTo("founder", "PRIVATE");
    expect(page).toContain('"displayName":"newcomer"');
    expect(page).toContain('"isAdmin":true');
  });

  it("is open to a member of a private club", async () => {
    expect(await sentTo("student", "PRIVATE")).toContain('"displayName":"founder"');
  });

  it.each(["stranger", "newcomer", "banned-admin"])("sends a %s of a private club back to the club", async (person) => {
    await expect(sentTo(person, "PRIVATE")).rejects.toThrow("redirect to /communities/chess");
  });
});

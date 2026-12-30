import { describe, expect, it, vi } from "vitest";
import { createFakeDb, fakeProfile } from "@/test/fake-db";
import { CLUB_MEMBERS } from "@/test/fake-members";

let viewer = "founder";

vi.mock("@/server/db", () => ({ getDb: () => createFakeDb() }));
vi.mock("@/server/platform/server-cache", () => ({
  getCachedAuthUser: vi.fn(async () => ({ id: "user-me" })),
  getCachedUserProfile: vi.fn(async () => fakeProfile({ id: viewer })),
  getCachedCommunity: vi.fn(async () => ({ id: "club", slug: "chess", creatorId: "founder", members: CLUB_MEMBERS })),
}));
vi.mock("next/navigation", () => ({
  notFound: vi.fn(),
  redirect: vi.fn((path: string) => {
    throw new Error(`redirect to ${path}`);
  }),
}));
vi.mock("@/features/communities/components/community-header", () => ({ CommunityHeader: () => null }));
vi.mock("@/features/communities/components/community-settings-client", () => ({ CommunitySettingsClient: () => null }));

const { default: CommunitySettingsPage } = await import("./page");

const open = (person: string) => {
  viewer = person;
  return CommunitySettingsPage({ params: Promise.resolve({ id: "club" }) });
};

describe("the settings page of a club", () => {
  it("opens for the founding creator", async () => {
    expect(await open("founder")).toBeTruthy();
  });

  it.each(["stranger", "student", "banned-admin"])("sends a %s back to the club", async (person) => {
    await expect(open(person)).rejects.toThrow("redirect to /communities/chess");
  });
});

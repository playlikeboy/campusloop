import { describe, expect, it } from "vitest";
import { createFakeDb } from "@/test/fake-db";
import {
  type AssertCanCreateCommunityPostOptions,
  assertCanCreateCommunityPost,
  CommunityPostAuthError,
} from "./communities";

type Db = NonNullable<AssertCanCreateCommunityPostOptions["db"]>;

const club = (overrides: Record<string, unknown> = {}) => ({
  id: "club",
  privacy: "PRIVATE",
  creatorId: "founder",
  allowAnonymousPosts: true,
  verifiedOnlyPosting: false,
  ...overrides,
});

/** Tries to post as `profileId`; `membership` is that person's row in community_members. */
function tryToPost(
  profileId: string,
  community: Record<string, unknown> | null,
  membership?: { status: string },
  options: Omit<AssertCanCreateCommunityPostOptions, "db"> = {}
) {
  const db = createFakeDb();
  if (community) db.rows.communities = [community];
  if (membership) db.rows.communityMembers = [membership];
  return assertCanCreateCommunityPost(profileId, "club", { ...options, db: db as unknown as Db });
}

const refusal = async (attempt: Promise<unknown>) => {
  const error = await attempt.then(
    () => null,
    (reason: unknown) => reason
  );
  expect(error).toBeInstanceOf(CommunityPostAuthError);
  const { status, message } = error as CommunityPostAuthError;
  return { status, message };
};

describe("posting in a private community", () => {
  it("answers 404 for a community that does not exist", async () => {
    expect(await refusal(tryToPost("student", null))).toEqual({
      status: 404,
      message: "Community not found",
    });
  });

  it.each([
    ["someone who never joined", undefined, "Only active members can post in this private community"],
    [
      "a pending member",
      { status: "PENDING" },
      "Your membership to this private community is pending approval",
    ],
    ["a banned member", { status: "BANNED" }, "You are banned from this community"],
    [
      "a member with an unknown status",
      { status: "LEFT" },
      "Only active members can post in this private community",
    ],
  ])("refuses %s", async (_case, membership, message) => {
    expect(await refusal(tryToPost("student", club(), membership))).toEqual({ status: 403, message });
  });

  it("lets an active member post", async () => {
    await expect(tryToPost("student", club(), { status: "ACTIVE" })).resolves.toMatchObject({ id: "club" });
  });

  it("lets the creator post without a membership row, unless they are banned", async () => {
    await expect(tryToPost("founder", club())).resolves.toMatchObject({ id: "club" });
    expect(await refusal(tryToPost("founder", club(), { status: "BANNED" }))).toEqual({
      status: 403,
      message: "You are banned from this community",
    });
  });
});

describe("posting in a community that is open to everyone", () => {
  it.each(["PUBLIC", "UNLISTED"])("refuses a banned member of a %s community", async (privacy) => {
    expect(await refusal(tryToPost("student", club({ privacy }), { status: "BANNED" }))).toEqual({
      status: 403,
      message: "You are banned from this community",
    });
  });

  it.each([
    ["someone who never joined", undefined],
    ["an active member", { status: "ACTIVE" }],
    // The community was private when they asked to join.
    ["a person whose request still waits", { status: "PENDING" }],
  ])("lets %s post", async (_case, membership) => {
    await expect(tryToPost("student", club({ privacy: "PUBLIC" }), membership)).resolves.toMatchObject({
      id: "club",
    });
  });
});

describe("anonymous posts in a community that turned them off", () => {
  const named = club({ privacy: "PUBLIC", allowAnonymousPosts: false });

  it.each([
    ["an anonymous post", { isAnonymous: true }],
    ["a confession sent as a named post", { isAnonymous: false, type: "CONFESSION" }],
  ])("refuses %s", async (_case, options) => {
    expect(await refusal(tryToPost("student", named, { status: "ACTIVE" }, options))).toEqual({
      status: 400,
      message: "Anonymous posts and confessions are disabled in this community.",
    });
  });

  it("still takes a named post", async () => {
    await expect(tryToPost("student", named, undefined, { type: "NORMAL" })).resolves.toMatchObject({
      id: "club",
    });
  });
});

import { getTableColumns } from "drizzle-orm";
import { describe, expect, test } from "vitest";
import { userProfiles } from "@/server/db/schema";
import { PUBLIC_PROFILE_COLUMNS } from "./profile-columns";

/** What other people may read about a member. A new column is private until it is added here on purpose. */
const MAY_BE_SEEN = [
  "avatarUrl",
  "bannerUrl",
  "bio",
  "branch",
  "course",
  "createdAt",
  "displayName",
  "feedVisibility",
  "headline",
  "id",
  "institutionId",
  "interests",
  "isAi",
  "isCollegeVerified",
  "isSeeded",
  "lastSeenAt",
  "onboardingCompleted",
  "photos",
  "plan",
  "planExpiresAt",
  "points",
  "profileTheme",
  "referralCount",
  "role",
  "showAiPosts",
  "socialLinks",
  "status",
  "updatedAt",
  "username",
  "verificationMethod",
  "verifiedAt",
  "year",
];

describe("public profile columns", () => {
  test("hold back every column that is not on the public list", () => {
    const sent = Object.keys(getTableColumns(userProfiles)).filter((column) => !(column in PUBLIC_PROFILE_COLUMNS));

    expect(sent.sort()).toEqual(MAY_BE_SEEN);
  });

  test("never hold what names a member behind their back", () => {
    expect(PUBLIC_PROFILE_COLUMNS).toMatchObject({
      email: false,
      officialName: false,
      dob: false,
      anonymousUsername: false,
      userId: false,
    });
  });
});

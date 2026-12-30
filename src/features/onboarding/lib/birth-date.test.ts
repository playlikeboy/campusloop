import { beforeEach, describe, expect, it, vi } from "vitest";
import { hexclaveServerApp } from "@/server/auth/hexclave";
import { createFakeDb, type FakeDb } from "@/test/fake-db";

const MINOR = `${new Date().getUTCFullYear() - 15}-01-01`;

let db: FakeDb;
vi.mock("@/server/db", () => ({ getDb: () => db }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, delete: () => undefined }) }));
vi.mock("@/server/colleges/institutions", () => ({ findWhitelistedDomain: async () => ({ institutionId: "inst-1" }) }));
vi.mock("@/server/auth/viewer", () => ({ getViewerInstitutionId: async () => "viewer-hub" }));
vi.mock("@/server/referrals/attach", () => ({ attachInviter: vi.fn(async () => undefined) }));
vi.mock("@/server/platform/email", () => ({ sendEmail: vi.fn(async () => undefined) }));
vi.mock("@/server/telegram/admin-log", () => ({ logAdminEvent: vi.fn() }));

const { completeOnboarding } = await import("@/server/onboarding/actions");

const submit = (extra: Record<string, string> = {}) => {
  const form = new FormData();
  const base = { username: "asha_rao", displayName: "Asha Rao", course: "B.Tech", branch: "CSE", year: "2" };
  for (const [key, value] of Object.entries({ ...base, ...extra })) form.set(key, value);
  return completeOnboarding(form);
};
const inserted = () => db.writes.find((w) => w.op === "insert")?.data;

beforeEach(() => {
  db = createFakeDb();
  vi.mocked(hexclaveServerApp.getUser).mockResolvedValue({
    id: "user-me",
    primaryEmail: "asha@college.edu",
    primaryEmailVerified: true,
  } as never);
});

describe("the birth date in onboarding", () => {
  it("is private unless the member says otherwise", async () => {
    expect(await submit({ dob: "2004-08-23" })).toMatchObject({ success: true });
    expect(inserted()).toMatchObject({ dob: "2004-08-23", isDobPrivate: true });
  });

  it("is shown when the member chose that", async () => {
    await submit({ dob: "2004-08-23", isDobPrivate: "false" });
    expect(inserted()).toMatchObject({ isDobPrivate: false });
  });

  it("can't be moved to an adult one by filling in the form again", async () => {
    db.rows.userProfiles = [{ id: "me", onboardingCompleted: true, isCollegeVerified: true, dob: MINOR }];
    const result = await submit({ dob: "2001-06-05" });
    expect(result.success).toBe(false);
    expect(db.writes).toHaveLength(0);
  });
});

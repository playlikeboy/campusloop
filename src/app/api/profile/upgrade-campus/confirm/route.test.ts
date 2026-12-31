import { beforeEach, describe, expect, it, vi } from "vitest";
import { userProfiles } from "@/server/db/schema";
import { createFakeDb, type FakeDb, fakeProfile } from "@/test/fake-db";

let db: FakeDb;
const EMAIL = "riya@college.edu";
const channel = { value: EMAIL, isVerified: true, update: vi.fn(async () => {}) };
const user = { id: "user-me", primaryEmail: "riya@gmail.com", listContactChannels: async () => [channel] };

vi.mock("@/server/db", () => ({ getDb: () => db }));
vi.mock("@/server/auth/hexclave", () => ({
  hexclaveServerApp: { getUser: vi.fn(async () => user), listUsers: vi.fn(async () => []) },
}));
vi.mock("@/server/platform/server-cache", () => ({ invalidateProfileCache: vi.fn() }));
vi.mock("@/server/platform/background", () => ({ runInBackground: vi.fn() }));
vi.mock("@/server/platform/email", () => ({ sendEmail: vi.fn(async () => {}) }));
vi.mock("@/server/referrals/credit", () => ({ creditInviteSafely: vi.fn(async () => {}) }));
vi.mock("@/server/telegram/admin-log", () => ({ logAdminEvent: vi.fn() }));

const { POST } = await import("./route");

const confirm = () =>
  POST(
    new Request("http://x/api/profile/upgrade-campus/confirm", {
      method: "POST",
      body: JSON.stringify({ collegeEmail: EMAIL }),
    })
  );

/** Signs in with this profile; nobody else holds the college address. */
function signInAs(overrides: Record<string, unknown>) {
  db.query.userProfiles.findFirst
    .mockResolvedValueOnce(fakeProfile({ status: "ACTIVE", ...overrides }))
    .mockResolvedValue(undefined);
}

beforeEach(() => {
  db = createFakeDb();
  channel.update.mockClear();
  db.rows.institutionDomains = [
    { domain: "college.edu", institution: { id: "inst-1", name: "College", slug: "college" } },
  ];
});

describe("confirming a college address", () => {
  it.each(["BANNED", "SUSPENDED"])("changes nothing for a member who is %s", async (status) => {
    signInAs({ status });
    const res = await confirm();
    expect(res.status).toBe(403);
    expect(channel.update).not.toHaveBeenCalled();
    expect(db.writes).toEqual([]);
  });

  it("verifies a member and leaves role and status as they are", async () => {
    signInAs({ role: "ADMIN" });
    const res = await confirm();
    expect(res.status).toBe(200);
    const written = db.writes.filter((w) => w.op === "update" && w.table === userProfiles);
    expect(written).toHaveLength(1);
    expect(written[0].data).toMatchObject({ institutionId: "inst-1", email: EMAIL, isCollegeVerified: true });
    expect(written[0].data).not.toHaveProperty("role");
    expect(written[0].data).not.toHaveProperty("status");
  });
});

import { beforeEach, expect, it, vi } from "vitest";
import { createFakeDb, type FakeDb, fakeProfile } from "@/test/fake-db";

let db: FakeDb;

vi.mock("@/server/db", () => ({ getDb: () => db }));
vi.mock("@/server/auth/require-profile", () => ({
  requireProfile: vi.fn(async () => ({ ok: true, user: { id: "user-me" }, profile: fakeProfile() })),
}));

const { PATCH } = await import("./route");

const MINOR = `${new Date().getUTCFullYear() - 15}-01-01`;

function save(savedDob: string | null, body: Record<string, unknown>) {
  db.rows.userProfiles = [fakeProfile({ dob: savedDob })];
  return PATCH(new Request("http://x/api/profile/me", { method: "PATCH", body: JSON.stringify(body) }));
}

beforeEach(() => {
  db = createFakeDb();
});

it("saves the other fields when an old malformed date was not touched", async () => {
  const res = await save("12/05/2003", { bio: "Hi", dob: "12/05/2003" });
  expect(res.status).toBe(200);
  expect(db.writes[0].data).toMatchObject({ bio: "Hi" });
  expect(db.writes[0].data).not.toHaveProperty("dob");
});

it("refuses a new date that does not exist", async () => {
  const res = await save("2003-05-12", { dob: "2003-02-31" });
  expect(res.status).toBe(400);
  expect(db.writes).toHaveLength(0);
});

it("does not let a member under 18 make themselves older", async () => {
  const res = await save(MINOR, { dob: "2001-01-01" });
  expect(res.status).toBe(403);
  expect(db.writes).toHaveLength(0);
});

it("saves a corrected date", async () => {
  const res = await save("12/05/2003", { dob: "2003-05-12" });
  expect(res.status).toBe(200);
  expect(db.writes[0].data).toMatchObject({ dob: "2003-05-12" });
});

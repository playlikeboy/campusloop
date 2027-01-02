import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeDb, type FakeDb, fakeProfile } from "@/test/fake-db";

let db: FakeDb;

vi.mock("@/server/db", () => ({ getDb: () => db }));
vi.mock("@/server/auth/require-profile", () => ({
  requireProfile: vi.fn(async () => ({ ok: true, profile: fakeProfile() })),
}));
vi.mock("@/server/auth/trust-server", () => ({ requireCapability: vi.fn(async () => null) }));

const { POST } = await import("./route");

async function create(body: Record<string, unknown>) {
  const res = await POST(
    new Request("http://x/api/communities/hub/create", { method: "POST", body: JSON.stringify(body) }) as never
  );
  expect(res.status).toBe(200);
  return db.writes[0].data as Record<string, unknown>;
}

beforeEach(() => {
  db = createFakeDb();
});

describe("what a board listing stores", () => {
  it.each([
    [0, 0],
    ["120", 120],
    [undefined, 50],
  ])("stores a seat price of %j as %i", async (pricePerSeat, stored) => {
    expect(await create({ hubType: "rideshare", destination: "Airport", pricePerSeat })).toMatchObject({
      pricePerSeat: stored,
    });
  });

  it("keeps the photos of a room", async () => {
    const images = ["https://i.example/room.jpg"];
    expect(await create({ hubType: "housing", title: "Room", images })).toMatchObject({
      images: JSON.stringify(images),
    });
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";

const listStatePages = vi.hoisted(() => vi.fn());
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));
vi.mock("@/server/colleges/directory", async (original) => ({ ...(await original<object>()), listStatePages }));
vi.mock("@/server/db", async () =>
  (await import("@/test/mock-db")).mockDbModule({
    selectRows: [{ id: "c1", slug: "mit", createdAt: new Date("2026-09-01"), updatedAt: null }],
  })
);

import { GET } from "./route";

beforeEach(() => {
  listStatePages.mockReset();
});

describe("colleges.xml", () => {
  it("lists state pages abroad next to the college pages", async () => {
    listStatePages.mockResolvedValue([
      { country: "US", state: "Pennsylvania", colleges: 32 },
      { country: "US", state: "North Carolina", colleges: 12 },
    ]);
    const xml = await (await GET()).text();
    expect(xml).toContain("<loc>https://campusloop.space/colleges?state=Pennsylvania&amp;country=US</loc>");
    expect(xml).toContain("<loc>https://campusloop.space/colleges?state=North+Carolina&amp;country=US</loc>");
    expect(xml).toContain("<loc>https://campusloop.space/college/mit</loc>");
  });

  it("still lists the colleges when the states cannot be read", async () => {
    listStatePages.mockRejectedValue(new Error("db down"));
    const xml = await (await GET()).text();
    expect(xml).not.toContain("state=");
    expect(xml).toContain("<loc>https://campusloop.space/college/mit</loc>");
  });
});

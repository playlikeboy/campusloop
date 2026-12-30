import { describe, expect, it, vi } from "vitest";

vi.mock("@/server/db", () => ({ getDb: vi.fn() }));
vi.mock("@/server/recommendations/viewer-affinity", () => ({ getViewerAffinity: vi.fn() }));
vi.mock("@/server/recommendations/experiments", () => ({ getRankingVariant: vi.fn() }));

const { adjacentStoryIds } = await import("./stories-tray");

const s = (id: string) => ({ id }) as never;
const tray = [{ stories: [s("me1")] }, { stories: [s("friend1"), s("friend2")] }, { stories: [s("follow1")] }];

describe("adjacentStoryIds", () => {
  it("walks the tray in its order, crossing from one person to the next", () => {
    expect(adjacentStoryIds(tray, "me1")).toEqual({ prevStoryId: null, nextStoryId: "friend1" });
    expect(adjacentStoryIds(tray, "friend2")).toEqual({ prevStoryId: "friend1", nextStoryId: "follow1" });
    expect(adjacentStoryIds(tray, "follow1")).toEqual({ prevStoryId: "friend2", nextStoryId: null });
  });

  it("gives a story outside the tray no neighbours instead of walking every story site-wide", () => {
    expect(adjacentStoryIds(tray, "stranger")).toEqual({ prevStoryId: null, nextStoryId: null });
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { McpContext } from "@/lib/mcp/types";
import { createFakeDb, type FakeDb, fakeProfile } from "@/test/fake-db";
import { keepMembers } from "@/test/fake-members";

let db: FakeDb;
vi.mock("@/server/db", () => ({ getDb: () => db }));

const { MCP_TOOL_EXECUTORS } = await import("./tool-executors");

const context = {
  userId: "me",
  institutionId: "inst-1",
  institutionName: "BIT",
  user: fakeProfile(),
} as unknown as McpContext;

const send = (action: "JOIN" | "LEAVE") =>
  MCP_TOOL_EXECUTORS.campusloop_join_leave_community(context, { communityId: "club", action });

const mine = (status: string, role = "MEMBER") => [{ communityId: "club", userId: "me", role, status }];

beforeEach(() => {
  db = createFakeDb();
  db.rows.communities = [{ id: "club", name: "Chess", privacy: "PUBLIC", creatorId: "founder" }];
});

describe("campusloop_join_leave_community", () => {
  it("does not let a banned member back in by leaving and joining again", async () => {
    const members = keepMembers(db, mine("BANNED"));
    await expect(send("JOIN")).rejects.toThrow("You are banned from this community");
    await send("LEAVE");
    await expect(send("JOIN")).rejects.toThrow("You are banned from this community");
    expect(members()).toMatchObject(mine("BANNED"));
  });

  it("joins and leaves a public club", async () => {
    const members = keepMembers(db);
    expect(await send("JOIN")).toEqual({ success: true, action: "JOINED", status: "ACTIVE", communityName: "Chess" });
    expect(members()).toMatchObject(mine("ACTIVE"));
    expect(await send("LEAVE")).toEqual({ success: true, action: "LEFT", communityName: "Chess" });
    expect(members()).toEqual([]);
  });

  it("says that a request to a private club still waits", async () => {
    db.rows.communities = [{ id: "club", name: "Chess", privacy: "PRIVATE", creatorId: "founder" }];
    const members = keepMembers(db);
    expect(await send("JOIN")).toMatchObject({ action: "REQUESTED", status: "PENDING" });
    expect(await send("JOIN")).toMatchObject({ action: "REQUESTED", status: "PENDING" });
    expect(members()).toMatchObject(mine("PENDING"));
  });

  it("does not let the founding creator leave", async () => {
    db.rows.communities = [{ id: "club", name: "Chess", privacy: "PUBLIC", creatorId: "me" }];
    const members = keepMembers(db, mine("ACTIVE", "ADMIN"));
    await expect(send("LEAVE")).rejects.toThrow("The founding creator cannot leave the community");
    expect(members()).toHaveLength(1);
  });
});

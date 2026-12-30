import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeDb, type FakeDb, fakeProfile } from "@/test/fake-db";
import type { McpContext } from "@/lib/mcp/types";

let db: FakeDb;
vi.mock("@/server/db", () => ({ getDb: () => db }));
vi.mock("@/server/platform/redis", () => ({ getRedis: () => null }));
vi.mock("@/server/auth/viewer", () => ({ getViewerInstitutionId: async () => "hub" }));

const { assertCommentAllowed, assertNoAdvert, assertToolAllowed, mcpPostStatus } = await import("./member-guard");
const { clearMemberAccessCache } = await import("@/server/auth/trust-server");

const ADVERT = "Compare HR software plans here https://telegra.ph/hr-tools";
const as = (overrides: Record<string, unknown>) =>
  ({ userId: "me", institutionId: "inst", institutionName: "BIT", user: fakeProfile(overrides) }) as unknown as McpContext;

const member = as({ isCollegeVerified: false, status: "ACTIVE" });
const verified = as({ isCollegeVerified: true, status: "ACTIVE" });

beforeEach(() => {
  db = createFakeDb();
  clearMemberAccessCache();
});

describe("MCP tools follow the website's member rules", () => {
  it("keeps anonymous posting for verified students", async () => {
    await expect(assertToolAllowed(member, "campusloop_create_confession")).rejects.toThrow();
    await expect(assertToolAllowed(verified, "campusloop_create_confession")).resolves.toBeUndefined();
  });

  it("refuses a banned member, also a verified one", async () => {
    const banned = as({ isCollegeVerified: true, status: "BANNED" });
    await expect(assertToolAllowed(banned, "campusloop_create_post")).rejects.toThrow("banned");
  });

  it("leaves tools that only read alone", async () => {
    await expect(assertToolAllowed(member, "campusloop_get_feed")).resolves.toBeUndefined();
  });

  it("sends an advert to review instead of publishing it", async () => {
    db.selectResults.push([], []);
    const decision = await mcpPostStatus(member, ADVERT, { status: "PUBLISHED", riskScore: 0 } as never);
    expect(decision.status).toBe("PENDING_REVIEW");
  });

  it("refuses adverts in comments, articles and bot posts", async () => {
    db.selectResults.push([], []);
    await expect(assertCommentAllowed(member, ADVERT)).rejects.toThrow("advert");
    expect(() => assertNoAdvert(member, "Title", ADVERT)).toThrow("advert");
    expect(() => assertNoAdvert(verified, "Title", ADVERT)).not.toThrow();
  });
});

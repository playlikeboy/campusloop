import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { userMcpKeys } from "@/server/db/schema";
import { createFakeDb, type FakeDb, fakeProfile } from "@/test/fake-db";

let db: FakeDb;
vi.mock("@/server/db", () => ({ getDb: () => db }));

const { authenticateMcpKey, extractMcpKeyFromRequest } = await import("./auth");

const KEY = "cl_mcp_secret123";
const request = (path = "/api/mcp", headers: Record<string, string> = {}) =>
  new Request(`https://campusloop.space${path}`, { headers });

describe("where an MCP key may be sent", () => {
  it.each(["key", "token", "apiKey", "api_key", "access_token", "x-api-key"])(
    "ignores a key in the address (?%s=), because addresses end up in logs",
    (name) => {
      expect(extractMcpKeyFromRequest(request(`/api/mcp?${name}=${KEY}`))).toBeNull();
    }
  );

  it.each([
    ["authorization", `Bearer ${KEY}`],
    ["authorization", `bearer   ${KEY}  `],
    ["x-campusloop-mcp-key", KEY],
    ["x-mcp-key", KEY],
    ["x-api-key", ` ${KEY} `],
  ])("reads the key from the %s header (%j)", (header, value) => {
    expect(extractMcpKeyFromRequest(request("/api/mcp", { [header]: value }))).toBe(KEY);
  });

  it("finds no key when there is none, or with another sign-in scheme", () => {
    expect(extractMcpKeyFromRequest(request())).toBeNull();
    expect(extractMcpKeyFromRequest(request("/api/mcp", { authorization: "Basic dXNlcjpwYXNz" }))).toBeNull();
    expect(extractMcpKeyFromRequest(request("/api/mcp", { authorization: "Bearer " }))).toBeNull();
  });
});

describe("which MCP keys are accepted", () => {
  const storedKey = { id: "key-1", userId: "me", isActive: true, permissions: ["read", "write"] };

  beforeEach(() => {
    db = createFakeDb();
    db.rows.userMcpKeys = [storedKey];
    db.rows.userProfiles = [fakeProfile({ status: "ACTIVE", institution: { name: "BIT Mesra" } })];
    for (const name of ["CAMPUSLOOP_MCP_API_KEY", "MCP_API_KEY", "MCP_EVENTS_API_KEY"]) vi.stubEnv(name, "");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("gives a key its owner and exactly the permissions stored with it", async () => {
    expect(await authenticateMcpKey(` ${KEY} `, "Cursor/1.0")).toMatchObject({
      userId: "me",
      keyId: "key-1",
      institutionName: "BIT Mesra",
      permissions: ["read", "write"],
      clientInfo: "Cursor/1.0",
    });
    expect(db.writes.map((w) => w.table)).toEqual([userMcpKeys]);
  });

  it("refuses a paused key", async () => {
    db.rows.userMcpKeys = [{ ...storedKey, isActive: false }];
    await expect(authenticateMcpKey(KEY)).rejects.toThrow("MCP API key is paused or deactivated");
    expect(db.query.userProfiles.findFirst).not.toHaveBeenCalled();
    expect(db.writes).toHaveLength(0);
  });

  it("refuses an unknown key", async () => {
    db.rows.userMcpKeys = [];
    await expect(authenticateMcpKey(KEY)).rejects.toThrow("Invalid MCP API key");
  });

  it("refuses a key whose owner deleted the account", async () => {
    db.rows.userProfiles = [];
    await expect(authenticateMcpKey(KEY)).rejects.toThrow("Associated student profile not found");
  });

  it("refuses a blank key without asking the database", async () => {
    await expect(authenticateMcpKey("   ")).rejects.toThrow("Missing MCP API key");
    expect(db.query.userMcpKeys.findFirst).not.toHaveBeenCalled();
  });

  it("does not take a key that only starts like the master key", async () => {
    vi.stubEnv("CAMPUSLOOP_MCP_API_KEY", "master-key-0123456789");
    db.rows.userMcpKeys = [];
    for (const guess of ["master-key-012345678", "master-key-0123456780", "master-key-01234567890"]) {
      await expect(authenticateMcpKey(guess)).rejects.toThrow("Invalid MCP API key");
    }
    expect(db.query.userProfiles.findFirst).not.toHaveBeenCalled();
  });
});

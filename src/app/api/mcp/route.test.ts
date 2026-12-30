import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { JsonRpcResponse } from "@/lib/mcp/types";
import { posts } from "@/server/db/schema";
import { createFakeDb, type FakeDb, fakeProfile } from "@/test/fake-db";

let db: FakeDb;
vi.mock("@/server/db", () => ({ getDb: () => db }));
vi.mock("@/server/platform/redis", () => ({ getRedis: () => null }));

const { GET, POST } = await import("./route");

const KEY = "cl_mcp_secret123";
const URL_ = "https://campusloop.space/api/mcp";
const withKey = { authorization: `Bearer ${KEY}` };

const createPost = JSON.stringify({
  jsonrpc: "2.0",
  id: 1,
  method: "tools/call",
  params: { name: "campusloop_create_post", arguments: { body: "Hello" } },
});
const send = (headers: Record<string, string>, body = createPost, url = URL_) =>
  POST(new Request(url, { method: "POST", headers, body }));

beforeEach(() => {
  db = createFakeDb();
  for (const name of ["CAMPUSLOOP_MCP_API_KEY", "MCP_API_KEY", "MCP_EVENTS_API_KEY"]) vi.stubEnv(name, "");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("GET /api/mcp", () => {
  it("describes the server without repeating the caller's key", async () => {
    const res = await GET(new Request(URL_, { headers: withKey }));
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).not.toContain(KEY);
    expect(JSON.parse(text)).toMatchObject({
      endpoints: {
        streamableHttp: "/api/mcp",
        sse: "/api/mcp/sse",
        message: "/api/mcp/message?sessionId=SESSION_ID",
      },
      sampleIdeConfig: {
        cursor: { mcpServers: { campusloop: { headers: { Authorization: "Bearer YOUR_MCP_KEY" } } } },
      },
    });
  });
});

describe("POST /api/mcp", () => {
  async function expectUnauthorized(res: Response, reason: string) {
    expect(res.status).toBe(401);
    const text = await res.text();
    expect(text).not.toContain(KEY);
    const { error } = JSON.parse(text) as JsonRpcResponse;
    expect(error?.code).toBe(-32001);
    expect(error?.message).toContain(reason);
    expect(db.writes).toHaveLength(0);
  }

  it("needs a key in a header, not in the address", async () => {
    await expectUnauthorized(await send({}), "Missing MCP API key");
    await expectUnauthorized(await send({}, createPost, `${URL_}?key=${KEY}`), "Missing MCP API key");
  });

  it("refuses a key it does not know, without repeating it", async () => {
    await expectUnauthorized(await send(withKey), "Invalid MCP API key");
  });

  it("holds a request to the permissions stored with its key", async () => {
    db.rows.userMcpKeys = [{ id: "key-1", userId: "me", isActive: true, permissions: ["read"] }];
    db.rows.userProfiles = [fakeProfile({ status: "ACTIVE" })];
    const { error } = (await (await send(withKey)).json()) as JsonRpcResponse;
    expect(error?.message).toBe("MCP key lacks required permission 'write' for 'campusloop_create_post'.");
    expect(db.writes.some((w) => w.table === posts)).toBe(false);
  });

  it("answers 400 to a body that is not JSON", async () => {
    db.rows.userMcpKeys = [{ id: "key-1", userId: "me", isActive: true, permissions: ["read"] }];
    db.rows.userProfiles = [fakeProfile({ status: "ACTIVE" })];
    const res = await send(withKey, "{not json");
    expect(res.status).toBe(400);
    expect(((await res.json()) as JsonRpcResponse).error?.code).toBe(-32700);
  });
});

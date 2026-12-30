import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeDb, type FakeDb, fakeProfile } from "@/test/fake-db";

let db: FakeDb;
vi.mock("@/server/db", () => ({ getDb: () => db }));

const { GET } = await import("./route");

const KEY = "cl_mcp_private_token";
const URL_ = "https://campusloop.space/api/mcp/sse";
const withKey = { authorization: `Bearer ${KEY}` };

beforeEach(() => {
  db = createFakeDb();
  for (const name of ["CAMPUSLOOP_MCP_API_KEY", "MCP_API_KEY", "MCP_EVENTS_API_KEY"]) vi.stubEnv(name, "");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("GET /api/mcp/sse", () => {
  it("opens no stream without a key in a header", async () => {
    expect((await GET(new Request(URL_))).status).toBe(401);
    expect((await GET(new Request(`${URL_}?key=${KEY}`))).status).toBe(401);
  });

  it("opens no stream for an unknown key and does not repeat it", async () => {
    const res = await GET(new Request(URL_, { headers: withKey }));
    expect(res.status).toBe(401);
    expect(await res.text()).toBe("Authentication failed: Invalid MCP API key");
  });

  it("sends a message address with a session id and without the key", async () => {
    db.rows.userMcpKeys = [{ id: "key-1", userId: "me", isActive: true, permissions: ["read"] }];
    db.rows.userProfiles = [fakeProfile({ status: "ACTIVE" })];
    const connection = new AbortController();
    const res = await GET(new Request(URL_, { headers: withKey, signal: connection.signal }));
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("text/event-stream");

    const { value } = await res.body!.getReader().read();
    const event = new TextDecoder().decode(value);
    expect(event).toMatch(/^event: endpoint\ndata: \/api\/mcp\/message\?sessionId=[0-9a-f-]{36}\n\n$/);
    expect(event).not.toContain(KEY);
    // Closing the connection also stops the 20 second heartbeat.
    connection.abort();
  });
});

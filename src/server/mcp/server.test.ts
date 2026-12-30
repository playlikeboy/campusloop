import { beforeEach, describe, expect, it, vi } from "vitest";
import { CAMPUSLOOP_MCP_TOOLS } from "@/lib/mcp/tools-catalog";
import type { McpContext } from "@/lib/mcp/types";
import { mcpAuditLogs } from "@/server/db/schema";
import { createFakeDb, type FakeDb, fakeProfile } from "@/test/fake-db";

let db: FakeDb;
const executor = vi.fn(async (_context: McpContext, _args: Record<string, unknown>) => ({ done: true }));
const assertToolAllowed = vi.fn(async () => {});

vi.mock("@/server/db", () => ({ getDb: () => db }));
// Every tool name leads to the same spy, so a test sees whether a tool ran and nothing really runs.
vi.mock("./tool-executors", () => ({ MCP_TOOL_EXECUTORS: new Proxy({}, { get: () => executor }) }));
vi.mock("./member-guard", () => ({ assertToolAllowed }));

const { handleMcpJsonRpc } = await import("./server");

const PERMISSION_DENIED = -32003;
const UNKNOWN_TOOL = -32601;

const keyWith = (...permissions: string[]) =>
  ({
    userId: "me",
    keyId: "key-1",
    user: fakeProfile(),
    institutionId: "inst-1",
    institutionName: "BIT Mesra",
    permissions,
    clientInfo: "Cursor/1.0",
  }) as unknown as McpContext;

const callTool = (name: string, context: McpContext, args: Record<string, unknown> = {}) =>
  handleMcpJsonRpc(
    { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } },
    context
  );

const auditRows = () => db.writes.filter((w) => w.table === mcpAuditLogs).map((w) => w.data);

beforeEach(() => {
  db = createFakeDb();
  executor.mockClear();
  assertToolAllowed.mockReset().mockResolvedValue(undefined);
});

describe("MCP tools need the matching permission on the key", () => {
  it.each([
    ["campusloop_create_post", "write", ["read"]],
    ["campusloop_create_confession", "write", ["read"]],
    ["campusloop_add_comment", "write", ["read"]],
    ["campusloop_vote_post", "write", ["read", "chat"]],
    ["campusloop_register_event", "write", ["read"]],
    ["campusloop_send_direct_message", "chat", ["read", "write"]],
    ["campusloop_get_chat_history", "chat", ["read", "write"]],
    ["campusloop_list_chats", "chat", ["read", "write"]],
    ["campusloop_trigger_community_webhook", "exclusive", ["read", "write", "chat"]],
    ["campusloop_ask_academic_tutor", "exclusive", ["read", "write", "chat"]],
    ["campusloop_get_feed", "read", ["write", "chat", "exclusive"]],
  ])("%s is blocked without '%s'", async (tool, permission, granted) => {
    const response = await callTool(tool, keyWith(...granted));
    expect(response.result).toBeUndefined();
    expect(response.error).toEqual({
      code: PERMISSION_DENIED,
      message: `MCP key lacks required permission '${permission}' for '${tool}'.`,
    });
    expect(executor).not.toHaveBeenCalled();
    expect(auditRows()).toEqual([
      expect.objectContaining({
        keyId: "key-1",
        userId: "me",
        toolName: tool,
        status: "BLOCKED",
        errorSummary: `Missing MCP permission: ${permission}`,
      }),
    ]);
  });

  it("blocks a tool called by its short name too", async () => {
    const response = await callTool("create_post", keyWith("read"));
    expect(response.error).toMatchObject({ code: PERMISSION_DENIED });
    expect(executor).not.toHaveBeenCalled();
  });

  it("opens no tool to a key without permissions", async () => {
    for (const { name } of CAMPUSLOOP_MCP_TOOLS) {
      expect((await callTool(name, keyWith())).error?.code, name).toBe(PERMISSION_DENIED);
    }
    expect(executor).not.toHaveBeenCalled();
  });

  it("opens only tools that look something up to a read-only key", async () => {
    const opened: string[] = [];
    for (const { name } of CAMPUSLOOP_MCP_TOOLS) {
      if (!(await callTool(name, keyWith("read"))).error) opened.push(name);
    }
    expect(opened).toContain("campusloop_get_feed");
    // A new tool with another verb must get its own permission in getRequiredMcpPermission.
    expect(opened.filter((name) => !/^campusloop_(get|list|search)_/.test(name))).toEqual([]);
  });

  it("runs a tool once the key has the permission, and logs it", async () => {
    const context = keyWith("read", "write");
    const response = await callTool("campusloop_create_post", context, { body: "Hello" });
    expect(executor).toHaveBeenCalledWith(context, { body: "Hello" });
    expect(response.result).toMatchObject({ isError: false });
    expect(auditRows()).toEqual([
      expect.objectContaining({ toolName: "campusloop_create_post", status: "SUCCESS" }),
    ]);
  });

  it("does not run a tool the member rules refuse, whatever the key may do", async () => {
    assertToolAllowed.mockRejectedValue(new Error("Verify your student status first."));
    const response = await callTool("campusloop_create_post", keyWith("read", "write"));
    expect(response.result).toMatchObject({ isError: true });
    expect(JSON.stringify(response.result)).toContain("Verify your student status first.");
    expect(executor).not.toHaveBeenCalled();
    expect(auditRows()).toEqual([expect.objectContaining({ status: "ERROR" })]);
  });

  it.each(["campusloop_drop_tables", "constructor", "__proto__"])("knows no tool named %s", async (name) => {
    const response = await callTool(name, keyWith("read", "write", "chat", "exclusive"));
    expect(response.error?.code).toBe(UNKNOWN_TOOL);
    expect(executor).not.toHaveBeenCalled();
  });
});

describe("MCP resources", () => {
  const readFeed = (context: McpContext) =>
    handleMcpJsonRpc(
      { jsonrpc: "2.0", id: 1, method: "resources/read", params: { uri: "campusloop://feed/latest" } },
      context
    );

  it("need the read permission, like the tools behind them", async () => {
    const blocked = await readFeed(keyWith("write", "chat"));
    expect(blocked.error?.code).toBe(PERMISSION_DENIED);
    expect(executor).not.toHaveBeenCalled();
    const allowed = await readFeed(keyWith("read"));
    expect(allowed.error).toBeUndefined();
    expect(executor).toHaveBeenCalledTimes(1);
  });
});

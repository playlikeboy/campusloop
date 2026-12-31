import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeDb, type FakeDb } from "@/test/fake-db";

let db: FakeDb;
vi.mock("@/server/db", () => ({ getDb: () => db }));

const { GET, POST } = await import("./route");

const KEY = "test-events-key";

const event = (overrides: Record<string, unknown> = {}) => ({
  id: "ev1",
  slug: "hackathon",
  title: "Hackathon",
  organizerProfileId: "organizer",
  institutionId: "inst-1",
  status: "PUBLISHED",
  visibility: "PUBLIC",
  mode: "ONLINE",
  meetingUrl: "https://meet.example/room",
  startDate: new Date("2027-01-10T10:00:00Z"),
  endDate: new Date("2027-01-11T10:00:00Z"),
  createdAt: new Date("2026-12-01T10:00:00Z"),
  updatedAt: new Date("2026-12-01T10:00:00Z"),
  ...overrides,
});

const open = (query: string, headers: Record<string, string> = {}) =>
  GET(new Request(`http://x/mcp/events?${query}`, { headers: { accept: "application/json", ...headers } }));

const readResource = async (uri: string, headers: Record<string, string> = {}) => {
  const body = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "resources/read", params: { uri } });
  await POST(
    new Request("http://x/mcp/events", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body,
    })
  );
  const [{ where }] = db.query.events.findMany.mock.calls[0] as unknown as [{ where?: SQL }];
  return where ? new PgDialect().sqlToQuery(where).params : [];
};

beforeEach(() => {
  db = createFakeDb();
  vi.stubEnv("MCP_EVENTS_API_KEY", KEY);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("the page for people", () => {
  it("shows what an organizer typed as text", async () => {
    const script = `<img src=x onerror="alert(1)">`;
    db.rows.events = [
      event({
        title: script,
        tagline: script,
        clubName: script,
        eventType: script,
        slug: `x"><script>alert(1)</script>`,
        meetingUrl: "javascript:alert(1)",
      }),
    ];
    const res = await GET(new Request("http://x/mcp/events", { headers: { accept: "text/html" } }));
    const page = await res.text();
    expect(res.headers.get("Content-Type")).toContain("text/html");
    expect(page).toContain("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;");
    expect(page).not.toContain("<img src=x");
    expect(page).not.toContain("<script>alert(1)");
    expect(page).not.toContain("javascript:alert");
  });
});

describe("opening one event without the API key", () => {
  it.each([
    ["a draft", { status: "DRAFT" }],
    ["a cancelled event", { status: "CANCELLED" }],
    ["a private event", { visibility: "PRIVATE" }],
  ])("answers 404 for %s", async (_case, overrides) => {
    db.rows.events = [event(overrides)];
    for (const query of ["id=ev1", "slug=hackathon"]) {
      const res = await open(query);
      expect(res.status).toBe(404);
      const text = await res.text();
      expect(text).toContain("Event not found");
      expect(text).not.toContain("meet.example");
    }
  });

  it.each(["PUBLIC", "UNLISTED"])("opens a published %s event", async (visibility) => {
    db.rows.events = [event({ visibility })];
    expect((await open("id=ev1")).status).toBe(200);
  });

  it("opens a draft for a caller with the key", async () => {
    db.rows.events = [event({ status: "DRAFT", visibility: "PRIVATE" })];
    expect((await open("id=ev1", { "x-api-key": KEY })).status).toBe(200);
  });
});

describe("the event resources of the MCP server", () => {
  it("lists published public events only without the API key", async () => {
    expect(await readResource("campusloop://events/recent")).toEqual(["PUBLISHED", "PUBLIC"]);
  });

  it("keeps the same limit on the remote list", async () => {
    expect(await readResource("campusloop://events/remote")).toEqual(["ONLINE", "PUBLISHED", "PUBLIC"]);
  });

  it("lists every event for a caller with the key", async () => {
    expect(await readResource("campusloop://events/recent", { "x-api-key": KEY })).toEqual([]);
  });
});

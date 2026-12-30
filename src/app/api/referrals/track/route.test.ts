import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  link: null as null | Record<string, unknown>,
  members: new Map<string, { username: string }>(),
}));

vi.mock("@/server/db", async () => {
  const { PgDialect } = await import("drizzle-orm/pg-core");
  const dialect = new PgDialect();
  // biome-ignore lint/suspicious/noExplicitAny: test double for drizzle SQL objects
  const params = (q: any) => dialect.sqlToQuery(q).params;
  const chain = { values: async () => undefined, set: () => ({ where: async () => undefined }) };
  const db = {
    query: {
      shortLinks: { findFirst: vi.fn(async () => state.link ?? undefined) },
      userProfiles: {
        findFirst: vi.fn(async (args: { where: unknown }) => state.members.get(String(params(args.where)[0]))),
      },
    },
    insert: () => chain,
    update: () => chain,
  };
  return { getDb: () => db };
});

import { POST } from "./route";

const track = (ref: string) =>
  POST(new Request("https://campusloop.space/api/referrals/track", { method: "POST", body: JSON.stringify({ ref }) }));
const refCookie = (res: Response) => res.headers.getSetCookie().find((c) => c.startsWith("campusloop_ref="));

beforeEach(() => {
  state.link = null;
  state.members = new Map([
    ["sh20raj", { username: "sh20raj" }],
    ["p-owner", { username: "riya_k" }],
  ]);
});

describe("POST /api/referrals/track", () => {
  it("remembers a member's ?ref= username", async () => {
    expect(refCookie(await track("Sh20Raj"))).toMatch(/^campusloop_ref=sh20raj;/);
  });
  it("stores a short link's owner, never the slug", async () => {
    state.link = { id: "l1", slug: "fest24", createdBy: "p-owner" };
    expect(refCookie(await track("fest24"))).toMatch(/^campusloop_ref=riya_k;/);
  });
  it("sets nothing for a ref that is not a member, so it cannot overwrite a real invite", async () => {
    expect(refCookie(await track("producthunt"))).toBeUndefined();
    expect(refCookie(await track("launches.uicomet.com"))).toBeUndefined();
    expect(refCookie(await track("utm:instagram"))).toBeUndefined();
  });
});

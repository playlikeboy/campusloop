import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  link: null as null | Record<string, unknown>,
  owner: null as null | { username: string },
}));

vi.mock("@/server/db", () => {
  const chain = { values: async () => undefined, set: () => ({ where: async () => undefined }) };
  const db = {
    query: {
      shortLinks: { findFirst: vi.fn(async () => state.link) },
      userProfiles: { findFirst: vi.fn(async () => state.owner ?? undefined) },
    },
    insert: () => chain,
    update: () => chain,
  };
  return { getDb: () => db };
});

import { GET } from "./route";

const call = (slug: string) =>
  GET(new Request(`https://campusloop.space/s/${slug}`), { params: Promise.resolve({ slug }) });

beforeEach(() => {
  state.link = { id: "l1", slug: "fest24", targetUrl: "/join", createdBy: "p-owner" };
  state.owner = { username: "riya_k" };
});

describe("GET /s/[slug]", () => {
  it("attributes the visit to the link owner's username, not the slug", async () => {
    const res = await call("fest24");
    expect(res.status).toBe(302);
    const cookie = res.headers.getSetCookie().find((c) => c.startsWith("campusloop_ref="));
    expect(cookie).toMatch(/^campusloop_ref=riya_k;/);
  });
  it("sets no referral cookie for a link without an owner", async () => {
    state.link = { ...state.link, createdBy: null };
    const res = await call("fest24");
    expect(res.headers.getSetCookie().some((c) => c.startsWith("campusloop_ref="))).toBe(false);
  });
});

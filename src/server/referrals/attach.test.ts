import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  /** Profiles by username. */
  byUsername: new Map<string, { id: string; userId: string }>(),
  /** referred_by_id per profile id: the guarded UPDATE only claims a null one. */
  referredBy: new Map<string, string | null>(),
  credits: [] as { profileId: string; steps: { join?: boolean; verified?: boolean } }[],
}));

vi.mock("@/server/db", async () => {
  const { PgDialect } = await import("drizzle-orm/pg-core");
  const dialect = new PgDialect();
  // biome-ignore lint/suspicious/noExplicitAny: test double for drizzle SQL objects
  const params = (q: any) => dialect.sqlToQuery(q).params;
  let pending: string | null = null;
  const db = {
    query: {
      userProfiles: {
        findFirst: vi.fn(async (args: { where: unknown }) => state.byUsername.get(String(params(args.where)[0]))),
      },
    },
    update: vi.fn(() => ({
      set: (values: { referredById: string }) => {
        pending = values.referredById;
        return {
          where: (where: unknown) => ({
            returning: async () => {
              const id = String(params(where)[0]);
              if (state.referredBy.get(id)) return [];
              state.referredBy.set(id, pending);
              return [{ id }];
            },
          }),
        };
      },
    })),
  };
  return { getDb: () => db };
});

vi.mock("./credit", () => ({
  creditInviteSafely: vi.fn(async (profileId: string, steps: { join?: boolean; verified?: boolean }) => {
    state.credits.push({ profileId, steps });
  }),
}));

import { attachInviter } from "./attach";

const base = { profileId: "p-new", userId: "u-new", isNewJoin: true, verified: false };

beforeEach(() => {
  state.byUsername = new Map([
    ["riya", { id: "p-riya", userId: "u-riya" }],
    ["self_me", { id: "p-new", userId: "u-new" }],
  ]);
  state.referredBy = new Map([["p-new", null]]);
  state.credits = [];
});

describe("attachInviter", () => {
  it("records the inviter and credits the join (cookie or typed answer alike)", async () => {
    const out = await attachInviter({ ...base, inviterUsername: "riya" });
    expect(out).toEqual({ claimed: true, inviterId: "p-riya" });
    expect(state.referredBy.get("p-new")).toBe("p-riya");
    expect(state.credits).toEqual([{ profileId: "p-new", steps: { join: true, verified: false } }]);
  });
  it("credits a profile that existed before onboarding but had not finished it", async () => {
    // Same call the action makes when existingProfile has onboarding_completed = false.
    const out = await attachInviter({ ...base, inviterUsername: "riya", isNewJoin: true });
    expect(out.claimed).toBe(true);
  });
  it("credits at most once: a second submit finds referred_by_id set", async () => {
    await attachInviter({ ...base, inviterUsername: "riya" });
    const again = await attachInviter({ ...base, inviterUsername: "riya" });
    expect(again.claimed).toBe(false);
    expect(state.credits).toHaveLength(1);
  });
  it("never credits an already-onboarded member, an unknown username or a self-invite", async () => {
    expect((await attachInviter({ ...base, inviterUsername: "riya", isNewJoin: false })).claimed).toBe(false);
    expect((await attachInviter({ ...base, inviterUsername: "nobody_here" })).claimed).toBe(false);
    expect((await attachInviter({ ...base, inviterUsername: "self_me" })).claimed).toBe(false);
    expect(state.credits).toHaveLength(0);
  });
  it("still pays the verification bonus for a verified college email without a new invite", async () => {
    await attachInviter({ ...base, inviterUsername: null, verified: true });
    expect(state.credits).toEqual([{ profileId: "p-new", steps: { join: false, verified: true } }]);
  });
});

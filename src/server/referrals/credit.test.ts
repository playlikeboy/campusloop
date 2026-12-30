import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  profiles: new Map<string, Record<string, unknown>>(),
  /** Rows the next `db.execute` calls return, in order. */
  executeResults: [] as { rows: Record<string, unknown>[] }[],
  executed: [] as string[],
  updates: 0,
}));

vi.mock("@/server/db", async () => {
  const { PgDialect } = await import("drizzle-orm/pg-core");
  const dialect = new PgDialect();
  // biome-ignore lint/suspicious/noExplicitAny: test double for drizzle SQL objects
  const render = (q: any) => dialect.sqlToQuery(q);
  const db = {
    query: {
      userProfiles: {
        findFirst: vi.fn(async (args: { where: unknown }) => {
          const { params } = render(args.where);
          return state.profiles.get(String(params[0]));
        }),
      },
    },
    execute: vi.fn(async (query: unknown) => {
      state.executed.push(render(query).sql);
      return state.executeResults.shift() ?? { rows: [] };
    }),
    update: vi.fn(() => ({
      set: () => ({
        where: () => ({
          returning: async () => {
            state.updates += 1;
            return [{ userId: "u-inviter" }];
          },
        }),
      }),
    })),
  };
  return { getDb: () => db };
});

const awardPoints = vi.hoisted(() => vi.fn(async () => ({ credited: 1 })));
vi.mock("@/server/social/gamification-server", () => ({ awardPoints }));
vi.mock("@/server/platform/server-cache", () => ({ invalidateProfileCache: vi.fn() }));
vi.mock("@/server/telegram/admin-log", () => ({ logAdminEvent: vi.fn() }));
vi.mock("@/server/telegram/dm-alerts", () => ({ sendTelegramDmAlert: vi.fn() }));

import { LP_ACTION_REWARDS } from "@/config/gamification";
import { creditInviteOnJoin, creditInviteOnVerify, creditInviteSafely } from "./credit";

const inviter = { id: "p-inviter", userId: "u-inviter", email: "riya@gmail.com", status: "ACTIVE", isAi: false, referredById: null };
const invited = { id: "p-invited", userId: "u-invited", email: "arjun@yahoo.com", status: "ACTIVE", isAi: false, referredById: "p-inviter" };

beforeEach(() => {
  state.profiles = new Map([
    [invited.id, invited],
    [inviter.id, inviter],
  ]);
  state.executeResults = [];
  state.executed = [];
  state.updates = 0;
  awardPoints.mockClear();
});

describe("creditInviteOnJoin", () => {
  it("credits the inviter and welcomes the friend when the ledger claim succeeds", async () => {
    state.executeResults.push({ rows: [{ id: "c1" }] });
    const out = await creditInviteOnJoin(invited.id);
    expect(out).toEqual({ credited: true, inviterId: inviter.id });
    expect(state.updates).toBe(1); // referral_count + 1
    expect(awardPoints).toHaveBeenCalledWith(inviter.id, LP_ACTION_REWARDS.REFERRAL_SIGNUP, "REFERRAL_SIGNUP", expect.anything());
    expect(awardPoints).toHaveBeenCalledWith(invited.id, LP_ACTION_REWARDS.REFERRAL_WELCOME, "REFERRAL_WELCOME", expect.anything());
  });

  it("pays nothing when the ledger insert returns no row (already credited or daily cap)", async () => {
    state.executeResults.push({ rows: [] });
    const out = await creditInviteOnJoin(invited.id);
    expect(out).toEqual({ credited: false, reason: "already_credited_or_daily_cap" });
    expect(state.updates).toBe(0);
    expect(awardPoints).not.toHaveBeenCalled();
  });

  it("credits a parallel double submit once", async () => {
    // Postgres lets exactly one of the two inserts through the unique index.
    state.executeResults.push({ rows: [{ id: "c1" }] }, { rows: [] });
    const results = await Promise.all([creditInviteOnJoin(invited.id), creditInviteOnJoin(invited.id)]);
    expect(results.filter((r) => r.credited)).toHaveLength(1);
    expect(state.updates).toBe(1);
  });

  it("never touches the ledger for a banned inviter or a same-mailbox second account", async () => {
    state.profiles.set(inviter.id, { ...inviter, status: "BANNED" });
    expect(await creditInviteOnJoin(invited.id)).toEqual({ credited: false, reason: "inviter_not_active" });
    state.profiles.set(inviter.id, inviter);
    state.profiles.set(invited.id, { ...invited, email: "r.iya+2@gmail.com" });
    expect(await creditInviteOnJoin(invited.id)).toEqual({ credited: false, reason: "same_email" });
    expect(state.executed).toHaveLength(0);
  });

  it("does nothing for a member who joined without an invite", async () => {
    state.profiles.set(invited.id, { ...invited, referredById: null });
    expect(await creditInviteOnJoin(invited.id)).toEqual({ credited: false, reason: "no_inviter" });
  });

  it("enforces the daily cap inside the claiming INSERT", async () => {
    state.executeResults.push({ rows: [] });
    await creditInviteOnJoin(invited.id);
    expect(state.executed[0]).toContain("interval '1 day'");
  });
});

describe("creditInviteOnVerify", () => {
  it("pays the inviter the verification bonus once", async () => {
    state.executeResults.push({ rows: [{ inviter_id: inviter.id }] }, { rows: [] });
    expect(await creditInviteOnVerify(invited.id)).toEqual({ credited: true, inviterId: inviter.id });
    expect(await creditInviteOnVerify(invited.id)).toMatchObject({ credited: false });
    expect(awardPoints).toHaveBeenCalledTimes(1);
    expect(awardPoints).toHaveBeenCalledWith(
      inviter.id,
      LP_ACTION_REWARDS.REFERRAL_VERIFIED_BONUS,
      "REFERRAL_VERIFIED_BONUS",
      expect.objectContaining({ bypassCaps: true })
    );
  });
});

describe("creditInviteSafely", () => {
  it("swallows database errors so verification never fails on a referral", async () => {
    state.profiles.clear();
    const { getDb } = await import("@/server/db");
    vi.mocked(getDb().execute).mockRejectedValueOnce(new Error("db down"));
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await expect(creditInviteSafely(invited.id, { verified: true })).resolves.toBeUndefined();
    spy.mockRestore();
  });
});

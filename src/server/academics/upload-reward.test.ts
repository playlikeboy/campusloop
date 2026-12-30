import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ rank: 1, sql: [] as string[] }));
vi.mock("@/server/db", async () => {
  const { PgDialect } = await import("drizzle-orm/pg-core");
  const dialect = new PgDialect();
  return {
    getDb: () => ({
      // biome-ignore lint/suspicious/noExplicitAny: drizzle SQL test double
      execute: vi.fn(async (q: any) => {
        state.sql.push(dialect.sqlToQuery(q).sql);
        return { rows: [{ n: state.rank }] };
      }),
    }),
  };
});
const awardPoints = vi.hoisted(() => vi.fn(async (_id: string, amount: number) => ({ credited: amount })));
vi.mock("@/server/social/gamification-server", () => ({ awardPoints }));

import {
  ACADEMIC_UPLOAD_DAILY_REWARD_CAP,
  ACADEMIC_UPLOAD_REWARD,
  revokeAcademicUploadReward,
  rewardAcademicUpload,
} from "./upload-reward";

const upload = { id: "r1", uploaderId: "p1", createdAt: new Date() };

beforeEach(() => {
  state.rank = 1;
  state.sql = [];
  awardPoints.mockClear();
});

describe("rewardAcademicUpload", () => {
  it("pays the first 5 uploads in 24 hours through awardPoints", async () => {
    expect(ACADEMIC_UPLOAD_DAILY_REWARD_CAP).toBe(5);
    for (const rank of [1, 5]) {
      state.rank = rank;
      expect(await rewardAcademicUpload(upload)).toEqual({ credited: ACADEMIC_UPLOAD_REWARD, rank });
    }
    expect(awardPoints).toHaveBeenCalledWith("p1", ACADEMIC_UPLOAD_REWARD, "UPLOAD_ACADEMIC_NOTE", expect.anything());
    expect(state.sql[0]).toContain("interval '1 day'");
  });
  it("pays nothing past the cap", async () => {
    state.rank = 6;
    expect(await rewardAcademicUpload(upload)).toEqual({ credited: 0, rank: 6 });
    state.rank = 20;
    await rewardAcademicUpload(upload);
    expect(awardPoints).not.toHaveBeenCalled();
  });
});

describe("revokeAcademicUploadReward", () => {
  it("takes back the reward when a rewarded upload is deleted the same day", async () => {
    expect(await revokeAcademicUploadReward(upload)).toBe(ACADEMIC_UPLOAD_REWARD);
    expect(awardPoints).toHaveBeenCalledWith("p1", -ACADEMIC_UPLOAD_REWARD, "UPLOAD_ACADEMIC_NOTE_REVOKED", expect.anything());
  });
  it("leaves older or unrewarded uploads alone", async () => {
    expect(await revokeAcademicUploadReward({ ...upload, createdAt: new Date(Date.now() - 2 * 86_400_000) })).toBe(0);
    state.rank = 9;
    expect(await revokeAcademicUploadReward(upload)).toBe(0);
    expect(awardPoints).not.toHaveBeenCalled();
  });
});

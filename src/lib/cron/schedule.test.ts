import { describe, expect, it } from "vitest";
import { dueCronPaths } from "./schedule";

const at = (h: number, m: number) => new Date(Date.UTC(2026, 11, 6, h, m));

describe("dueCronPaths", () => {
  it("sends email batches every 5 minutes and nothing else off the hour marks", () => {
    expect(dueCronPaths(at(5, 5))).toEqual(["/api/cron/email-campaigns"]);
  });
  it("runs ai-buddy every 10, telegram every 15, engagement and nudges every 30", () => {
    expect(dueCronPaths(at(5, 10))).toContain("/api/cron/ai-buddy");
    expect(dueCronPaths(at(5, 45))).toContain("/api/cron/telegram?task=tick");
    const half = dueCronPaths(at(5, 30));
    expect(half).toEqual(expect.arrayContaining(["/api/cron/ai-buddy", "/api/cron/telegram?task=tick", "/api/cron/engagement", "/api/cron/nudges"]));
    expect(half).not.toContain("/api/cron/telegram?task=digest");
  });
  it("sends the Telegram digest once a day at 03:30 UTC", () => {
    expect(dueCronPaths(at(3, 30))).toContain("/api/cron/telegram?task=digest");
  });
});

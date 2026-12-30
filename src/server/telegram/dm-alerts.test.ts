import { describe, expect, it, vi } from "vitest";

vi.mock("@/server/db", () => ({ getDb: vi.fn() }));
vi.mock("@/server/platform/redis", () => ({ getRedis: () => null }));
vi.mock("@/server/platform/background", () => ({ runInBackground: vi.fn() }));

import { dmKindForNotification } from "./dm-alerts";
import { dmAlertMessage } from "./messages";

describe("Telegram DM alerts", () => {
  it("cover chats, matches, replies and mentions only", () => {
    expect(dmKindForNotification("MESSAGE")).toBe("message");
    expect(dmKindForNotification("MATCH")).toBe("match");
    expect(dmKindForNotification("REPLY")).toBe("reply");
    expect(dmKindForNotification("MENTION")).toBe("mention");
    expect(dmKindForNotification("LIKE")).toBeNull();
    expect(dmKindForNotification("NEW_POST")).toBeNull();
  });

  it("never include message text", () => {
    for (const kind of ["reply", "mention"] as const) {
      const m = dmAlertMessage(kind);
      expect(m.text).toMatch(/on CampusLoop$/);
      expect(JSON.stringify(m.reply_markup)).toContain("notifications");
    }
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeDb, type FakeDb } from "@/test/fake-db";

let db: FakeDb;
const isBlockedEitherWay = vi.fn(async () => false);
const isNotificationAllowed = vi.fn(async () => true);

vi.mock("@/server/db", () => ({ getDb: () => db }));
vi.mock("@/server/social/blocks", () => ({ isBlockedEitherWay }));
vi.mock("./notification-preferences", () => ({
  channelForType: () => "SOCIAL",
  isNotificationAllowed,
  filterAllowedRecipients: vi.fn(async ({ recipientIds }: { recipientIds: string[] }) => recipientIds),
}));
vi.mock("@/server/platform/background", () => ({ runInBackground: vi.fn() }));
vi.mock("@/server/telegram/dm-alerts", () => ({ dmKindForNotification: () => null, sendTelegramDmAlert: vi.fn() }));
vi.mock("./notifications-email", () => ({ dispatchNotificationEmail: vi.fn(async () => {}) }));
vi.mock("./expo-push", () => ({ pushExpoToUsers: vi.fn(async () => {}) }));
vi.mock("./push-dispatch", () => ({ pushToUser: vi.fn(async () => {}) }));

const { createNotification, createNotificationsForMany } = await import("./notifications");

const inserts = () => db.writes.filter((w) => w.op === "insert");

beforeEach(() => {
  db = createFakeDb();
  isBlockedEitherWay.mockReset().mockResolvedValue(false);
  isNotificationAllowed.mockClear();
});

describe("createNotification", () => {
  it("writes a normal notification", async () => {
    expect(await createNotification({ userId: "u", actorId: "a", type: "COMMENT", referenceId: "p" })).toBe(true);
    expect(inserts()).toHaveLength(1);
  });

  it("drops anything between two students with a block", async () => {
    isBlockedEitherWay.mockResolvedValue(true);
    expect(await createNotification({ userId: "u", actorId: "a", type: "MENTION", referenceId: "p" })).toBe(false);
    expect(inserts()).toHaveLength(0);
  });

  it("drops a repeat LIKE for the same post within 24 hours (like/unlike spam)", async () => {
    db.rows.notifications = [{ id: "n1" }];
    expect(await createNotification({ userId: "u", actorId: "a", type: "LIKE", referenceId: "p" })).toBe(false);
    expect(inserts()).toHaveLength(0);
  });

  it("drops a repeat FOLLOW and STORY_LIKE too", async () => {
    db.rows.notifications = [{ id: "n1" }];
    expect(await createNotification({ userId: "u", actorId: "a", type: "FOLLOW", referenceId: "a" })).toBe(false);
    expect(await createNotification({ userId: "u", actorId: "a", type: "STORY_LIKE", referenceId: "s" })).toBe(false);
  });

  it("does not dedupe comments: each new comment is news", async () => {
    db.rows.notifications = [{ id: "n1" }];
    expect(await createNotification({ userId: "u", actorId: "a", type: "COMMENT", referenceId: "p" })).toBe(true);
    expect(db.query.notifications.findFirst).not.toHaveBeenCalled();
  });

  it("never notifies yourself", async () => {
    expect(await createNotification({ userId: "u", actorId: "u", type: "LIKE" })).toBe(false);
  });
});

describe("createNotificationsForMany", () => {
  it("leaves out recipients with a block either way", async () => {
    db.selectResults.push([{ blockerId: "r2", blockedUserId: "actor" }]);
    const n = await createNotificationsForMany({ recipientIds: ["r1", "r2"], actorId: "actor", type: "NEW_POST" });
    expect(n).toBe(1);
    const rows = inserts()[0].data as { userId: string }[];
    expect(rows.map((r) => r.userId)).toEqual(["r1"]);
  });
});

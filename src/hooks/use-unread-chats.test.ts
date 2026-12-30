import { describe, expect, it } from "vitest";
import { countUnreadChats } from "./use-unread-chats";

describe("countUnreadChats", () => {
  it("counts chats, not messages, and leaves out muted ones", () => {
    expect(
      countUnreadChats([
        { unreadCount: 5 },
        { unreadCount: 1 },
        { unreadCount: 0 },
        { unreadCount: 3, isMuted: true },
        {},
      ])
    ).toBe(2);
  });

  it("is zero before the inbox has loaded, and for an error answer", () => {
    expect(countUnreadChats(undefined)).toBe(0);
    expect(countUnreadChats({ error: "Unauthorized" } as never)).toBe(0);
  });
});

import { describe, expect, it, vi } from "vitest";
import { emailDomain, formatAdminEvent, formatDigest, previewText } from "./admin-log-format";
import { adminLogEnabled, isRealActor } from "./admin-log";
import type { TelegramApi } from "./api";
import { parseCommand, parseStartPayload } from "./commands";
import { handleUpdate, type LinkedAccount, type TelegramMembers, type TelegramStore } from "./handler";
import {
  cappedPoints,
  countsForHelpful,
  dailyActiveVerdict,
  isMostlyEmoji,
  shouldReverseGroupJoin,
  TG_DAILY_TOTAL_CAP,
  TG_REWARDS,
} from "./rewards";
import { generateLinkToken, hashLinkToken, isWellFormedToken, linkDeepLink, tokenState } from "./tokens";

describe("link tokens", () => {
  it("are 32 random bytes in base64url and fit a /start payload", () => {
    const a = generateLinkToken();
    const b = generateLinkToken();
    expect(a).toHaveLength(43);
    expect(isWellFormedToken(a)).toBe(true);
    expect(a).not.toBe(b);
    const payload = linkDeepLink(a).split("start=")[1];
    expect(payload.length).toBeLessThanOrEqual(64);
    expect(parseStartPayload(payload)).toEqual({ kind: "link", token: a });
  });

  it("hash to stable sha-256 hex, never the token itself", async () => {
    const h = await hashLinkToken("abc");
    expect(h).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    expect(await hashLinkToken("abc")).toBe(h);
  });

  it("expire after 15 minutes and are single use", () => {
    const now = new Date("2026-12-05T10:00:00Z");
    expect(tokenState(null, now)).toBe("missing");
    expect(tokenState({ expiresAt: new Date("2026-12-05T10:10:00Z"), usedAt: null }, now)).toBe("ok");
    expect(tokenState({ expiresAt: new Date("2026-12-05T09:59:59Z"), usedAt: null }, now)).toBe("expired");
    expect(tokenState({ expiresAt: new Date("2026-12-05T10:10:00Z"), usedAt: now }, now)).toBe("used");
  });

  it("rejects malformed link payloads", () => {
    expect(parseStartPayload("link_short")).toEqual({ kind: "none" });
    expect(parseStartPayload("connect")).toEqual({ kind: "connect" });
    expect(parseCommand("/points@campusloopbot")).toEqual({ command: "points", args: "" });
  });
});

describe("reward caps", () => {
  const empty = { totalPoints: 0, counts: {} };
  it("pays one-time rewards in full, outside the daily cap", () => {
    expect(cappedPoints("tg_link", { totalPoints: 100, counts: {} })).toBe(50);
    expect(cappedPoints("tg_group_join", { totalPoints: 100, counts: {} })).toBe(50);
  });
  it("limits daily active to once a day", () => {
    expect(cappedPoints("tg_daily_active", empty)).toBe(5);
    expect(cappedPoints("tg_daily_active", { totalPoints: 5, counts: { tg_daily_active: 1 } })).toBe(0);
  });
  it("limits helpful posts to 3 a day and invites to 10 a day", () => {
    expect(cappedPoints("tg_helpful", { totalPoints: 20, counts: { tg_helpful: 2 } })).toBe(10);
    expect(cappedPoints("tg_helpful", { totalPoints: 30, counts: { tg_helpful: 3 } })).toBe(0);
    expect(cappedPoints("tg_invite", { totalPoints: 0, counts: { tg_invite: 10 } })).toBe(0);
  });
  it("never goes past 100 a day from recurring rewards", () => {
    expect(cappedPoints("tg_invite", { totalPoints: 90, counts: { tg_invite: 3 } })).toBe(10);
    expect(cappedPoints("tg_invite", { totalPoints: TG_DAILY_TOTAL_CAP, counts: {} })).toBe(0);
    expect(TG_REWARDS.tg_invite).toBe(25);
  });
  it("reverses the join reward only within 7 days", () => {
    const at = new Date("2026-12-01T00:00:00Z");
    expect(shouldReverseGroupJoin(at, new Date("2026-12-07T23:00:00Z"))).toBe(true);
    expect(shouldReverseGroupJoin(at, new Date("2026-12-08T00:00:01Z"))).toBe(false);
    expect(shouldReverseGroupJoin(null, new Date())).toBe(false);
  });
});

describe("anti-farming", () => {
  it("needs 20+ real characters", () => {
    expect(dailyActiveVerdict("hi all", null)).toBe("too_short");
    expect(dailyActiveVerdict("Anyone from NIT Trichy going to the fest?", null)).toBe("ok");
    expect(dailyActiveVerdict(undefined, null)).toBe("no_text");
  });
  it("refuses emoji spam and repeats", () => {
    expect(isMostlyEmoji("😂😂😂😂😂😂😂😂😂😂 lol")).toBe(true);
    expect(dailyActiveVerdict("🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥", null)).toBe("emoji");
    expect(dailyActiveVerdict("Good morning everyone, have a nice day", "good morning everyone have a nice day")).toBe("repeat");
  });
  it("ignores self-reactions and accounts linked under 24h", () => {
    const now = new Date("2026-12-05T12:00:00Z");
    const old = new Date("2026-12-03T12:00:00Z");
    expect(countsForHelpful({ reactorId: 1, authorTelegramId: 1, authorLinkedAt: old, now })).toBe(false);
    expect(countsForHelpful({ reactorId: 2, authorTelegramId: 1, authorLinkedAt: old, now })).toBe(true);
    expect(countsForHelpful({ reactorId: 2, authorTelegramId: 1, authorLinkedAt: new Date("2026-12-05T01:00:00Z"), now })).toBe(false);
  });
});

describe("admin log formatting", () => {
  it("escapes HTML in every user field and shows only the email domain", () => {
    const html = formatAdminEvent({
      type: "signup",
      total: 309,
      today: 7,
      week: 48,
      person: { displayName: "<script>x</script>", username: "a_b", college: "IIT <B>", verified: true, emailDomain: emailDomain("x@iitb.ac.in") },
      source: "invite link @bob",
    });
    expect(html).toContain("🟢 <b>New member #309</b>");
    expect(html).toContain("&lt;script&gt;x&lt;/script&gt;");
    expect(html).toContain("IIT &lt;B&gt;");
    expect(html).toContain("iitb.ac.in");
    expect(html).not.toContain("x@iitb");
    expect(html).toContain("📊 Today: 7 signups · Week: 48 · Total: 309");
    expect(html.trim().endsWith("#signup")).toBe(true);
  });

  it("never names confession or anonymous authors and keeps previews short", () => {
    const long = "a".repeat(300);
    const c = formatAdminEvent({ type: "confession", total: 3, preview: long, college: "BIT", person: { displayName: "Secret", username: "secret" } });
    expect(c).not.toContain("secret");
    expect(c).toContain("#confession");
    expect(previewText(long)).toHaveLength(120);
    const p = formatAdminEvent({ type: "post", total: 1, anonymous: true, preview: "hi" });
    expect(p).toContain("Anonymous");
  });

  it("formats crush matches without names and reports with the admin link", () => {
    expect(formatAdminEvent({ type: "crush_match", total: 4, college: "NIT & Co" })).toContain("A match at NIT &amp; Co");
    const r = formatAdminEvent({ type: "report", total: 2, reason: "<spam>", targetType: "POST" });
    expect(r).toContain("&lt;spam&gt;");
    expect(r).toContain("/admin/reports");
    expect(r).toContain("#report");
  });

  it("formats the digest", () => {
    const d = formatDigest(
      {
        signups: 7, onboarded: 5, verified: 2, posts: 10, confessions: 3, comments: 40, asks: 1, dau: 120, wau: 400, totalMembers: 309,
        topCollege: { name: "BIT <Mesra>", signups: 4 },
        topPost: { id: "p1", preview: "Fest <tonight>", score: 12 },
        telegramPoints: 85,
        droppedLogs: 2,
      },
      "2026-12-05"
    );
    expect(d).toContain("BIT &lt;Mesra&gt;");
    expect(d).toContain("Fest &lt;tonight&gt;");
    expect(d).toContain("DAU: <b>120</b>");
    expect(d).toContain("#digest");
    expect(d).not.toContain("🚀");
  });

  it("adds the weekly activation line when present", () => {
    const d = formatDigest(
      { signups: 0, onboarded: 0, verified: 0, posts: 0, confessions: 0, comments: 0, asks: 0, dau: 0, wau: 0, totalMembers: 0, activation: "New members, 30d: 154 signed up · D1 13% <x>" },
      "2026-12-06"
    );
    expect(d).toContain("🚀 New members, 30d: 154 signed up · D1 13% &lt;x&gt;");
  });

  it("only runs for real people in production (or with TELEGRAM_LOG_DEV=1)", () => {
    const base = { TELEGRAM_BOT_TOKEN: "t", TELEGRAM_ADMIN_CHAT_ID: "-1" };
    expect(adminLogEnabled({ ...base, NODE_ENV: "development" })).toBe(false);
    expect(adminLogEnabled({ ...base, NODE_ENV: "development", TELEGRAM_LOG_DEV: "1" })).toBe(true);
    expect(adminLogEnabled({ ...base, NODE_ENV: "production" })).toBe(true);
    expect(adminLogEnabled({ NODE_ENV: "production" })).toBe(false);
    expect(isRealActor({ isSeeded: true, email: "a@b.in", username: "a" })).toBe(false);
    expect(isRealActor({ isSeeded: false, email: "demo@campusloop.space", username: "x" })).toBe(false);
    expect(isRealActor({ isSeeded: false, email: "a@b.in", username: "demo_tester" })).toBe(false);
    expect(isRealActor({ isSeeded: false, email: "a@b.in", username: "a" })).toBe(true);
  });
});

describe("handler: linking and points", () => {
  const account: LinkedAccount = {
    profileId: "p1", telegramUserId: 11, username: "alice", displayName: "Alice", points: 320, linkedAt: new Date(0),
    inGroup: true, dmAlerts: true, groupInviteLink: null, lastMessageHash: null,
  };
  const api = () => ({
    call: vi.fn(async () => null),
    sendMessage: vi.fn(async () => ({ message_id: 1 })),
    deleteMessage: vi.fn(async () => true),
    getChatMember: vi.fn(async () => ({ status: "member" as const, user: { id: 11, first_name: "A" } })),
    answerCallbackQuery: vi.fn(async () => true),
  }) satisfies TelegramApi;
  const store: TelegramStore = {
    getLastWelcome: async () => null, setLastWelcome: async () => {}, markJoined: async () => {},
    isRecentJoiner: async () => false, claimWelcome: async () => true,
  };
  const members = (overrides: Partial<TelegramMembers> = {}): TelegramMembers => ({
    findByTelegramId: vi.fn(async () => account),
    linkWithToken: vi.fn(async () => ({ status: "linked" as const, account, pointsAwarded: 50 })),
    unlink: vi.fn(async () => true),
    pointsSummary: vi.fn(async () => ({ total: 320, telegramToday: 5, telegramWeek: 60 })),
    leaderboard: vi.fn(async () => [{ username: "alice", points: 60 }]),
    personalInviteLink: vi.fn(async () => "https://t.me/+abc"),
    onJoin: vi.fn(async () => {}), onLeave: vi.fn(async () => {}),
    onGroupMessage: vi.fn(async () => "none" as const), onReaction: vi.fn(async () => {}),
    ...overrides,
  });
  const dm = (text: string) => ({ update_id: 1, message: { message_id: 1, date: 0, chat: { id: 11, type: "private" as const }, from: { id: 11, first_name: "A" }, text } });

  it("links with /start link_<token> and confirms", async () => {
    const a = api();
    const m = members();
    const token = generateLinkToken();
    await handleUpdate(dm(`/start link_${token}`), { api: a, store, members: m });
    expect(m.linkWithToken).toHaveBeenCalledWith(token, expect.objectContaining({ id: 11 }), { move: false });
    expect(a.sendMessage.mock.calls[0][1].text).toContain("Linked to <b>@alice</b> ✅");
  });

  it("asks before moving a Telegram account to another profile", async () => {
    const a = api();
    const m = members({ linkWithToken: vi.fn(async () => ({ status: "confirm_move" as const, currentUsername: "bob" })) });
    const token = generateLinkToken();
    await handleUpdate(dm(`/start link_${token}`), { api: a, store, members: m });
    const sent = a.sendMessage.mock.calls[0][1];
    expect(sent.text).toContain("@bob");
    expect(JSON.stringify(sent.reply_markup)).toContain(`relink:${token}`);
    await handleUpdate({ update_id: 2, callback_query: { id: "q", from: { id: 11, first_name: "A" }, data: `relink:${token}` } }, { api: a, store, members: m });
    expect(m.linkWithToken).toHaveBeenLastCalledWith(token, expect.anything(), { move: true });
  });

  it("answers /points, /me, /leaderboard, /invite and /unlink", async () => {
    const a = api();
    const m = members();
    for (const cmd of ["/points", "/me", "/leaderboard", "/invite", "/unlink"]) await handleUpdate(dm(cmd), { api: a, store, members: m });
    const texts = a.sendMessage.mock.calls.map((c) => c[1].text);
    expect(texts[0]).toContain("Loop Points: <b>320</b>");
    expect(texts[1]).toContain("@alice");
    expect(texts[2]).toContain("1. @alice · 60 LP");
    expect(texts[3]).toContain("https://t.me/+abc");
    expect(texts[4]).toContain("Disconnected");
  });

  it("offers Connect to unlinked users asking for /points", async () => {
    const a = api();
    await handleUpdate(dm("/points"), { api: a, store, members: members({ findByTelegramId: vi.fn(async () => null) }) });
    expect(JSON.stringify(a.sendMessage.mock.calls[0][1].reply_markup)).toContain("Connect CampusLoop");
  });

  it("nudges unlinked group members and gives no points for spam", async () => {
    const a = api();
    const m = members({ onGroupMessage: vi.fn(async () => "nudge" as const) });
    const group = { id: -5, type: "supergroup" as const };
    await handleUpdate({ update_id: 1, message: { message_id: 3, date: 0, chat: group, from: { id: 99, first_name: "Z" }, text: "hello everyone in this group" } }, { api: a, store, members: m, groupChatId: -5 });
    expect(a.sendMessage.mock.calls[0][1].text).toContain("link your CampusLoop account");
    const m2 = members();
    await handleUpdate({ update_id: 2, message: { message_id: 4, date: 0, chat: group, from: { id: 99, first_name: "Z" }, text: "earn money from home dm me" } }, { api: api(), store, members: m2, groupChatId: -5 });
    expect(m2.onGroupMessage).not.toHaveBeenCalled();
  });

  it("routes joins, leaves, reactions and polls", async () => {
    const m = members();
    const onPoll = vi.fn(async () => {});
    const chat = { id: -5, type: "supergroup" as const };
    const user = { id: 12, first_name: "B" };
    const base = { chat, from: user, date: 0 };
    await handleUpdate({ update_id: 1, chat_member: { ...base, old_chat_member: { status: "left", user }, new_chat_member: { status: "member", user }, invite_link: { invite_link: "https://t.me/+x" } } }, { api: api(), store, members: m, groupChatId: -5 });
    expect(m.onJoin).toHaveBeenCalled();
    await handleUpdate({ update_id: 2, chat_member: { ...base, old_chat_member: { status: "member", user }, new_chat_member: { status: "left", user } } }, { api: api(), store, members: m, groupChatId: -5 });
    expect(m.onLeave).toHaveBeenCalled();
    await handleUpdate({ update_id: 3, message_reaction: { chat, message_id: 5, user, date: 0, old_reaction: [], new_reaction: [{ type: "emoji" }] } }, { api: api(), store, members: m, groupChatId: -5 });
    expect(m.onReaction).toHaveBeenCalled();
    await handleUpdate({ update_id: 4, poll: { id: "p", question: "q", options: [], total_voter_count: 0, is_closed: false } }, { api: api(), store, onPoll });
    expect(onPoll).toHaveBeenCalled();
  });
});

import { describe, expect, it, vi } from "vitest";
import { createTelegramApi, type TelegramApi } from "./api";
import { parseCommand, parseStartPayload } from "./commands";
import { TELEGRAM_TOPICS, telegramAppUrl } from "./config";
import { handleUpdate, type TelegramStore } from "./handler";
import {
  escapeHtml,
  helpMessage,
  mentionHtml,
  privateKeyboard,
  startRefMessage,
  welcomeMessage,
} from "./messages";
import { secretMatches } from "./secret";
import { spamReason } from "./spam";
import type { TgMessage, TgUpdate, TgUser } from "./types";

const GROUP = -100123;
const alice: TgUser = { id: 11, first_name: "Alice", username: "alice" };
const bob: TgUser = { id: 12, first_name: "Bob <b>", last_name: "R" };

function msg(partial: Partial<TgMessage>): TgMessage {
  return { message_id: 100, date: 0, chat: { id: GROUP, type: "supergroup", is_forum: true }, from: alice, ...partial };
}

function mockApi(overrides: Partial<TelegramApi> = {}) {
  let nextId = 500;
  return {
    call: vi.fn(async () => null),
    sendMessage: vi.fn(async () => ({ message_id: nextId++ })),
    deleteMessage: vi.fn(async () => true),
    getChatMember: vi.fn(async () => ({ status: "member" as const, user: alice })),
    answerCallbackQuery: vi.fn(async () => true),
    ...overrides,
  };
}

function mockStore(init: { lastWelcome?: number | null; recent?: boolean | null } = {}) {
  let last = init.lastWelcome ?? null;
  const claimed = new Set<string>();
  const store: TelegramStore & { joined: number[] } = {
    joined: [],
    getLastWelcome: vi.fn(async () => last),
    setLastWelcome: vi.fn(async (_c: number, id: number) => {
      last = id;
    }),
    markJoined: vi.fn(async (_c: number, u: number) => {
      store.joined.push(u);
    }),
    isRecentJoiner: vi.fn(async () => init.recent ?? null),
    claimWelcome: vi.fn(async (c: number, u: number) => {
      const key = `${c}:${u}`;
      if (claimed.has(key)) return false;
      claimed.add(key);
      return true;
    }),
  };
  return store;
}

describe("parseCommand", () => {
  it("reads commands, args and the bot suffix", () => {
    expect(parseCommand("/start ref_alice")).toEqual({ command: "start", args: "ref_alice" });
    expect(parseCommand("/APP@CampusLoopBot")).toEqual({ command: "app", args: "" });
    expect(parseCommand("  /help  ")).toEqual({ command: "help", args: "" });
  });
  it("ignores plain text and other bots", () => {
    expect(parseCommand("hello")).toBeNull();
    expect(parseCommand("/start@otherbot")).toBeNull();
    expect(parseCommand(undefined)).toBeNull();
  });
});

describe("parseStartPayload", () => {
  it("knows group and ref payloads", () => {
    expect(parseStartPayload("group")).toEqual({ kind: "group" });
    expect(parseStartPayload("ref_Alice_1")).toEqual({ kind: "ref", username: "alice_1" });
  });
  it("rejects bad usernames and unknown payloads", () => {
    expect(parseStartPayload("ref_a")).toEqual({ kind: "none" });
    expect(parseStartPayload("ref_bad-name!")).toEqual({ kind: "none" });
    expect(parseStartPayload("whatever")).toEqual({ kind: "none" });
    expect(parseStartPayload("")).toEqual({ kind: "none" });
  });
});

describe("secretMatches", () => {
  it("matches only identical non-empty strings", () => {
    expect(secretMatches("abc", "abc")).toBe(true);
    expect(secretMatches("abd", "abc")).toBe(false);
    expect(secretMatches("abcd", "abc")).toBe(false);
    expect(secretMatches("", "")).toBe(false);
    expect(secretMatches(null, "abc")).toBe(false);
  });
});

describe("message builders", () => {
  it("tags app links with utm params", () => {
    expect(telegramAppUrl("/feeds")).toBe("https://campusloop.space/feeds?utm_source=telegram&utm_medium=bot");
    expect(telegramAppUrl("/feeds", "group", "welcome")).toContain("utm_medium=group&utm_campaign=welcome");
  });

  it("puts a web_app button first in private chats", () => {
    const kb = privateKeyboard();
    expect(kb.inline_keyboard[0][0]).toEqual({
      text: "Open CampusLoop",
      web_app: { url: "https://campusloop.space/feeds?utm_source=telegram&utm_medium=bot" },
    });
    const urls = kb.inline_keyboard[1].map((b) => ("url" in b ? b.url : ""));
    expect(urls).toEqual(["https://t.me/campusloop", "https://www.instagram.com/campusloop.space/"]);
  });

  it("builds a ref reply with a credited join link", () => {
    const m = startRefMessage("alice");
    const button = m.reply_markup?.inline_keyboard[0][0];
    expect(button && "url" in button ? button.url : "").toBe(
      "https://campusloop.space/join?invite=alice&utm_source=telegram&utm_medium=bot&utm_campaign=ref"
    );
    expect(m.text).toContain("@alice");
  });

  it("escapes names in mentions and welcomes everyone", () => {
    expect(escapeHtml(`<a href="x">&`)).toBe("&lt;a href=&quot;x&quot;&gt;&amp;");
    expect(mentionHtml(bob)).toBe('<a href="tg://user?id=12">Bob &lt;b&gt; R</a>');
    const w = welcomeMessage([alice, bob]);
    expect(w.text).toContain("tg://user?id=11");
    expect(w.text).toContain(" and <a href=\"tg://user?id=12\"");
    // Groups cannot use web_app buttons.
    expect(w.reply_markup?.inline_keyboard.flat().every((b) => "url" in b)).toBe(true);
  });

  it("lists commands in help", () => {
    expect(helpMessage().text).toContain("/invite");
  });
});

describe("spamReason", () => {
  it("flags invite links and scam phrases for anyone", () => {
    expect(spamReason(msg({ text: "join t.me/+AbCdEf123 now" }), false)).toBe("invite_link");
    expect(spamReason(msg({ text: "https://t.me/joinchat/xyz" }), null)).toBe("invite_link");
    expect(
      spamReason(msg({ text: "click", entities: [{ type: "text_link", offset: 0, length: 5, url: "https://t.me/+abc" }] }), null)
    ).toBe("invite_link");
    expect(spamReason(msg({ text: "Earn money from home, DM me" }), false)).toBe("spam_phrase");
    expect(spamReason(msg({ text: "Invest in USDT, 30% profit weekly" }), false)).toBe("spam_phrase");
  });

  it("keeps normal chat, including links from settled members", () => {
    expect(spamReason(msg({ text: "anyone going to the hackathon at IIT Bombay?" }), true)).toBeNull();
    expect(spamReason(msg({ text: "notes here https://campusloop.space/academics" }), false)).toBeNull();
    expect(spamReason(msg({ text: "notes here https://campusloop.space/academics" }), null)).toBeNull();
    expect(spamReason(msg({ text: "our group t.me/campusloop" }), false)).toBeNull();
    expect(spamReason(msg({ text: "I want to earn a degree" }), true)).toBeNull();
  });

  it("flags links and channel forwards from members who joined in the last 24h", () => {
    expect(spamReason(msg({ text: "see www.example.com" }), true)).toBe("new_member_link");
    expect(spamReason(msg({ text: "x", entities: [{ type: "url", offset: 0, length: 1 }] }), true)).toBe("new_member_link");
    expect(
      spamReason(msg({ text: "hi", forward_origin: { type: "channel", chat: { id: 1, type: "channel" } } }), true)
    ).toBe("new_member_forward");
    expect(spamReason(msg({ text: "hi", forward_from_chat: { id: 1, type: "channel" } }), false)).toBeNull();
  });
});

describe("handleUpdate", () => {
  const deps = (api = mockApi(), store = mockStore()) => ({ api, store, groupChatId: GROUP });

  it("rejects nothing it does not understand", async () => {
    expect(await handleUpdate({ update_id: 1 }, deps())).toBe("ignored");
  });

  it("answers /start ref_ in private chats with the invite link", async () => {
    const d = deps();
    const update: TgUpdate = {
      update_id: 1,
      message: { message_id: 1, date: 0, chat: { id: 77, type: "private" }, from: alice, text: "/start ref_bob_k" },
    };
    expect(await handleUpdate(update, d)).toBe("private_reply");
    const [chatId, sent] = d.api.sendMessage.mock.calls[0] as unknown as [number, { text: string }];
    expect(chatId).toBe(77);
    expect(sent.text).toContain("@bob_k");
  });

  it("answers any other private text with help", async () => {
    const d = deps();
    await handleUpdate(
      { update_id: 1, message: { message_id: 1, date: 0, chat: { id: 77, type: "private" }, from: alice, text: "yo" } },
      d
    );
    const [, sent] = d.api.sendMessage.mock.calls[0] as unknown as [number, { text: string }];
    expect(sent.text).toContain("What I can do");
  });

  it("welcomes once across new_chat_members and chat_member, in Introductions, and replaces the old welcome", async () => {
    const d = deps(mockApi(), mockStore({ lastWelcome: 42 }));
    const r1 = await handleUpdate(
      {
        update_id: 1,
        chat_member: {
          chat: { id: GROUP, type: "supergroup" },
          from: alice,
          date: 0,
          old_chat_member: { status: "left", user: alice },
          new_chat_member: { status: "member", user: alice },
        },
      },
      d
    );
    expect(r1).toBe("welcomed");
    expect(d.api.sendMessage).toHaveBeenCalledTimes(1);
    expect(d.api.sendMessage.mock.calls[0][2]).toEqual({ message_thread_id: TELEGRAM_TOPICS.introductions });
    expect(d.api.deleteMessage).toHaveBeenCalledWith(GROUP, 42);

    const r2 = await handleUpdate({ update_id: 2, message: msg({ message_id: 9, new_chat_members: [alice] }) }, d);
    expect(r2).toBe("service_deleted");
    expect(d.api.sendMessage).toHaveBeenCalledTimes(1);
    expect(d.api.deleteMessage).toHaveBeenLastCalledWith(GROUP, 9);
    expect(d.store.joined).toContain(alice.id);
  });

  it("ignores promotions and leaves in chat_member updates", async () => {
    const d = deps();
    const r = await handleUpdate(
      {
        update_id: 1,
        chat_member: {
          chat: { id: GROUP, type: "supergroup" },
          from: alice,
          date: 0,
          old_chat_member: { status: "member", user: alice },
          new_chat_member: { status: "administrator", user: alice },
        },
      },
      d
    );
    expect(r).toBe("ignored");
    expect(d.api.sendMessage).not.toHaveBeenCalled();
  });

  it("replies to /rules in the same topic", async () => {
    const d = deps();
    await handleUpdate(
      { update_id: 1, message: msg({ text: "/rules@campusloopbot", is_topic_message: true, message_thread_id: 9 }) },
      d
    );
    expect(d.api.sendMessage.mock.calls[0][2]).toEqual({ message_thread_id: 9, reply_to_message_id: 100 });
  });

  it("deletes spam from members but not from admins", async () => {
    const member = deps(mockApi(), mockStore({ recent: true }));
    expect(await handleUpdate({ update_id: 1, message: msg({ text: "free stuff https://spam.example" }) }, member)).toBe(
      "spam_deleted"
    );
    expect(member.api.deleteMessage).toHaveBeenCalledWith(GROUP, 100);

    const admin = deps(
      mockApi({ getChatMember: vi.fn(async () => ({ status: "administrator" as const, user: alice })) }),
      mockStore({ recent: true })
    );
    expect(await handleUpdate({ update_id: 1, message: msg({ text: "https://spam.example" }) }, admin)).toBe("message_seen");
    expect(admin.api.deleteMessage).not.toHaveBeenCalled();
  });

  it("does not moderate other groups", async () => {
    const d = deps(mockApi(), mockStore({ recent: true }));
    const other = msg({ chat: { id: -999, type: "supergroup" }, text: "t.me/+abcdef" });
    expect(await handleUpdate({ update_id: 1, message: other }, d)).toBe("ignored");
  });

  it("answers callback queries", async () => {
    const d = deps();
    expect(await handleUpdate({ update_id: 1, callback_query: { id: "q", from: alice } }, d)).toBe("callback");
    expect(d.api.answerCallbackQuery).toHaveBeenCalledWith("q");
  });
});

describe("createTelegramApi", () => {
  it("posts JSON with HTML parse mode and returns the result", async () => {
    const fetchMock = vi.fn(
      async (_url: string, _init?: RequestInit) => new Response(JSON.stringify({ ok: true, result: { message_id: 5 } }))
    );
    const api = createTelegramApi("TEST_TOKEN", { fetch: fetchMock });
    const res = await api.sendMessage(1, { text: "hi" }, { message_thread_id: 6 });
    expect(res).toEqual({ message_id: 5 });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.telegram.org/botTEST_TOKEN/sendMessage");
    expect(JSON.parse(String(init?.body))).toMatchObject({ chat_id: 1, text: "hi", parse_mode: "HTML", message_thread_id: 6 });
  });

  it("returns null on API errors and never throws", async () => {
    const api = createTelegramApi("T", {
      fetch: vi.fn(async () => new Response(JSON.stringify({ ok: false, description: "Bad Request" }), { status: 400 })),
    });
    expect(await api.sendMessage(1, { text: "x" })).toBeNull();
    const broken = createTelegramApi("T", { fetch: vi.fn(async () => Promise.reject(new Error("net"))) });
    expect(await broken.deleteMessage(1, 2)).toBe(false);
  });

  it("does not call fetch in dry-run mode", async () => {
    const fetchMock = vi.fn();
    const spy = vi.spyOn(console, "info").mockImplementation(() => {});
    await createTelegramApi("T", { fetch: fetchMock, dryRun: true }).sendMessage(1, { text: "x" });
    expect(fetchMock).not.toHaveBeenCalled();
    spy.mockRestore();
  });
});

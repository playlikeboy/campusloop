import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defaultChain, normalizeChain, stepsFor } from "@/lib/ai-buddy/chain";
import { isAiProfile, LIMITS } from "@/lib/ai-buddy/config";
import { checkChatLimits, decideFirstPostComment, isRealMember, shouldAnswerTelegram } from "./eligibility";
import { type AskDeps, askBuddy } from "./model";
import { commentDelayMinutes, MAX_DELAY_MS, MIN_DELAY_MS, replyDelayMs } from "./pacing";
import { personaSlots } from "./persona-posts";
import {
  clearModelListCache,
  pickFreeModels,
  pickPaidModel,
  providerKey,
  resetProviderWarnings,
} from "./providers";
import { buildFeatures, buildUserMessage, parseAnswer, scrubPrivate } from "./request";
import {
  classifyInput,
  enforceSafety,
  isAreYouABotQuestion,
  validateReply,
} from "./safety";
import { dailyBudgetUsd, isOverBudget, istDayKey, parseBuddySettings } from "./settings";

vi.mock("@/server/telegram/admin-log", () => ({ adminLogEnabled: () => false, sendAdminLog: async () => true }));

const KEYS = ["FREEMODEL_API_KEY", "OPENROUTER_API_KEY", "ANTHROPIC_API_KEY", "AI_BUDDY_MOCK", "FREEMODEL_BASE_URL"];
const saved: Record<string, string | undefined> = {};

beforeEach(() => {
  for (const k of KEYS) {
    saved[k] = process.env[k];
    delete process.env[k];
  }
  clearModelListCache();
  resetProviderWarnings();
});
afterEach(() => {
  for (const k of KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

/* ── helpers ─────────────────────────────────────────────────────────────── */

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const chatCompletion = (content: string, model = "m", cost?: number) =>
  json({ model, choices: [{ message: { content } }], usage: { prompt_tokens: 100, completion_tokens: 20, ...(cost !== undefined ? { cost } : {}) } });

const answer = (reply: string, extra: Record<string, unknown> = {}) => JSON.stringify({ reply, skip: false, flag: null, ...extra });

const OPENROUTER_MODELS = {
  data: [
    { id: "meta-llama/llama-3.3-70b-instruct:free", context_length: 131072, pricing: { prompt: "0", completion: "0" } },
    { id: "qwen/qwen3-1.7b:free", context_length: 32768, pricing: { prompt: "0", completion: "0" } },
    { id: "liquid/lfm-3-1.7b:free", context_length: 32768, pricing: { prompt: "0", completion: "0" } },
    { id: "google/gemini-2.5-flash-lite", context_length: 1_000_000, pricing: { prompt: "0.0000001", completion: "0.0000004" } },
    { id: "openai/gpt-5-mini", context_length: 400_000, pricing: { prompt: "0.00000025", completion: "0.000002" } },
  ],
};

function deps(over: Partial<AskDeps> = {}) {
  let spent = 0;
  const calls: { provider: string; model: string; ok: boolean }[] = [];
  const d: AskDeps & { spent: () => number; calls: typeof calls } = {
    spentToday: async () => spent,
    budgetUsd: 2,
    recordUsage: async (_u, cost) => {
      spent += cost;
    },
    recordCall: async (a) => {
      calls.push({ provider: a.provider, model: a.model, ok: a.ok });
    },
    now: Date.now,
    spent: () => spent,
    calls,
    ...over,
  };
  return d;
}

type Route = (url: string, body: { model?: string; models?: string[] } | null) => Response | Promise<Response>;
function fakeFetch(route: Route) {
  const seen: { url: string; model?: string; headers: Record<string, string> }[] = [];
  const fn = vi.fn(async (url: string, init?: RequestInit) => {
    const body = init?.body ? (JSON.parse(String(init.body)) as { model?: string; models?: string[] }) : null;
    seen.push({ url, model: body?.model, headers: (init?.headers ?? {}) as Record<string, string> });
    return route(url, body);
  });
  return Object.assign(fn, { seen });
}

const ctx = { features: buildFeatures().slice(0, 4) };

/* ── safety ──────────────────────────────────────────────────────────────── */

describe("safety routing", () => {
  it("spots self-harm in English and Hinglish", () => {
    expect(classifyInput("i want to die honestly")).toBe("self_harm");
    expect(classifyInput("sab khatam karna hai bas")).toBe("self_harm");
    expect(classifyInput("mar jaana better hai")).toBe("self_harm");
    expect(classifyInput("jeena nahi chahta ab")).toBe("self_harm");
    expect(classifyInput("thinking about suicide")).toBe("self_harm");
  });

  it("separates sexual and sensitive topics from ordinary ones", () => {
    expect(classifyInput("send nudes")).toBe("sexual");
    expect(classifyInput("my senior keeps harassing me")).toBe("sensitive");
    expect(classifyInput("what medicine for fever")).toBe("sensitive");
    expect(classifyInput("how do I post on campusloop")).toBe("ok");
  });

  it("always puts Tele-MANAS 14416 and 112 in a safety reply", () => {
    const flagged = enforceSafety({ reply: "That sounds really heavy.", skip: false, flag: "safety" }, "bad day");
    expect(flagged.reply).toContain("Tele-MANAS 14416");
    expect(flagged.reply).toContain("112");
    // Even when the model missed it, the input decides.
    const byInput = enforceSafety({ reply: "Take care of yourself.", skip: false, flag: null }, "i want to kill myself");
    expect(byInput.safety).toBe(true);
    expect(byInput.reply).toContain("Tele-MANAS 14416");
    // A model "skip" can't silence a self-harm message.
    const skipped = enforceSafety({ reply: "", skip: true, flag: null }, "khatam karna hai sab");
    expect(skipped.skip).toBe(false);
    expect(skipped.reply).toContain("112");
  });

  it("adds report and block steps for a report flag", () => {
    const r = enforceSafety({ reply: "That's not okay.", skip: false, flag: "report" }, "someone is bullying me");
    expect(r.reply).toMatch(/report/i);
    expect(r.reply).toMatch(/block/i);
  });

  it("rejects replies that claim to be human, run long, use headings or banned phrases", () => {
    expect(validateReply("I'm a student too, haha").ok).toBe(false);
    expect(validateReply("Main bhi 3rd year mein hoon").ok).toBe(false);
    expect(validateReply("In my college we had this").ok).toBe(false);
    expect(validateReply("I'm in 3rd year so I get it").ok).toBe(false);
    expect(validateReply("x".repeat(601)).ok).toBe(false);
    expect(validateReply("## Steps\nDo this").ok).toBe(false);
    expect(validateReply("Great question! Try /events").ok).toBe(false);
    expect(validateReply("Let's delve into recursion").ok).toBe(false);
    expect(validateReply("Feel free to ask").ok).toBe(false);
    expect(validateReply("Try tracing factorial(4) by hand. Which one are you stuck on?")).toEqual({
      ok: true,
      text: "Try tracing factorial(4) by hand. Which one are you stuck on?",
    });
  });

  it("answers short 'are you a bot' questions without the model", () => {
    expect(isAreYouABotQuestion("are you a bot?")).toBe(true);
    expect(isAreYouABotQuestion("r u human")).toBe(true);
    expect(isAreYouABotQuestion("kya tum bot ho")).toBe(true);
    expect(isAreYouABotQuestion("how do I post")).toBe(false);
  });
});

/* ── request / parsing ───────────────────────────────────────────────────── */

describe("request format and JSON parsing", () => {
  it("builds MODE / CONTEXT / USER|POST and scrubs contact details", () => {
    const msg = buildUserMessage("post_comment", ctx, "mail me at a@b.com or 9876543210");
    const lines = msg.split("\n");
    expect(lines[0]).toBe("MODE post_comment");
    expect(lines[1].startsWith("CONTEXT {")).toBe(true);
    expect(JSON.parse(lines[1].slice(8)).features.length).toBe(4);
    expect(lines[2]).toBe("POST: mail me at [email] or [phone]");
    expect(buildUserMessage("chat_reply", ctx, "hi").split("\n")[2]).toBe("USER: hi");
    expect(scrubPrivate("+91 98765 43210")).not.toMatch(/98765/);
  });

  it("feature links are full URLs and leave out dating features", () => {
    const features = buildFeatures();
    expect(features.every((f) => f.url.startsWith("https://campusloop.space/"))).toBe(true);
    expect(features.some((f) => /crush|matching/.test(f.url))).toBe(false);
  });

  it("parses strict JSON, fenced JSON, and rejects truncated or wrong shapes", () => {
    expect(parseAnswer('{"reply":"hi","skip":false,"flag":null}')).toEqual({ reply: "hi", skip: false, flag: null });
    expect(parseAnswer('```json\n{"reply":"yo","skip":false,"flag":"report"}\n```')?.flag).toBe("report");
    expect(parseAnswer('{"reply":"cut off mid')).toBeNull();
    expect(parseAnswer('{"reply":5}')).toBeNull();
    expect(parseAnswer('{"reply":"x","flag":"weird"}')).toBeNull();
    expect(parseAnswer("")).toBeNull();
    expect(parseAnswer('{"reply":"","skip":true,"flag":null}')).toEqual({ reply: "", skip: true, flag: null });
  });

  it("accepts plain text only where allowed, never half-JSON", () => {
    expect(parseAnswer("Just plain words here.")).toBeNull();
    expect(parseAnswer("Just plain words here.", { allowPlainText: true })?.reply).toBe("Just plain words here.");
    expect(parseAnswer('{"reply": "trunc', { allowPlainText: true })).toBeNull();
  });
});

/* ── pacing, budget, settings ────────────────────────────────────────────── */

describe("pacing", () => {
  it("waits 2-8 s, longer for longer replies", () => {
    const mid = () => 0.5;
    expect(replyDelayMs("", () => 0)).toBe(MIN_DELAY_MS);
    expect(replyDelayMs("x".repeat(2000), mid)).toBe(MAX_DELAY_MS);
    expect(replyDelayMs("x".repeat(120), mid)).toBeGreaterThan(replyDelayMs("x".repeat(20), mid));
    for (let i = 0; i < 50; i++) {
      const d = replyDelayMs("x".repeat(i * 10));
      expect(d).toBeGreaterThanOrEqual(MIN_DELAY_MS);
      expect(d).toBeLessThanOrEqual(MAX_DELAY_MS);
    }
  });

  it("gives each post a stable 20-40 minute wait", () => {
    for (const id of ["a", "b", "post-123", "zzz"]) {
      const m = commentDelayMinutes(id);
      expect(m).toBeGreaterThanOrEqual(20);
      expect(m).toBeLessThanOrEqual(40);
      expect(commentDelayMinutes(id)).toBe(m);
    }
  });

  it("makes Loopy wait at least 45 minutes so humans reply first", () => {
    expect(LIMITS.commentDelayMinMinutes).toBeGreaterThanOrEqual(45);
    for (const id of ["a", "b", "post-123", "zzz"]) {
      expect(commentDelayMinutes(id, LIMITS.commentDelayMinMinutes, LIMITS.commentDelayMaxMinutes)).toBeGreaterThanOrEqual(45);
    }
  });
});

describe("budget and settings", () => {
  it("defaults the daily budget to $2 and stops at the limit", () => {
    expect(dailyBudgetUsd(undefined)).toBe(2);
    expect(dailyBudgetUsd("")).toBe(2);
    expect(dailyBudgetUsd("5")).toBe(5);
    expect(dailyBudgetUsd("-1")).toBe(2);
    expect(dailyBudgetUsd("0")).toBe(0);
    expect(isOverBudget(1.99, 2)).toBe(false);
    expect(isOverBudget(2, 2)).toBe(true);
  });

  it("parses saved settings and fills new switches with defaults", () => {
    const s = parseBuddySettings(JSON.stringify({ paused: true, personas: { chai: false }, breaker: { tripped: true, reason: "x" } }));
    expect(s.paused).toBe(true);
    expect(s.personas.chai).toBe(false);
    expect(s.personas.byte).toBe(true);
    expect(s.breaker.tripped).toBe(true);
    expect(s.chain[0].model).toBe("claude-haiku-5.5");
    expect(parseBuddySettings("not json").paused).toBe(false);
  });

  it("uses IST days", () => {
    expect(istDayKey(new Date("2026-12-05T18:31:00Z"))).toBe("2026-12-06");
    expect(istDayKey(new Date("2026-12-05T18:29:00Z"))).toBe("2026-12-05");
  });
});

describe("model chain settings", () => {
  it("keeps admin order and timeouts, appends new defaults, clamps timeouts", () => {
    const chain = normalizeChain([
      { id: "or-free", enabled: false, timeoutMs: 999_999 },
      { id: "fm-haiku", timeoutMs: 500 },
    ]);
    expect(chain[0].id).toBe("or-free");
    expect(chain[0].enabled).toBe(false);
    expect(chain[0].timeoutMs).toBe(90_000);
    expect(chain[1].timeoutMs).toBe(2_000);
    expect(chain.length).toBe(defaultChain().length);
  });

  it("skips slow models for chat", () => {
    expect(stepsFor(defaultChain(), { urgent: true }).some((s) => s.model === "grok-4.7")).toBe(false);
    expect(stepsFor(defaultChain(), { urgent: false }).some((s) => s.model === "grok-4.7")).toBe(true);
  });
});

/* ── eligibility ─────────────────────────────────────────────────────────── */

describe("eligibility", () => {
  const author = { id: "u1", username: "riya", isAi: false, isSeeded: false, status: "ACTIVE", onboardingCompleted: true };
  const now = new Date("2026-12-05T10:00:00Z");
  const post = (over: Partial<Parameters<typeof decideFirstPostComment>[0]["post"]> = {}) => ({
    id: "post-1",
    type: "NORMAL",
    title: null,
    body: "3rd sem DSA is killing me, recursion makes zero sense",
    isAnonymous: false,
    isSeeded: false,
    status: "PUBLISHED",
    repostOfId: null,
    createdAt: new Date(now.getTime() - 70 * 60_000),
    ...over,
  });
  const base = { author, priorPostCount: 0, commentCount: 0, alreadyActed: false, aiCommentsToday: 0, now };

  it("comments on a quiet first post after the wait", () => {
    expect(decideFirstPostComment({ ...base, post: post() })).toEqual({ action: "comment" });
  });

  it("waits until the per-post 45-60 minute delay has passed", () => {
    const d = decideFirstPostComment({ ...base, post: post({ createdAt: new Date(now.getTime() - 5 * 60_000) }) });
    expect(d.action).toBe("wait");
  });

  it("skips after the first 3 posts, with comments, at the daily cap, or for AI and seeded authors", () => {
    expect(decideFirstPostComment({ ...base, post: post(), priorPostCount: 3 }).action).toBe("skip");
    expect(decideFirstPostComment({ ...base, post: post(), commentCount: 1 }).action).toBe("skip");
    expect(decideFirstPostComment({ ...base, post: post(), aiCommentsToday: 20 }).action).toBe("skip");
    expect(decideFirstPostComment({ ...base, post: post(), author: { ...author, isAi: true } }).action).toBe("skip");
    expect(decideFirstPostComment({ ...base, post: post(), author: { ...author, isSeeded: true } }).action).toBe("skip");
  });

  it("skips confessions unless they ask for advice, and never comments on sensitive topics", () => {
    expect(decideFirstPostComment({ ...base, post: post({ type: "CONFESSION", isAnonymous: true, body: "I like someone in my class" }) }).action).toBe("skip");
    expect(
      decideFirstPostComment({ ...base, post: post({ type: "CONFESSION", isAnonymous: true, body: "Failing two subjects, any advice on what should i do?" }) }).action
    ).toBe("comment");
    expect(decideFirstPostComment({ ...base, post: post({ body: "my roommate keeps harassing me" }) }).action).toBe("skip");
  });

  it("routes self-harm to the safety flow instead of a comment", () => {
    expect(decideFirstPostComment({ ...base, post: post({ body: "honestly i want to die" }) })).toEqual({ action: "safety", risk: "self_harm" });
  });

  it("limits chat to 40 a day and 6 per 5 minutes", () => {
    expect(checkChatLimits({ repliesToday: 39, repliesInWindow: 5 })).toEqual({ allowed: true });
    expect(checkChatLimits({ repliesToday: 40, repliesInWindow: 0 })).toEqual({ allowed: false, reason: "daily" });
    expect(checkChatLimits({ repliesToday: 3, repliesInWindow: 6 })).toEqual({ allowed: false, reason: "flood" });
  });

  it("answers Telegram only when called, or for an unanswered help question", () => {
    expect(shouldAnswerTelegram({ text: "hi", isMention: true, isReplyToBot: false })).toBe(true);
    expect(shouldAnswerTelegram({ text: "how do I verify?", topicName: "Study Help", isMention: false, isReplyToBot: false, unansweredMinutes: 10 })).toBe(false);
    expect(shouldAnswerTelegram({ text: "how do I verify?", topicName: "Study Help", isMention: false, isReplyToBot: false, unansweredMinutes: 31 })).toBe(true);
    expect(shouldAnswerTelegram({ text: "lol", topicName: "Memes", isMention: false, isReplyToBot: false, unansweredMinutes: 90 })).toBe(false);
  });

  it("recognises AI accounts by flag or reserved username", () => {
    expect(isAiProfile({ isAi: true })).toBe(true);
    expect(isAiProfile({ username: "Loopy" })).toBe(true);
    expect(isAiProfile({ username: "scout" })).toBe(true);
    expect(isAiProfile({ username: "riya" })).toBe(false);
    expect(isRealMember({ id: "x", username: "byte" })).toBe(false);
  });
});

/* ── OpenRouter model picks ──────────────────────────────────────────────── */

describe("OpenRouter model list", () => {
  it("keeps decent free models and drops tiny ones", () => {
    expect(pickFreeModels(OPENROUTER_MODELS.data)).toEqual(["meta-llama/llama-3.3-70b-instruct:free"]);
  });
  it("picks the cheapest Flash / mini paid model", () => {
    expect(pickPaidModel(OPENROUTER_MODELS.data)?.id).toBe("google/gemini-2.5-flash-lite");
  });
});

/* ── the model chain, with mocked fetch ──────────────────────────────────── */

describe("askBuddy", () => {
  it("does nothing without any key, and never calls fetch", async () => {
    const f = fakeFetch(() => json({}));
    const out = await askBuddy({ mode: "chat_reply", context: ctx, text: "hi" }, { ...deps(), fetchImpl: f });
    expect(out.ok).toBe(false);
    if (!out.ok) expect(out.reason).toBe("no_key");
    expect(f).not.toHaveBeenCalled();
    expect(providerKey("freemodel")).toBeNull();
  });

  it("uses freemodel.in first with a Bearer key and logs the model", async () => {
    process.env.FREEMODEL_API_KEY = "fm-test";
    const f = fakeFetch((url, body) => {
      expect(url).toBe("https://freemodel.in/v1/chat/completions");
      return chatCompletion(answer("Tap + on your feed to post."), body?.model);
    });
    const d = deps();
    const out = await askBuddy({ mode: "chat_reply", context: ctx, text: "how do i post" }, { ...d, fetchImpl: f });
    expect(out.ok).toBe(true);
    if (out.ok) {
      expect(out.provider).toBe("freemodel");
      expect(out.model).toBe("claude-haiku-5.5");
      expect(out.reply).toBe("Tap + on your feed to post.");
    }
    expect(f.seen[0].headers.authorization).toBe("Bearer fm-test");
    expect(d.calls).toEqual([{ provider: "freemodel", model: "claude-haiku-5.5", ok: true }]);
  });

  it("moves down the chain on empty, invalid or human-claiming replies", async () => {
    process.env.FREEMODEL_API_KEY = "fm";
    const f = fakeFetch((_url, body) => {
      if (body?.model === "claude-haiku-5.5") return chatCompletion("");
      if (body?.model === "gpt-6-luna") return chatCompletion('{"reply": "cut');
      if (body?.model === "glm-5.3-flash") return chatCompletion(answer("Main bhi CSE mein hoon!"));
      return chatCompletion(answer("Your college feed is at campusloop.space/feeds."), body?.model);
    });
    const out = await askBuddy({ mode: "chat_reply", context: ctx, text: "hey" }, { ...deps(), fetchImpl: f });
    expect(out.ok).toBe(true);
    if (out.ok) expect(out.model).toBe("gpt-6.2-astra");
    expect(out.attempts.map((a) => a.reason ?? "ok")).toEqual([
      "empty reply",
      "invalid or truncated JSON",
      "claims to be human",
      "ok",
    ]);
  });

  it("accepts deepseek's plain text, but only there", async () => {
    process.env.FREEMODEL_API_KEY = "fm";
    const f = fakeFetch((_url, body) =>
      body?.model === "deepseek-v4.1-flash-1017" ? chatCompletion("Try the events page this weekend.", body.model) : chatCompletion("plain words")
    );
    const out = await askBuddy({ mode: "chat_reply", context: ctx, text: "bored" }, { ...deps(), fetchImpl: f });
    expect(out.ok && out.model).toBe("deepseek-v4.1-flash-1017");
  });

  it("never asks the 45 s model in chat, but may for post comments", async () => {
    process.env.FREEMODEL_API_KEY = "fm";
    const f = fakeFetch((_url, body) => (body?.model === "grok-4.7" ? chatCompletion(answer("Nice idea, which stack?"), body.model) : chatCompletion("")));
    const chat = await askBuddy({ mode: "chat_reply", context: ctx, text: "x" }, { ...deps(), fetchImpl: f });
    expect(chat.ok).toBe(false);
    expect(f.seen.some((s) => s.model === "grok-4.7")).toBe(false);
    const post = await askBuddy({ mode: "post_comment", context: ctx, text: "building a bot" }, { ...deps(), fetchImpl: f });
    expect(post.ok && post.model).toBe("grok-4.7");
  });

  it("falls back to OpenRouter free (3 tries with a models list), then one paid model counted against the budget", async () => {
    process.env.OPENROUTER_API_KEY = "or-key";
    const f = fakeFetch((url, body) => {
      if (url.endsWith("/models")) return json(OPENROUTER_MODELS);
      if (body?.model === "google/gemini-2.5-flash-lite") return chatCompletion(answer("Check campusloop.space/events."), body.model, 0.0003);
      return chatCompletion("");
    });
    const d = deps();
    const out = await askBuddy({ mode: "chat_reply", context: ctx, text: "events?" }, { ...d, fetchImpl: f });
    expect(out.ok).toBe(true);
    const completions = f.seen.filter((s) => s.url.includes("chat/completions"));
    expect(completions.length).toBe(4);
    expect(completions[0].headers["HTTP-Referer"]).toBe("https://campusloop.space");
    expect(completions[0].headers["X-Title"]).toBe("CampusLoop");
    expect(d.spent()).toBeCloseTo(0.0003);
  });

  it("skips paid steps once the budget is used, and stops everything when already over", async () => {
    process.env.OPENROUTER_API_KEY = "or-key";
    const f = fakeFetch((url) => (url.endsWith("/models") ? json(OPENROUTER_MODELS) : chatCompletion("")));
    let spent = 1.5;
    const d = deps({ spentToday: async () => spent, recordUsage: async () => { spent = 2.5; } });
    const out = await askBuddy({ mode: "chat_reply", context: ctx, text: "x" }, { ...d, fetchImpl: f });
    expect(out.ok).toBe(false);
    if (!out.ok) expect(out.reason).toBe("over_budget");
    expect(f.seen.some((s) => s.model === "google/gemini-2.5-flash-lite")).toBe(false);

    const g = fakeFetch(() => chatCompletion(answer("hi")));
    const over = await askBuddy({ mode: "chat_reply", context: ctx, text: "x" }, { ...deps({ spentToday: async () => 2 }), fetchImpl: g });
    expect(!over.ok && over.reason).toBe("over_budget");
    expect(g).not.toHaveBeenCalled();
  });

  it("adds helplines to a self-harm reply whatever the model said", async () => {
    process.env.FREEMODEL_API_KEY = "fm";
    const f = fakeFetch(() => chatCompletion(answer("I'm sorry you're feeling this way. Please talk to someone today.")));
    const out = await askBuddy({ mode: "chat_reply", context: ctx, text: "sab khatam karna hai" }, { ...deps(), fetchImpl: f });
    expect(out.ok).toBe(true);
    if (out.ok) {
      expect(out.safety).toBe(true);
      expect(out.reply).toContain("Tele-MANAS 14416");
      expect(out.reply).toContain("112");
    }
  });

  it("treats a timeout or HTTP error as a failed step and keeps going", async () => {
    process.env.FREEMODEL_API_KEY = "fm";
    const f = fakeFetch((_url, body) => {
      if (body?.model === "claude-haiku-5.5") throw new DOMException("timed out", "TimeoutError");
      if (body?.model === "gpt-6-luna") return json({ error: "busy" }, 503);
      return chatCompletion(answer("Here you go."), body?.model);
    });
    const out = await askBuddy({ mode: "chat_reply", context: ctx, text: "x" }, { ...deps(), fetchImpl: f });
    expect(out.ok && out.model).toBe("glm-5.3-flash");
    expect(out.attempts[0].reason).toBe("request failed or timed out");
  });
});

/* ── persona schedule ────────────────────────────────────────────────────── */

describe("persona posting schedule", () => {
  it("posts 1-3 times between 10:00 and 22:00 IST, the same every run", () => {
    const persona = { id: "chai" as const, postsPerDay: [1, 3] as [number, number] };
    for (const day of ["2026-12-05", "2026-12-06", "2026-12-07"]) {
      const slots = personaSlots(persona, day);
      expect(slots.length).toBeGreaterThanOrEqual(1);
      expect(slots.length).toBeLessThanOrEqual(3);
      for (const s of slots) {
        expect(s.at.getTime()).toBeGreaterThanOrEqual(new Date(`${day}T10:00:00+05:30`).getTime());
        expect(s.at.getTime()).toBeLessThanOrEqual(new Date(`${day}T22:00:00+05:30`).getTime());
      }
      expect(personaSlots(persona, day)).toEqual(slots);
    }
    expect(personaSlots({ id: "loopy", postsPerDay: [0, 0] }, "2026-12-05")).toEqual([]);
  });
});

/**
 * Model providers for Loopy, over plain `fetch` (edge-safe, no Node SDK).
 *
 *   freemodel.in  primary. FREEMODEL_API_KEY, FREEMODEL_BASE_URL (default https://freemodel.in/v1).
 *   OpenRouter    secondary. OPENROUTER_API_KEY. Free models, then one cheap paid model.
 *   Anthropic     optional third. ANTHROPIC_API_KEY. claude-haiku-5-5 with a cached system prompt.
 *
 * Nothing here touches the database. Calls return null on network or HTTP failure.
 */
import type { StepKind } from "@/lib/ai-buddy/chain";
import { AI_BUDDY_PRICING } from "@/lib/ai-buddy/config";

export type ProviderName = "freemodel" | "openrouter" | "anthropic";

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export type ModelUsage = { inputTokens: number; outputTokens: number; cacheReadTokens: number; cacheWriteTokens: number };

export type ProviderResult = {
  provider: ProviderName;
  model: string;
  text: string;
  usage: ModelUsage;
  costUsd: number;
};

export const ZERO_USAGE: ModelUsage = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 };

export const OPENROUTER_FREE_ROUTER = "openrouter/free";
export const OPENAI_COMPAT_MAX_TOKENS = 800;
export const ANTHROPIC_MAX_TOKENS = 300;

/* ── Keys ────────────────────────────────────────────────────────────────── */

const warned = new Set<string>();
function warnOnce(key: string, message: string) {
  if (warned.has(key)) return;
  warned.add(key);
  console.info(message);
}

export function resetProviderWarnings() {
  warned.clear();
}

export function providerOf(kind: StepKind): ProviderName {
  if (kind === "freemodel") return "freemodel";
  if (kind === "anthropic") return "anthropic";
  return "openrouter";
}

export function providerKey(provider: ProviderName): string | null {
  const raw =
    provider === "freemodel"
      ? process.env.FREEMODEL_API_KEY
      : provider === "openrouter"
        ? process.env.OPENROUTER_API_KEY
        : process.env.ANTHROPIC_API_KEY;
  const key = raw?.trim();
  return key ? key : null;
}

export function freemodelBaseUrl(): string {
  return (process.env.FREEMODEL_BASE_URL?.trim() || "https://freemodel.in/v1").replace(/\/+$/, "");
}

/** Dev-only canned replies for screenshots and local testing. Never on in production. */
export function isMockModel(): boolean {
  return process.env.NODE_ENV !== "production" && process.env.AI_BUDDY_MOCK === "1";
}

export function hasAnyKey(): boolean {
  return (["freemodel", "openrouter", "anthropic"] as ProviderName[]).some((p) => providerKey(p));
}

/** False (and one log line per isolate) when no provider key is configured. */
export function hasModelAccess(): boolean {
  if (isMockModel() || hasAnyKey()) return true;
  warnOnce(
    "no-key",
    "[ai-buddy] No FREEMODEL_API_KEY, OPENROUTER_API_KEY or ANTHROPIC_API_KEY: Loopy stays quiet until one is added."
  );
  return false;
}

/* ── OpenRouter model list (cached 24 h per isolate) ─────────────────────── */

export type OpenRouterModel = {
  id: string;
  name?: string;
  context_length?: number;
  pricing?: { prompt?: string; completion?: string };
};

export type PaidPick = { id: string; promptPerToken: number; completionPerToken: number };
export type ModelPick = { free: string[]; paid: PaidPick | null };

const MODEL_LIST_TTL_MS = 24 * 60 * 60 * 1000;
const g = globalThis as typeof globalThis & { campusloopOpenRouterModels?: { value: ModelPick; expires: number } };

export function clearModelListCache() {
  g.campusloopOpenRouterModels = undefined;
}

/** Largest "<n>b" parameter count in an id or name, or null when none is given. */
export function paramBillions(text: string): number | null {
  const sizes = [...text.matchAll(/(?:^|[^a-z0-9.])(\d+(?:\.\d+)?)b(?![a-z])/gi)].map((m) => Number(m[1]));
  return sizes.length ? Math.max(...sizes) : null;
}

const FREE_PREFERENCE = [/llama-3\.3-70b/i, /deepseek/i, /qwen/i, /gemma-3-27b/i, /gpt-oss/i, /mistral-small/i, /llama-4/i, /glm/i];

/**
 * Free models worth asking: $0, at least 32k context, not tiny (< 8B, or a
 * "1.7b"/"3b"-style name), not embeddings/vision/routers. Best families first.
 */
export function pickFreeModels(list: OpenRouterModel[], max = 3): string[] {
  const ok = list.filter((m) => {
    if (!m.id || m.id.startsWith("openrouter/")) return false;
    if (m.pricing?.prompt !== "0" || m.pricing?.completion !== "0") return false;
    if ((m.context_length ?? 0) < 32_000) return false;
    if (/embed|vision|-vl\b|guard|moderation|tts|whisper|image/i.test(m.id)) return false;
    const b = paramBillions(`${m.id} ${m.name ?? ""}`);
    if (b !== null && b < 8) return false;
    return true;
  });
  const rank = (id: string) => {
    const i = FREE_PREFERENCE.findIndex((p) => p.test(id));
    return i < 0 ? FREE_PREFERENCE.length : i;
  };
  return ok
    .sort((a, b) => rank(a.id) - rank(b.id) || (b.context_length ?? 0) - (a.context_length ?? 0))
    .slice(0, max)
    .map((m) => m.id);
}

/** Cheapest small paid model of the Gemini Flash / GPT mini class, priced per token. */
export function pickPaidModel(list: OpenRouterModel[]): PaidPick | null {
  const candidates = list
    .filter((m) => /gemini[^/]*flash|gpt-[^/]*mini/i.test(m.id) && !/image|audio|preview|exp|thinking|search/i.test(m.id))
    .map((m) => ({
      id: m.id,
      promptPerToken: Number(m.pricing?.prompt ?? "NaN"),
      completionPerToken: Number(m.pricing?.completion ?? "NaN"),
      context: m.context_length ?? 0,
    }))
    .filter((m) => m.promptPerToken > 0 && m.completionPerToken > 0 && m.context >= 32_000)
    .sort((a, b) => a.promptPerToken + a.completionPerToken * 4 - (b.promptPerToken + b.completionPerToken * 4));
  const top = candidates[0];
  return top ? { id: top.id, promptPerToken: top.promptPerToken, completionPerToken: top.completionPerToken } : null;
}

export async function getModelPick(fetchImpl: FetchLike = fetch): Promise<ModelPick> {
  const hit = g.campusloopOpenRouterModels;
  if (hit && hit.expires > Date.now()) return hit.value;
  let value: ModelPick = { free: [], paid: null };
  try {
    const res = await fetchImpl("https://openrouter.ai/api/v1/models", { signal: AbortSignal.timeout(10_000) });
    if (res.ok) {
      const body = (await res.json()) as { data?: OpenRouterModel[] };
      const list = Array.isArray(body.data) ? body.data : [];
      value = { free: pickFreeModels(list), paid: pickPaidModel(list) };
    } else {
      console.warn(`[ai-buddy] OpenRouter model list HTTP ${res.status}`);
    }
  } catch (error) {
    console.warn("[ai-buddy] OpenRouter model list failed:", error);
  }
  // A failed fetch is retried in 10 minutes, a good one kept for 24 hours.
  const ttl = value.free.length || value.paid ? MODEL_LIST_TTL_MS : 10 * 60 * 1000;
  g.campusloopOpenRouterModels = { value, expires: Date.now() + ttl };
  return value;
}

/* ── Calls ───────────────────────────────────────────────────────────────── */

/**
 * One OpenAI-compatible chat completion (freemodel.in or OpenRouter).
 * OpenRouter extras: a `models` fallback list, hidden reasoning, and usage cost.
 */
export async function callOpenAICompatible(
  {
    provider,
    system,
    user,
    model,
    models,
    timeoutMs,
    paidPricing,
  }: {
    provider: "freemodel" | "openrouter";
    system: string;
    user: string;
    model: string;
    models?: string[];
    timeoutMs: number;
    paidPricing?: PaidPick | null;
  },
  fetchImpl: FetchLike = fetch
): Promise<ProviderResult | null> {
  const key = providerKey(provider);
  if (!key) return null;
  const isOpenRouter = provider === "openrouter";
  const url = isOpenRouter ? "https://openrouter.ai/api/v1/chat/completions" : `${freemodelBaseUrl()}/chat/completions`;
  const headers: Record<string, string> = { "content-type": "application/json", authorization: `Bearer ${key}` };
  if (isOpenRouter) {
    headers["HTTP-Referer"] = "https://campusloop.space";
    headers["X-Title"] = "CampusLoop";
  }
  let res: Response;
  try {
    res = await fetchImpl(url, {
      method: "POST",
      headers,
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
        max_tokens: OPENAI_COMPAT_MAX_TOKENS,
        ...(isOpenRouter
          ? {
              ...(models && models.length > 1 ? { models } : {}),
              reasoning: { exclude: true },
              usage: { include: true },
            }
          : {}),
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    console.warn(`[ai-buddy] ${provider} ${model} request failed:`, (error as Error)?.name ?? error);
    return null;
  }
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    console.warn(`[ai-buddy] ${provider} ${model} HTTP ${res.status}: ${detail.slice(0, 200)}`);
    return null;
  }
  const data = (await res.json().catch(() => null)) as {
    model?: string;
    choices?: { message?: { content?: string | null } }[];
    usage?: { prompt_tokens?: number; completion_tokens?: number; cost?: number };
  } | null;
  if (!data) return null;
  const usage: ModelUsage = {
    ...ZERO_USAGE,
    inputTokens: data.usage?.prompt_tokens ?? 0,
    outputTokens: data.usage?.completion_tokens ?? 0,
  };
  let costUsd = 0;
  if (paidPricing) {
    costUsd =
      typeof data.usage?.cost === "number" && data.usage.cost > 0
        ? data.usage.cost
        : usage.inputTokens * paidPricing.promptPerToken + usage.outputTokens * paidPricing.completionPerToken;
  }
  return {
    provider,
    model: data.model ?? model,
    text: data.choices?.[0]?.message?.content?.trim() ?? "",
    usage,
    costUsd,
  };
}

export function anthropicCost(usage: ModelUsage): number {
  const p = AI_BUDDY_PRICING;
  return (
    (usage.inputTokens * p.input +
      usage.outputTokens * p.output +
      usage.cacheReadTokens * p.cacheRead +
      usage.cacheWriteTokens * p.cacheWrite) /
    1_000_000
  );
}

/** One Anthropic Messages call with the system prompt cached. Optional provider. */
export async function callAnthropic(
  { system, user, model, timeoutMs }: { system: string; user: string; model: string; timeoutMs: number },
  fetchImpl: FetchLike = fetch
): Promise<ProviderResult | null> {
  const key = providerKey("anthropic");
  if (!key) return null;
  let res: Response;
  try {
    res = await fetchImpl("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2026-10-21" },
      body: JSON.stringify({
        model,
        max_tokens: ANTHROPIC_MAX_TOKENS,
        thinking: { type: "disabled" },
        output_config: { effort: "low" },
        system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
        messages: [{ role: "user", content: user }],
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    console.warn("[ai-buddy] Anthropic request failed:", (error as Error)?.name ?? error);
    return null;
  }
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    console.warn(`[ai-buddy] Anthropic HTTP ${res.status}: ${detail.slice(0, 200)}`);
    return null;
  }
  const data = (await res.json().catch(() => null)) as {
    content?: { type: string; text?: string }[];
    stop_reason?: string | null;
    usage?: {
      input_tokens?: number;
      output_tokens?: number;
      cache_read_input_tokens?: number;
      cache_creation_input_tokens?: number;
    };
  } | null;
  if (!data) return null;
  const usage: ModelUsage = {
    inputTokens: data.usage?.input_tokens ?? 0,
    outputTokens: data.usage?.output_tokens ?? 0,
    cacheReadTokens: data.usage?.cache_read_input_tokens ?? 0,
    cacheWriteTokens: data.usage?.cache_creation_input_tokens ?? 0,
  };
  const text =
    data.stop_reason === "refusal"
      ? ""
      : (data.content ?? [])
          .filter((b) => b.type === "text" && typeof b.text === "string")
          .map((b) => b.text)
          .join("\n")
          .trim();
  return { provider: "anthropic", model, text, usage, costUsd: anthropicCost(usage) };
}

/* ── Dev mock ────────────────────────────────────────────────────────────── */

export function mockAnswer(user: string): string {
  const mode = user.match(/^MODE (\w+)/)?.[1];
  const last = user.split("\n").at(-1) ?? "";
  let reply = "Nice one. Have you seen campusloop.space/events? Something this week might fit.";
  if (mode === "welcome_dm") {
    reply =
      "Hey, welcome to CampusLoop 👋 I'm Loopy, the app's AI.\nTwo good places to start: your college feed (campusloop.space/feeds) and this week's events (campusloop.space/events).\nAsk me anything about the app, anytime.";
  } else if (mode === "post_comment") {
    reply = "Try one past paper a day this week and time yourself. Which subject is worrying you most?";
  } else if (/how do i|how to|kaise/i.test(last)) {
    reply = "Tap the + button on your feed, write it, then pick who sees it: your campus, your state or all of India.";
  }
  return JSON.stringify({ reply, skip: false, flag: null });
}

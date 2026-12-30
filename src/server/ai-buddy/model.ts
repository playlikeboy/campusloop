/**
 * The one path from Loopy to a model.
 *
 *   1. Build `MODE / CONTEXT / USER|POST` (request.ts) with the verbatim system prompt.
 *   2. Walk the admin-editable chain (chain.ts): freemodel.in models one try each,
 *      then OpenRouter free (up to 3 tries, rotating a 24h-cached free list, else
 *      the `openrouter/free` router), then one cheap paid OpenRouter model, then
 *      Anthropic if keyed. Chat-like requests skip slow steps.
 *   3. Every answer must parse as {reply, skip, flag} (plain text only where the
 *      step allows it) and pass validateReply(); otherwise the next step runs.
 *   4. Nothing runs once today's spend reaches AI_BUDDY_DAILY_USD; paid steps re-check it.
 *   5. enforceSafety() runs on the winner whatever the model said.
 *
 * Dependencies are injectable so tests can mock fetch, the budget and the call log.
 */
import { type ChainStep, defaultChain, PAID_KINDS, stepsFor } from "@/lib/ai-buddy/chain";
import { AI_BUDDY_SYSTEM_PROMPT } from "./prompt";
import {
  callAnthropic,
  callOpenAICompatible,
  type FetchLike,
  getModelPick,
  hasAnyKey,
  hasModelAccess,
  isMockModel,
  type ModelUsage,
  mockAnswer,
  OPENROUTER_FREE_ROUTER,
  type ProviderName,
  type ProviderResult,
  providerKey,
  providerOf,
  ZERO_USAGE,
} from "./providers";
import { type BuddyContext, type BuddyMode, buildUserMessage, parseAnswer } from "./request";
import { enforceSafety, MAX_REPLY_CHARS, validateReply } from "./safety";

export const OPENROUTER_FREE_TRIES = 3;

export type Attempt = {
  provider: ProviderName;
  model: string;
  ok: boolean;
  reason?: string;
  latencyMs: number;
  costUsd: number;
};

export type AskDeps = {
  fetchImpl?: FetchLike;
  /** Today's spend so far, in USD. */
  spentToday: () => Promise<number>;
  budgetUsd: number;
  recordUsage: (usage: ModelUsage, costUsd: number) => Promise<void>;
  /** Called after every model call, for the admin page's success rate and latency. */
  recordCall?: (attempt: Attempt) => Promise<void>;
  now?: () => number;
};

type Answer = ReturnType<typeof enforceSafety>;

export type AskOutcome =
  | ({
      ok: true;
      attempts: Attempt[];
      costUsd: number;
      usage: ModelUsage;
      provider: ProviderName | "mock";
      model: string;
    } & Answer)
  | {
      ok: false;
      reason: "no_key" | "over_budget" | "all_failed";
      attempts: Attempt[];
      costUsd: number;
      usage: ModelUsage;
    };

const addUsage = (a: ModelUsage, b: ModelUsage): ModelUsage => ({
  inputTokens: a.inputTokens + b.inputTokens,
  outputTokens: a.outputTokens + b.outputTokens,
  cacheReadTokens: a.cacheReadTokens + b.cacheReadTokens,
  cacheWriteTokens: a.cacheWriteTokens + b.cacheWriteTokens,
});

/** Chat, welcome and Telegram are someone waiting; posts and thread replies are background work. */
export const isUrgentMode = (mode: BuddyMode) => mode === "chat_reply" || mode === "welcome_dm" || mode === "telegram_reply";

export async function askBuddy(
  {
    mode,
    context,
    text,
    chain = defaultChain(),
    maxChars = MAX_REPLY_CHARS,
    system = AI_BUDDY_SYSTEM_PROMPT,
  }: {
    mode: BuddyMode;
    context: BuddyContext;
    text: string;
    chain?: ChainStep[];
    maxChars?: number;
    /** Defaults to the verbatim base prompt; personas pass systemPromptFor(persona). */
    system?: string;
  },
  deps: AskDeps
): Promise<AskOutcome> {
  const attempts: Attempt[] = [];
  let usage: ModelUsage = { ...ZERO_USAGE };
  let costUsd = 0;
  const now = deps.now ?? Date.now;

  if (!hasModelAccess()) return { ok: false, reason: "no_key", attempts, costUsd, usage };
  // The daily budget is a hard stop: once hit, Loopy says nothing until IST midnight.
  if ((await deps.spentToday()) >= deps.budgetUsd) return { ok: false, reason: "over_budget", attempts, costUsd, usage };

  const user = buildUserMessage(mode, context, text);
  const fetchImpl = deps.fetchImpl ?? fetch;

  const accept = (raw: string, allowPlainText: boolean): { ok: true; answer: Answer } | { ok: false; reason: string } => {
    const parsed = parseAnswer(raw, { allowPlainText });
    if (!parsed) return { ok: false, reason: raw.trim() ? "invalid or truncated JSON" : "empty reply" };
    if (parsed.skip) return { ok: true, answer: enforceSafety(parsed, text) };
    const checked = validateReply(parsed.reply, { maxChars });
    if (!checked.ok) return { ok: false, reason: checked.reason };
    return { ok: true, answer: enforceSafety({ ...parsed, reply: checked.text }, text) };
  };

  if (isMockModel() && !hasAnyKey()) {
    const result = accept(mockAnswer(user), false);
    if (result.ok) {
      attempts.push({ provider: "freemodel", model: "mock", ok: true, latencyMs: 0, costUsd: 0 });
      return { ok: true, ...result.answer, attempts, costUsd, usage, provider: "mock", model: "mock" };
    }
  }

  const run = async (
    provider: ProviderName,
    label: string,
    allowPlainText: boolean,
    call: () => Promise<ProviderResult | null>
  ): Promise<{ answer: Answer; model: string } | null> => {
    const started = now();
    const res = await call();
    const latencyMs = Math.max(0, Math.round(now() - started));
    let attempt: Attempt;
    let won: { answer: Answer; model: string } | null = null;
    if (!res) {
      attempt = { provider, model: label, ok: false, reason: "request failed or timed out", latencyMs, costUsd: 0 };
    } else {
      usage = addUsage(usage, res.usage);
      costUsd += res.costUsd;
      try {
        await deps.recordUsage(res.usage, res.costUsd);
      } catch (error) {
        console.error("[ai-buddy] failed to record usage:", error);
      }
      const verdict = accept(res.text, allowPlainText);
      attempt = {
        provider,
        model: res.model || label,
        ok: verdict.ok,
        reason: verdict.ok ? undefined : verdict.reason,
        latencyMs,
        costUsd: res.costUsd,
      };
      if (verdict.ok) won = { answer: verdict.answer, model: res.model || label };
    }
    attempts.push(attempt);
    if (deps.recordCall) await deps.recordCall(attempt).catch(() => {});
    return won;
  };

  let blockedByBudget = false;
  const done = (won: { answer: Answer; model: string }, provider: ProviderName): AskOutcome => ({
    ok: true,
    ...won.answer,
    attempts,
    costUsd,
    usage,
    provider,
    model: won.model,
  });

  for (const step of stepsFor(chain, { urgent: isUrgentMode(mode) })) {
    const provider = providerOf(step.kind);
    if (!providerKey(provider)) continue;
    if (PAID_KINDS.has(step.kind) && (await deps.spentToday()) >= deps.budgetUsd) {
      blockedByBudget = true;
      continue;
    }

    if (step.kind === "freemodel") {
      const won = await run(provider, step.model, Boolean(step.plainText), () =>
        callOpenAICompatible(
          { provider: "freemodel", system, user, model: step.model, timeoutMs: step.timeoutMs },
          fetchImpl
        )
      );
      if (won) return done(won, provider);
    } else if (step.kind === "openrouter_free") {
      const pick = await getModelPick(fetchImpl);
      for (let i = 0; i < OPENROUTER_FREE_TRIES; i++) {
        // Rotate the list so each retry starts from a different free model.
        const n = pick.free.length;
        const models = n ? [...pick.free.slice(i % n), ...pick.free.slice(0, i % n)] : [];
        const model = models[0] ?? OPENROUTER_FREE_ROUTER;
        const won = await run(provider, model, Boolean(step.plainText), () =>
          callOpenAICompatible(
            { provider: "openrouter", system, user, model, models, timeoutMs: step.timeoutMs },
            fetchImpl
          )
        );
        if (won) return done(won, provider);
      }
    } else if (step.kind === "openrouter_paid") {
      const pick = await getModelPick(fetchImpl);
      const paid = pick.paid;
      if (!paid) continue;
      const won = await run(provider, paid.id, Boolean(step.plainText), () =>
        callOpenAICompatible(
          {
            provider: "openrouter",
            system,
            user,
            model: paid.id,
            timeoutMs: step.timeoutMs,
            paidPricing: paid,
          },
          fetchImpl
        )
      );
      if (won) return done(won, provider);
    } else if (step.kind === "anthropic") {
      const won = await run(provider, step.model, Boolean(step.plainText), () =>
        callAnthropic({ system, user, model: step.model, timeoutMs: step.timeoutMs }, fetchImpl)
      );
      if (won) return done(won, provider);
    }
  }

  return { ok: false, reason: blockedByBudget ? "over_budget" : "all_failed", attempts, costUsd, usage };
}

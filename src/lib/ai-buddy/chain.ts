/**
 * The ordered list of models Loopy tries, editable on /admin/ai-buddy.
 * Pure: parsing and defaults only.
 *
 * Default order (tested by hand with the Loopy prompt):
 *   freemodel.in   claude-haiku-5.5 → gpt-6-luna → glm-5.3-flash → gpt-6.2-astra
 *                  → deepseek-v4.1-flash-1017 (plain text accepted) → grok-4.7 (slow: posts only)
 *   OpenRouter     openrouter/free with a free `models` list, up to 3 tries
 *   OpenRouter     one cheap paid model (budget-capped)
 *   Anthropic      claude-haiku-5-5, only if ANTHROPIC_API_KEY is set (budget-capped)
 */

export type StepKind = "freemodel" | "openrouter_free" | "openrouter_paid" | "anthropic";

export type ChainStep = {
  /** Stable id, used by the admin page. */
  id: string;
  kind: StepKind;
  /** Model id. For openrouter_paid it is picked from the price list at run time ("auto"). */
  model: string;
  timeoutMs: number;
  enabled: boolean;
  /** Accept a plain-text answer (treated as the reply) when the model ignores the JSON format. */
  plainText?: boolean;
  /** Too slow for chat: used only for background jobs (post comments). */
  slow?: boolean;
};

export const STEP_KIND_LABEL: Record<StepKind, string> = {
  freemodel: "freemodel.in",
  openrouter_free: "OpenRouter free",
  openrouter_paid: "OpenRouter paid",
  anthropic: "Anthropic",
};

/** Paid steps count against AI_BUDDY_DAILY_USD and are skipped once it is reached. */
export const PAID_KINDS = new Set<StepKind>(["openrouter_paid", "anthropic"]);

export const MIN_TIMEOUT_MS = 2_000;
export const MAX_TIMEOUT_MS = 90_000;

export function defaultChain(): ChainStep[] {
  return [
    { id: "fm-haiku", kind: "freemodel", model: "claude-haiku-5.5", timeoutMs: 20_000, enabled: true },
    { id: "fm-luna", kind: "freemodel", model: "gpt-6-luna", timeoutMs: 20_000, enabled: true },
    { id: "fm-glm", kind: "freemodel", model: "glm-5.3-flash", timeoutMs: 20_000, enabled: true },
    { id: "fm-astra", kind: "freemodel", model: "gpt-6.2-astra", timeoutMs: 20_000, enabled: true },
    {
      id: "fm-deepseek",
      kind: "freemodel",
      model: "deepseek-v4.1-flash-1017",
      timeoutMs: 20_000,
      enabled: true,
      plainText: true,
    },
    { id: "fm-grok", kind: "freemodel", model: "grok-4.7", timeoutMs: 60_000, enabled: true, slow: true },
    { id: "or-free", kind: "openrouter_free", model: "openrouter/free", timeoutMs: 25_000, enabled: true },
    { id: "or-paid", kind: "openrouter_paid", model: "auto", timeoutMs: 25_000, enabled: true },
    { id: "anthropic", kind: "anthropic", model: "claude-haiku-5-5", timeoutMs: 20_000, enabled: true },
  ];
}

const clampTimeout = (n: unknown, fallback: number) => {
  const v = typeof n === "number" && Number.isFinite(n) ? Math.round(n) : fallback;
  return Math.min(MAX_TIMEOUT_MS, Math.max(MIN_TIMEOUT_MS, v));
};

/**
 * Normalise an admin-saved chain. Known steps keep the saved order, switch and
 * timeout; steps the admin has never seen are appended with their defaults.
 * Unknown ids are kept only if they are valid freemodel steps (an admin-added model).
 */
export function normalizeChain(raw: unknown): ChainStep[] {
  const defaults = defaultChain();
  if (!Array.isArray(raw)) return defaults;
  const byId = new Map(defaults.map((s) => [s.id, s]));
  const out: ChainStep[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const s = item as Partial<ChainStep>;
    if (typeof s.id !== "string" || seen.has(s.id)) continue;
    const base = byId.get(s.id);
    if (base) {
      out.push({
        ...base,
        enabled: typeof s.enabled === "boolean" ? s.enabled : base.enabled,
        timeoutMs: clampTimeout(s.timeoutMs, base.timeoutMs),
      });
      seen.add(s.id);
    } else if (s.kind === "freemodel" && typeof s.model === "string" && /^[\w.:/-]{1,80}$/.test(s.model)) {
      out.push({
        id: s.id.slice(0, 40),
        kind: "freemodel",
        model: s.model,
        timeoutMs: clampTimeout(s.timeoutMs, 20_000),
        enabled: s.enabled !== false,
        plainText: s.plainText === true,
        slow: s.slow === true,
      });
      seen.add(s.id);
    }
  }
  for (const d of defaults) if (!seen.has(d.id)) out.push(d);
  return out;
}

/** Steps to try for one request. Chat-like requests (urgent) skip slow models. */
export function stepsFor(chain: ChainStep[], { urgent }: { urgent: boolean }): ChainStep[] {
  return chain.filter((s) => s.enabled && (!urgent || !s.slow));
}

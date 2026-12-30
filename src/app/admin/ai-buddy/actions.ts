"use server";

import { revalidatePath } from "next/cache";
import { askLoopy, describeAttempts } from "@/server/ai-buddy/ask";
import { normalizeChain } from "@/lib/ai-buddy/chain";
import { getPersona, systemPromptFor } from "@/server/ai-buddy/personas";
import { type BuddyMode, buildFeatures } from "@/server/ai-buddy/request";
import { type BuddySettings, parseBuddySettings } from "@/server/ai-buddy/settings";
import { getBuddySettings, logAction, resumeBreaker, saveBuddySettings } from "@/server/ai-buddy/store";
import { requireAdminProfile } from "@/app/admin/_lib/guard";

/** Saves switches and the model chain. The breaker state is never changed here. */
export async function updateAiBuddySettings(input: BuddySettings): Promise<BuddySettings> {
  const { profile } = await requireAdminProfile();
  const current = await getBuddySettings({ fresh: true });
  const next = parseBuddySettings(JSON.stringify({ ...input, chain: normalizeChain(input.chain), breaker: current.breaker }));
  const saved = await saveBuddySettings(next);
  console.info(`[admin/ai-buddy] settings updated by ${profile.id}`);
  revalidatePath("/admin/ai-buddy");
  return saved;
}

export async function resumeAiToAi(): Promise<BuddySettings> {
  const { profile } = await requireAdminProfile();
  await resumeBreaker(profile.id);
  revalidatePath("/admin/ai-buddy");
  return getBuddySettings({ fresh: true });
}

const TEST_MODES: BuddyMode[] = ["chat_reply", "post_comment", "welcome_dm", "telegram_reply", "persona_post"];

/**
 * Try a prompt against the real model chain. Nothing is sent to anyone; the
 * call counts against the daily budget and is logged as ADMIN_TEST.
 */
export async function testAiBuddyPrompt(input: { text: string; mode: string; persona: string }) {
  const { profile } = await requireAdminProfile();
  const text = String(input.text ?? "").slice(0, 1500).trim();
  if (!text) return { ok: false as const, error: "Type something to test." };
  const mode = (TEST_MODES as string[]).includes(input.mode) ? (input.mode as BuddyMode) : "chat_reply";
  const persona = getPersona(input.persona) ?? getPersona("loopy");
  const outcome = await askLoopy({
    mode,
    text,
    system: persona && persona.id !== "loopy" ? systemPromptFor(persona) : undefined,
    context: { first_name: "Test", college: "Test College", branch: "CSE", features: buildFeatures().slice(0, 16) },
  });
  await logAction({
    kind: "ADMIN_TEST",
    status: outcome.ok ? "DONE" : "FAILED",
    persona: persona?.id ?? "loopy",
    targetUserId: profile.id,
    inputPreview: text,
    outputPreview: outcome.ok ? outcome.reply : null,
    detail: describeAttempts(outcome),
    usage: outcome.usage,
    costUsd: outcome.costUsd,
    provider: outcome.ok ? outcome.provider : null,
    model: outcome.ok ? outcome.model : null,
  });
  revalidatePath("/admin/ai-buddy");
  if (!outcome.ok) {
    return { ok: false as const, error: outcome.reason === "no_key" ? "No model key is set." : outcome.reason === "over_budget" ? "Today's budget is used up." : "Every model failed.", attempts: outcome.attempts };
  }
  return {
    ok: true as const,
    reply: outcome.reply,
    skip: outcome.skip,
    flag: outcome.flag,
    provider: outcome.provider,
    model: outcome.model,
    costUsd: outcome.costUsd,
    attempts: outcome.attempts,
  };
}

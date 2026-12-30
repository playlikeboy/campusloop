import "server-only";

import { adminLogEnabled, sendAdminLog } from "@/server/telegram/admin-log";
import { escapeHtml } from "@/server/telegram/messages";

/**
 * Content-free alert to the "Campusloop Logs" Telegram group. Never includes
 * the member's words: only who and where to look.
 */
export async function alertSafetyFlag(where: "chat" | "post" | "telegram", username: string | null): Promise<void> {
  try {
    if (!adminLogEnabled()) return;
    const who = username ? `@${escapeHtml(username)}` : "a member";
    const place = where === "chat" ? "a Loopy chat" : where === "post" ? "a post Loopy checked" : "the Telegram group";
    await sendAdminLog(
      `⚠️ Safety flag in ${place} with ${who}. Review: https://campusloop.space/admin/ai-buddy`,
      { bypassRateLimit: true }
    );
  } catch (error) {
    console.warn("[ai-buddy] safety alert failed:", error);
  }
}

/** The AI-to-AI circuit breaker tripped. An admin has to resume it. */
export async function alertBreaker(reason: string): Promise<void> {
  try {
    if (!adminLogEnabled()) return;
    await sendAdminLog(
      `🛑 AI-to-AI paused by the circuit breaker: ${escapeHtml(reason)}. Resume on https://campusloop.space/admin/ai-buddy`,
      { bypassRateLimit: true }
    );
  } catch (error) {
    console.warn("[ai-buddy] breaker alert failed:", error);
  }
}

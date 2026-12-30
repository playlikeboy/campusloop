import "server-only";

import { runInBackground } from "@/server/platform/background";
import { alertSafetyFlag } from "./alerts";
import { askLoopy, describeAttempts } from "./ask";
import { LIMITS } from "@/lib/ai-buddy/config";
import { shouldAnswerTelegram } from "./eligibility";
import { buildFeatures, firstName } from "./request";
import { classifyInput, isAreYouABotQuestion, areYouABotReply, sexualDeclineReply } from "./safety";
import { isBehaviourOn, isPersonaOn, istDayStart } from "./settings";
import { countActions, getBuddySettings, logAction } from "./store";

/**
 * Loopy's answer for the CampusLoop Telegram group, or null to stay quiet.
 *
 * Answers only humans, and only when mentioned or replied to, or (Study Help /
 * Feedback topics) when a question has gone unanswered for 30 minutes: pass
 * `unansweredMinutes` from the webhook's own bookkeeping. Other AI personas
 * never post in Telegram. Never throws.
 *
 * Wiring (src/lib/telegram/*, owned by the Telegram bot):
 *   const reply = await buddyReplyForTelegram({ text, fromName, topicName, isMention, isReplyToBot, fromIsBot: from.is_bot });
 *   if (reply) await api.sendMessage(chatId, reply, { reply_to_message_id, message_thread_id });
 */
export async function buddyReplyForTelegram({
  text,
  fromName,
  topicName,
  isMention,
  isReplyToBot,
  fromIsBot = false,
  unansweredMinutes,
}: {
  text: string;
  fromName?: string | null;
  topicName?: string | null;
  isMention: boolean;
  isReplyToBot: boolean;
  /** Telegram `from.is_bot`. Bots (including our own) never get a reply. */
  fromIsBot?: boolean;
  unansweredMinutes?: number;
}): Promise<string | null> {
  try {
    if (fromIsBot) return null;
    if (!shouldAnswerTelegram({ text, topicName, isMention, isReplyToBot, unansweredMinutes })) return null;
    const settings = await getBuddySettings();
    if (!isBehaviourOn(settings, "telegram") || !isPersonaOn(settings, "loopy")) return null;
    if ((await countActions({ kind: "TELEGRAM_REPLY", since: istDayStart() })) >= LIMITS.telegramPerDay) return null;

    // Strip the @mention so the model sees the question.
    const question = text.replace(/@\w+bot\b/gi, "").trim().slice(0, 1500);
    const risk = classifyInput(question);
    if (risk === "sexual") return sexualDeclineReply();
    if (isAreYouABotQuestion(question)) return areYouABotReply();

    const outcome = await askLoopy({
      mode: "telegram_reply",
      context: {
        first_name: firstName(fromName),
        topic: topicName ?? "General",
        features: buildFeatures().slice(0, 16),
      },
      text: question,
      maxChars: 500,
    });
    if (!outcome.ok || outcome.skip) {
      if (outcome.ok || outcome.reason !== "no_key") {
        await logAction({
          kind: "TELEGRAM_REPLY",
          status: outcome.ok ? "SKIPPED" : "FAILED",
          persona: "loopy",
          detail: outcome.ok ? "model chose to skip" : describeAttempts(outcome),
          usage: outcome.usage,
          costUsd: outcome.costUsd,
        });
      }
      return null;
    }
    await logAction({
      kind: "TELEGRAM_REPLY",
      persona: "loopy",
      refUrl: "https://t.me/campusloop",
      inputPreview: outcome.safety ? "[hidden: safety]" : question,
      outputPreview: outcome.reply,
      detail: `${topicName ?? "General"}${outcome.safety ? " SAFETY FLAG" : ""}. ${describeAttempts(outcome)}`,
      usage: outcome.usage,
      costUsd: outcome.costUsd,
      provider: outcome.provider,
      model: outcome.model,
    });
    if (outcome.safety) runInBackground(alertSafetyFlag("telegram", null), "ai safety alert");
    return outcome.reply;
  } catch (error) {
    console.warn("[ai-buddy] telegram reply failed:", error);
    return null;
  }
}

import "server-only";

import { and, desc, eq, gt, ne } from "drizzle-orm";
import { getDb } from "@/server/db";
import { conversationParticipants, conversations, messages, userProfiles } from "@/server/db/schema";
import { runInBackground } from "@/server/platform/background";
import { alertSafetyFlag } from "./alerts";
import { describeAttempts, askLoopy } from "./ask";
import { aiChatDailyCap } from "@/server/plans/perks";
import { LIMITS } from "@/lib/ai-buddy/config";
import { buildMemberContext } from "./context";
import { sendBuddyMessage } from "./deliver";
import { checkChatLimits, isRealMember } from "./eligibility";
import { replyDelayMs, sleep } from "./pacing";
import {
  areYouABotReply,
  classifyInput,
  enforceSafety,
  isAreYouABotQuestion,
  selfHarmReply,
  sexualDeclineReply,
} from "./safety";
import { isBehaviourOn } from "./settings";
import { countActions, getBuddyProfile, getBuddySettings, logAction } from "./store";

const LIMIT_REPLY =
  "I've hit my chat limit with you for today, so I'll go quiet till tomorrow. Your campus feed at campusloop.space/feeds has real people around right now.";

/**
 * Called (under waitUntil) after a member sends a DM. Replies only when the
 * chat is a direct chat with Loopy. Returns at once in every other case.
 *
 * Pacing: the reply goes out 2-8 s after the member's message (counting the
 * model's own time), so it reads like a chat, while the AI badge stays on
 * screen. If the member sends another message meanwhile, this reply is dropped
 * and the newer message's job answers both.
 */
export async function handleBuddyChatMessage({
  conversationId,
  senderId,
  messageId,
  body,
}: {
  conversationId: string;
  senderId: string;
  messageId: string;
  body: string;
}): Promise<void> {
  const receivedAt = Date.now();
  const buddy = await getBuddyProfile();
  if (!buddy || senderId === buddy.id) return;

  const db = getDb();
  const conv = await db.query.conversations.findFirst({
    where: eq(conversations.id, conversationId),
    columns: { type: true },
  });
  if (conv?.type !== "DIRECT") return;
  const buddyIn = await db.query.conversationParticipants.findFirst({
    where: and(eq(conversationParticipants.conversationId, conversationId), eq(conversationParticipants.userId, buddy.id)),
    columns: { id: true },
  });
  if (!buddyIn) return;

  const settings = await getBuddySettings();
  if (!isBehaviourOn(settings, "chat")) return;

  const sender = await db.query.userProfiles.findFirst({ where: eq(userProfiles.id, senderId) });
  if (!sender || !isRealMember(sender)) return;

  const now = new Date();
  const [repliesToday, repliesInWindow] = await Promise.all([
    countActions({ kind: "CHAT_REPLY", since: new Date(now.getTime() - 86_400_000), targetUserId: sender.id }),
    countActions({ kind: "CHAT_REPLY", since: new Date(now.getTime() - LIMITS.chatFloodWindowMs), targetUserId: sender.id }),
  ]);
  const limits = checkChatLimits({ repliesToday, repliesInWindow, dailyCap: aiChatDailyCap(sender) });
  if (!limits.allowed) {
    if (limits.reason === "daily") {
      // Say so once a day, then stay quiet.
      const told = await countActions({
        kind: "CHAT_REPLY",
        status: "SKIPPED",
        since: new Date(now.getTime() - 86_400_000),
        targetUserId: sender.id,
      });
      if (told === 0) {
        await sendBuddyMessage(conversationId, buddy.id, LIMIT_REPLY);
        await logAction({
          kind: "CHAT_REPLY",
          status: "SKIPPED",
          targetUserId: sender.id,
          refId: conversationId,
          refUrl: `/chat?c=${conversationId}`,
          detail: "daily limit reached (told the member)",
          outputPreview: LIMIT_REPLY,
        });
      }
    }
    return;
  }

  const risk = classifyInput(body);
  let reply: string | null = null;
  let provider: string | null = null;
  let model: string | null = null;
  let safety = risk === "self_harm";
  let detail: string | null = null;
  let costUsd = 0;
  let usage = null as Awaited<ReturnType<typeof askLoopy>>["usage"] | null;

  if (risk === "sexual") {
    reply = sexualDeclineReply();
    detail = "fixed reply: sexual content";
  } else if (isAreYouABotQuestion(body)) {
    reply = areYouABotReply();
    detail = "fixed reply: are you a bot";
  } else {
    const history = await db
      .select({ senderId: messages.senderId, body: messages.body, id: messages.id })
      .from(messages)
      .where(and(eq(messages.conversationId, conversationId), ne(messages.id, messageId)))
      .orderBy(desc(messages.createdAt))
      .limit(LIMITS.chatContextMessages);
    const context = await buildMemberContext(sender, {
      history: history
        .reverse()
        .map((m) => ({ from: m.senderId === buddy.id ? ("loopy" as const) : ("user" as const), text: m.body })),
    });
    const outcome = await askLoopy({ mode: "chat_reply", context, text: body });
    costUsd = outcome.costUsd;
    usage = outcome.usage;
    detail = describeAttempts(outcome);
    if (outcome.ok) {
      if (outcome.skip) {
        await logAction({
          kind: "CHAT_REPLY",
          status: "SKIPPED",
          targetUserId: sender.id,
          refId: conversationId,
          refUrl: `/chat?c=${conversationId}`,
          inputPreview: body,
          detail: `model chose to skip. ${detail}`,
          usage,
          costUsd,
          provider: outcome.provider,
          model: outcome.model,
        });
        return;
      }
      reply = outcome.reply;
      provider = outcome.provider;
      model = outcome.model;
      safety = safety || outcome.safety;
    } else if (risk === "self_harm") {
      // No model available: the fixed reply still goes out.
      reply = enforceSafety({ reply: selfHarmReply(), skip: false, flag: "safety" }, body).reply;
    } else {
      await logAction({
        kind: "CHAT_REPLY",
        status: outcome.reason === "no_key" ? "SKIPPED" : "FAILED",
        targetUserId: sender.id,
        refId: conversationId,
        refUrl: `/chat?c=${conversationId}`,
        inputPreview: body,
        detail,
        usage,
        costUsd,
      });
      return;
    }
  }

  if (!reply) return;

  const wait = replyDelayMs(reply) - (Date.now() - receivedAt);
  if (wait > 0) await sleep(wait);

  // A newer message from the member takes over; its job answers with full context.
  const newer = await db.query.messages.findFirst({
    where: and(
      eq(messages.conversationId, conversationId),
      eq(messages.senderId, sender.id),
      gt(messages.createdAt, new Date(receivedAt - 1000)),
      ne(messages.id, messageId)
    ),
    columns: { id: true },
  });
  if (newer && !safety) return;

  await sendBuddyMessage(conversationId, buddy.id, reply);
  await logAction({
    kind: "CHAT_REPLY",
    targetUserId: sender.id,
    refId: conversationId,
    refUrl: `/chat?c=${conversationId}`,
    inputPreview: safety ? "[hidden: safety]" : body,
    outputPreview: reply,
    detail: safety ? `SAFETY FLAG. ${detail ?? ""}` : detail,
    usage,
    costUsd,
    provider,
    model,
  });
  if (safety) runInBackground(alertSafetyFlag("chat", sender.username), "ai buddy safety alert");
}

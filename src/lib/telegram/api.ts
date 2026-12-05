/**
 * Minimal Telegram Bot API client. Plain fetch, so it runs on Workers.
 * Set TELEGRAM_DRY_RUN=1 to log calls instead of sending them (local tests).
 */

import type { OutgoingMessage, TgChatMember } from "./types";

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export interface TelegramApi {
  call<T = unknown>(method: string, params: Record<string, unknown>): Promise<T | null>;
  sendMessage(
    chatId: number,
    message: OutgoingMessage,
    extra?: { message_thread_id?: number; reply_to_message_id?: number }
  ): Promise<{ message_id: number } | null>;
  deleteMessage(chatId: number, messageId: number): Promise<boolean>;
  getChatMember(chatId: number, userId: number): Promise<TgChatMember | null>;
  answerCallbackQuery(id: string): Promise<boolean>;
}

export function createTelegramApi(
  token: string,
  options: { fetch?: FetchLike; dryRun?: boolean } = {}
): TelegramApi {
  const doFetch: FetchLike = options.fetch ?? ((input, init) => fetch(input, init));
  const dryRun = options.dryRun ?? false;

  async function call<T>(method: string, params: Record<string, unknown>): Promise<T | null> {
    if (dryRun) {
      console.info(`[telegram:dry-run] ${method}`, JSON.stringify(params));
      return null;
    }
    try {
      const res = await doFetch(`https://api.telegram.org/bot${token}/${method}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(params),
      });
      const data = (await res.json().catch(() => null)) as { ok?: boolean; result?: T; description?: string } | null;
      if (!data?.ok) {
        // Never log the URL: it carries the token.
        console.warn(`[telegram] ${method} failed: ${data?.description ?? res.status}`);
        return null;
      }
      return data.result ?? null;
    } catch (error) {
      console.warn(`[telegram] ${method} error:`, error instanceof Error ? error.message : "unknown");
      return null;
    }
  }

  return {
    call,
    sendMessage: (chatId, message, extra = {}) =>
      call<{ message_id: number }>("sendMessage", {
        chat_id: chatId,
        text: message.text,
        parse_mode: "HTML",
        link_preview_options: { is_disabled: true },
        ...(message.reply_markup ? { reply_markup: message.reply_markup } : {}),
        ...(extra.message_thread_id ? { message_thread_id: extra.message_thread_id } : {}),
        ...(extra.reply_to_message_id
          ? { reply_parameters: { message_id: extra.reply_to_message_id, allow_sending_without_reply: true } }
          : {}),
      }),
    deleteMessage: async (chatId, messageId) =>
      (await call<boolean>("deleteMessage", { chat_id: chatId, message_id: messageId })) === true,
    getChatMember: (chatId, userId) => call<TgChatMember>("getChatMember", { chat_id: chatId, user_id: userId }),
    answerCallbackQuery: async (id) => (await call<boolean>("answerCallbackQuery", { callback_query_id: id })) === true,
  };
}

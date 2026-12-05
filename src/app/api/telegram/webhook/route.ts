import { buddyReplyForTelegram } from "@/lib/ai-buddy/telegram";
import { type NextRequest, NextResponse } from "next/server";
import { runInBackground } from "@/lib/background";
import { recordTelegramPoll } from "@/lib/polls/scheduler";
import { createTelegramApi } from "@/lib/telegram/api";
import { handleUpdate } from "@/lib/telegram/handler";
import { createServerTelegramMembers } from "@/lib/telegram/members";
import { secretMatches } from "@/lib/telegram/secret";
import { createServerTelegramStore } from "@/lib/telegram/store";
import type { TgUpdate } from "@/lib/telegram/types";

export const dynamic = "force-dynamic";

/**
 * Telegram webhook for @campusloopbot. Registered by scripts/telegram-set-webhook.ts
 * with a secret token that Telegram echoes in X-Telegram-Bot-Api-Secret-Token.
 * Answers 200 at once and does the work in the background (logic in src/lib/telegram).
 */
export async function POST(req: NextRequest) {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!secret || !token) return NextResponse.json({ ok: false }, { status: 503 });
  if (!secretMatches(req.headers.get("x-telegram-bot-api-secret-token"), secret)) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }

  const update = (await req.json().catch(() => null)) as TgUpdate | null;
  if (update && typeof update.update_id === "number") {
    const api = createTelegramApi(token, { dryRun: process.env.TELEGRAM_DRY_RUN === "1" });
    const deps = {
      api,
      store: createServerTelegramStore(),
      members: createServerTelegramMembers(api),
      onPoll: recordTelegramPoll,
      buddy: buddyReplyForTelegram,
    };
    runInBackground(handleUpdate(update, deps), "telegram webhook");
  }
  // Malformed bodies still get 200 so Telegram does not retry them forever.
  return NextResponse.json({ ok: true });
}

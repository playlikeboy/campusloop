/**
 * Points @campusloopbot at the production webhook, then prints getWebhookInfo.
 * Run only after /api/telegram/webhook is deployed:
 *
 *   bun run scripts/telegram-set-webhook.ts
 *
 * Reads TELEGRAM_BOT_TOKEN and TELEGRAM_WEBHOOK_SECRET from .env / .env.local.
 * Pass --info to only print the current webhook state.
 */
import { loadLocalEnv } from "../src/server/platform/load-env";

loadLocalEnv();

const WEBHOOK_URL = "https://campusloop.space/api/telegram/webhook";
const ALLOWED_UPDATES = [
  "message",
  "edited_message",
  "chat_member",
  "my_chat_member",
  "message_reaction",
  "message_reaction_count",
  "callback_query",
  "poll",
];

const token = process.env.TELEGRAM_BOT_TOKEN;
const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
if (!token || !secret) {
  console.error("TELEGRAM_BOT_TOKEN and TELEGRAM_WEBHOOK_SECRET must be set.");
  process.exit(1);
}

async function call(method: string, params: Record<string, unknown> = {}) {
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
  });
  return (await res.json()) as { ok: boolean; result?: unknown; description?: string };
}

if (!process.argv.includes("--info")) {
  const set = await call("setWebhook", {
    url: WEBHOOK_URL,
    secret_token: secret,
    allowed_updates: ALLOWED_UPDATES,
    drop_pending_updates: true,
  });
  console.log("setWebhook:", set.ok ? "ok" : `failed: ${set.description}`);
  if (!set.ok) process.exit(1);
}

const info = await call("getWebhookInfo");
console.log("getWebhookInfo:", JSON.stringify(info.result, null, 2));

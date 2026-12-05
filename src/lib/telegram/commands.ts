/** Pure parsing for bot commands and /start payloads. */

import { cleanInviteCode } from "@/lib/referrals/invite";
import { TELEGRAM_BOT_USERNAME } from "./config";
import { isWellFormedToken, LINK_START_PREFIX } from "./tokens";

export interface ParsedCommand {
  /** Lower-case command without the slash, e.g. "start". */
  command: string;
  /** Everything after the command, trimmed. */
  args: string;
}

/**
 * Reads `/cmd`, `/cmd args` and `/cmd@campusloopbot args`. Returns null for
 * plain text and for commands addressed to another bot.
 */
export function parseCommand(text: string | undefined, botUsername = TELEGRAM_BOT_USERNAME): ParsedCommand | null {
  if (!text) return null;
  const match = /^\/([a-zA-Z0-9_]{1,32})(?:@([a-zA-Z0-9_]{3,64}))?(?:\s+([\s\S]*))?$/.exec(text.trim());
  if (!match) return null;
  const [, command, target, args] = match;
  if (target && target.toLowerCase() !== botUsername.toLowerCase()) return null;
  return { command: command.toLowerCase(), args: (args ?? "").trim() };
}

export type StartPayload =
  | { kind: "none" }
  | { kind: "group" }
  | { kind: "connect" }
  | { kind: "ref"; username: string }
  | { kind: "link"; token: string };

/** `/start group` and `/start ref_<username>` deep links (t.me/campusloopbot?start=...). */
export function parseStartPayload(args: string): StartPayload {
  const payload = args.trim().split(/\s+/)[0] ?? "";
  if (!payload) return { kind: "none" };
  if (payload.toLowerCase() === "group") return { kind: "group" };
  if (payload.toLowerCase() === "connect") return { kind: "connect" };
  if (payload.startsWith(LINK_START_PREFIX)) {
    const token = payload.slice(LINK_START_PREFIX.length);
    if (isWellFormedToken(token)) return { kind: "link", token };
    return { kind: "none" };
  }
  if (payload.toLowerCase().startsWith("ref_")) {
    const username = cleanInviteCode(payload.slice(4));
    if (username) return { kind: "ref", username };
  }
  return { kind: "none" };
}

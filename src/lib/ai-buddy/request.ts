/**
 * Builds the per-request user message for Loopy and parses the model's JSON
 * answer. Pure functions only.
 *
 *   MODE <mode>
 *   CONTEXT <json>
 *   <POST|USER>: <text>
 *
 * Free OpenRouter models may log prompts, so CONTEXT carries only first name,
 * college, branch, public post text, public usernames and feature links.
 * Never emails, phone numbers, dates of birth or anything private.
 */
import { MORE_GROUP, NAV_GROUPS, ROUTES } from "@/constants/navigation";

export const SITE = "https://campusloop.space";

export type BuddyMode = "welcome_dm" | "post_comment" | "chat_reply" | "telegram_reply" | "persona_post" | "thread_reply";

export type Feature = { name: string; url: string; about?: string };

/** Loopy never points people to dating or crush flows. */
const NEVER_SUGGEST = new Set<string>([ROUTES.crush, ROUTES.match]);

const HOW_TO: Feature[] = [
  { name: "Write a post", url: `${SITE}${ROUTES.newPost}`, about: "Tap + and pick who sees it: campus, state or India" },
  { name: "Verify as a student", url: `${SITE}/settings/verify`, about: "College email or GitHub Student Pack, gets the green tick" },
  { name: "Report or block someone", url: `${SITE}${ROUTES.safety}`, about: "Three dots on a post, comment or profile, then Report or Block" },
];

/** Real app features with full URLs, from src/constants/navigation.ts. */
export function buildFeatures(): Feature[] {
  const seen = new Set<string>();
  const list: Feature[] = [];
  for (const group of [...NAV_GROUPS, MORE_GROUP]) {
    for (const item of group.items) {
      if (item.external || NEVER_SUGGEST.has(item.href) || seen.has(item.href)) continue;
      seen.add(item.href);
      list.push({ name: item.label, url: `${SITE}${item.href}`, ...(item.desc ? { about: item.desc } : {}) });
    }
  }
  return [...list, ...HOW_TO];
}

export type BuddyContext = {
  first_name?: string;
  college?: string | null;
  branch?: string | null;
  interests?: string[];
  topic?: string;
  features: Feature[];
  college_activity?: { people_posted_today?: number; people_posted_this_week?: number };
  events?: { title: string; when: string; url: string }[];
  communities?: { name: string; url: string; members?: number }[];
  people?: { username: string; name: string; why: string; url: string }[];
  history?: { from: "user" | "loopy"; text: string }[];
  /** persona_post / thread_reply extras. Public content only. */
  opportunity?: { title: string; type: string; when: string; deadline?: string | null; url: string; organiser?: string };
  event?: { title: string; type: string; when: string; venue?: string | null; url: string; organiser?: string };
  thread?: { post: string; by: string; by_is_ai: boolean };
  reply_to?: { text: string; by: string; is_ai: boolean };
  today?: string;
};

export function firstName(displayName: string | null | undefined): string | undefined {
  const name = (displayName ?? "").trim().split(/\s+/)[0];
  return name ? name.slice(0, 40) : undefined;
}

/** Remove contact details from text that is about to leave CampusLoop. */
export function scrubPrivate(text: string): string {
  return (text || "")
    .replace(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi, "[email]")
    .replace(/(?:\+?91[-.\s]?)?\b[6-9](?:[-.\s]?\d){9}\b/g, "[phone]");
}

export function buildUserMessage(mode: BuddyMode, context: BuddyContext, text: string): string {
  const speaker = mode === "post_comment" ? "POST" : "USER";
  const safeContext: BuddyContext = {
    ...context,
    history: context.history?.map((h) => ({ from: h.from, text: scrubPrivate(h.text).slice(0, 500) })),
  };
  return `MODE ${mode}\nCONTEXT ${JSON.stringify(safeContext)}\n${speaker}: ${scrubPrivate(text).slice(0, 2000)}`;
}

export type BuddyAnswer = { reply: string; skip: boolean; flag: "safety" | "report" | null };

/**
 * Strict parse of `{"reply": string, "skip": boolean, "flag": null|"safety"|"report"}`.
 * Tolerates a ```json fence or text around one object; returns null on anything
 * else (empty, truncated, wrong types), which the caller treats as a retry.
 */
export function parseAnswer(
  raw: string | null | undefined,
  { allowPlainText = false }: { allowPlainText?: boolean } = {}
): BuddyAnswer | null {
  if (!raw) return null;
  let s = raw.trim();
  const fence = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) s = fence[1].trim();
  // Some models ignore the JSON format. Where allowed, their whole text is the
  // reply (still validated by the caller). Anything that starts like JSON but
  // does not parse is truncated output and is rejected.
  const plain = (): BuddyAnswer | null =>
    allowPlainText && s && !s.startsWith("{") && !s.includes('"reply"') ? { reply: s, skip: false, flag: null } : null;
  const start = s.indexOf("{");
  const end = s.lastIndexOf("}");
  if (start < 0 || end <= start) return plain();
  let obj: unknown;
  try {
    obj = JSON.parse(s.slice(start, end + 1));
  } catch {
    return plain();
  }
  if (!obj || typeof obj !== "object") return null;
  const o = obj as Record<string, unknown>;
  if (typeof o.reply !== "string") return null;
  const skip = o.skip === true;
  if (o.skip !== undefined && typeof o.skip !== "boolean") return null;
  const flag = o.flag === "safety" || o.flag === "report" ? o.flag : null;
  if (o.flag !== undefined && o.flag !== null && flag === null) return null;
  if (!skip && !o.reply.trim()) return null;
  return { reply: skip ? "" : o.reply.trim(), skip, flag };
}

/**
 * One-tap reply suggestions, like LinkedIn's: read what kind of post this is
 * and offer short replies that fit. Pure and deterministic, so the same post
 * always shows the same chips.
 *
 * Only posts with a clear kind get suggestions; ordinary posts get none, so
 * the chips stay a nudge rather than noise.
 */

export type ReplyKind = "welcome" | "applause" | "celebrate" | "birthday" | "help" | "question";

export type ReplySuggestions = { kind: ReplyKind; replies: string[] };

type PostLike = {
  body?: string | null;
  title?: string | null;
  type?: string | null;
  isAnonymous?: boolean | null;
  author?: { username?: string | null } | null;
};

const WELCOME_TAG = /#NewOnCampusLoop\b/i;
/** On @campusloop's invite applause and weekly connector posts (src/lib/invite-loop). */
const CONNECTOR_TAG = /#CampusLoopConnector\b/i;
const CELEBRATE =
  /\b(got (placed|selected|an? (offer|internship))|placed at|selected (for|at|in)|cleared|cracked|won|winner|first prize|rank \d+|air \d+|accepted (to|at|into)|admit|offer letter|finally (did|got)|promoted|published)\b/i;
const BIRTHDAY = /\b(birthday|bday)\b/i;
const HELP = /\b(help|need|anyone (know|have)|can someone|looking for|suggest|recommend|stuck|doubt)\b/i;

function firstMention(text: string): string | null {
  const m = /(?:^|[^a-zA-Z0-9_.@])@([a-zA-Z0-9_]+)/.exec(text);
  return m ? m[1] : null;
}

export function detectReplyKind(post: PostLike): ReplyKind | null {
  const text = `${post.title ?? ""}\n${post.body ?? ""}`;
  if (!text.trim()) return null;
  if (post.author?.username === "campusloop" && WELCOME_TAG.test(text)) return "welcome";
  if (post.author?.username === "campusloop" && CONNECTOR_TAG.test(text)) return "applause";
  // Confessions get no suggestions: a canned reply there reads as mockery.
  if (post.type === "CONFESSION") return null;
  if (BIRTHDAY.test(text)) return "birthday";
  if (CELEBRATE.test(text)) return "celebrate";
  if (text.includes("?") && HELP.test(text)) return "help";
  if (text.trim().endsWith("?")) return "question";
  return null;
}

export function suggestReplies(post: PostLike): ReplySuggestions | null {
  const kind = detectReplyKind(post);
  if (!kind) return null;
  const text = post.body ?? "";
  switch (kind) {
    case "welcome": {
      const who = firstMention(text);
      const at = who ? ` @${who}` : "";
      return {
        kind,
        replies: [`Welcome${at}! 👋`, `Welcome to the loop${at} 🎉`, `Hey${at}, glad you're here 💜`],
      };
    }
    case "applause":
      return { kind, replies: ["Legend 👏", "Thanks for bringing them 🙌", "Welcome to both of you 💜"] };
    case "birthday":
      return { kind, replies: ["Happy birthday! 🎂", "Have the best day 🎉", "Many happy returns! 🥳"] };
    case "celebrate":
      return { kind, replies: ["Congratulations! 🎉", "Well deserved 👏", "So happy for you! 🙌"] };
    case "help":
      return { kind, replies: ["Following, I'd like to know too 👀", "Good question 🤔", "Bumping this ⬆️"] };
    case "question":
      return { kind, replies: ["Good question 🤔", "Following 👀", "Same question here"] };
  }
}

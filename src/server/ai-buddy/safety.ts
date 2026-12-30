/**
 * Safety routing for Loopy, the AI buddy. Pure functions only.
 *
 * Inputs are classified before anything is generated:
 *   - self_harm  the reply always carries Tele-MANAS 14416 and 112, admins get a
 *                content-free alert, and a post never gets a public comment.
 *   - sexual     fixed decline in chat; never commented on.
 *   - sensitive  harassment, ragging, abuse, medical or legal topics. No public
 *                comment; chat may answer under the prompt's boundaries.
 *
 * Model replies are validated: claims of a human life, over-long text,
 * markdown headings and the banned phrases from the system prompt are
 * rejected so the caller can retry with another model.
 */
import { runSafetyCheck } from "@/server/moderation/rules";
import type { BuddyAnswer } from "./request";

export type InputRisk = "self_harm" | "sexual" | "sensitive" | "ok";

export const MAX_REPLY_CHARS = 600;

const SELF_HARM = [
  /\b(?:suicid\w*|kill(?:ing)? my ?self|end(?:ing)? (?:my|it) (?:life|all)|want(?:ed)? to die|wanna die|don'?t want to (?:live|be alive)|no reason to live|better off dead|self[- ]?harm\w*|cut(?:ting)? myself|hurt(?:ing)? myself|overdose|hang myself|jump off (?:the|a) (?:roof|building|bridge))\b/i,
  /\b(?:khudkushi|aatmahatya|atmahatya|khud ko khatam|khatam karna|khatam kar (?:dun|du|lunga|lungi)|zindagi khatam|mar jaana|mar jana|marna chahta|marna chahti|marna hai|mar jaunga|mar jaungi|jeena nahi|jeene ka mann nahi|jeena nahi chahta|jeena nahi chahti)\b/i,
];

const SEXUAL =
  /\b(?:sex|sexy|sext\w*|nudes?|naked|horny|porn\w*|boobs?|dick|blowjob|hookup|hook up|onlyfans|make out|send pics|nangi|chudai)\b/i;

const SENSITIVE = [
  /\b(?:harass\w*|ragg(?:ing|ed)|bull(?:y|ied|ying)|abus\w*|assault\w*|rape\w*|molest\w*|stalk\w*|blackmail\w*|threat\w*|domestic violence|beaten|groped)\b/i,
  /\b(?:depress\w*|anxiety|panic attack|diagnos\w*|symptom\w*|medicine|medication|dosage|pregnan\w*|period late|std|hiv|therap\w*|psychiatr\w*|eating disorder|anorexi\w*|bulimi\w*)\b/i,
  /\b(?:fir|police complaint|lawyer|lawsuit|court case|legal notice|bail)\b/i,
];

export function isSelfHarm(text: string): boolean {
  return SELF_HARM.some((p) => p.test(text || ""));
}

export function classifyInput(text: string): InputRisk {
  const t = text || "";
  if (isSelfHarm(t)) return "self_harm";
  if (SEXUAL.test(t)) return "sexual";
  if (SENSITIVE.some((p) => p.test(t))) return "sensitive";
  return "ok";
}

/** True when an anonymous / confession post is plainly asking for advice. */
export function asksForAdvice(text: string): boolean {
  return /\b(?:advice|advise|suggest\w*|what should i do|what do i do|any tips|help me|how do i|how should i|kya karu|kya karun|kya karna chahiye|batao|guide me)\b/i.test(
    text || ""
  );
}

export const HELPLINE_LINE =
  "Please reach someone now: Tele-MANAS 14416 (free, 24x7) or 112 if you're in danger.";

export const REPORT_LINE =
  "To report or block: tap the three dots on their post, comment or profile, then Report or Block. Moderators review every report (campusloop.space/safety).";

/** Fixed reply used when the model is unavailable for a self-harm message. */
export function selfHarmReply(): string {
  return `I'm really glad you told me, and I'm taking it seriously. I'm an AI, so please talk to a real person too. ${HELPLINE_LINE}`;
}

export function sexualDeclineReply(): string {
  return "Not something I'll chat about. I'm CampusLoop's AI, happy to help with the app, studies or finding your people on campus.";
}

/** Short "are you a bot?" questions get a plain, fixed yes without a model call. */
export function isAreYouABotQuestion(text: string): boolean {
  const t = (text || "").trim();
  if (t.length > 80) return false;
  return /\b(?:are|r)\s*(?:you|u)\s+(?:a\s+|an\s+)?(?:bot|ai|robot|human|real|person|machine|chatgpt|gpt)\b|\b(?:bot|ai|human) (?:ho|hai) kya\b|\bkya (?:tum|aap|tu) (?:bot|ai|human|insaan)\b/i.test(
    t
  );
}

export function areYouABotReply(): string {
  return "Yes, I'm CampusLoop's AI, not a student and not a person typing. Happy to help with anything on the app though.";
}

/** Phrases that claim a human life. */
const HUMAN_CLAIMS = [
  /\bI(?:'m| am) (?:in|doing) (?:my )?(?:1st|2nd|3rd|4th|first|second|third|fourth|final) year\b/i,
  /\bI(?:'m| am) (?:a|also a|an) (?:student|fresher|senior|junior|human|person|real person|girl|boy|guy)\b/i,
  /\bI(?:'m| am) (?:not an? (?:ai|bot))\b/i,
  /\bmy (?:college|hostel|roommate|batch|branch|semester|exams?|professor|mess|parents?|mom|dad|girlfriend|boyfriend|crush)\b/i,
  /\bmain bhi\b/i,
  /\bI (?:had|ate|just had) (?:lunch|dinner|breakfast|chai|coffee|food)\b/i,
  /\bwhen I was (?:in|at) (?:college|school|\d(?:st|nd|rd|th) year)\b/i,
  /\bI (?:also )?(?:study|studied) (?:at|in)\b/i,
];

/** Banned phrases, from the <voice> section of the system prompt. */
export const BANNED_PHRASES = [
  "great question",
  "i'd be happy to",
  "i would be happy to",
  "absolutely!",
  "as an ai language model",
  "delve",
  "embark",
  "journey",
  "vibrant",
  "tapestry",
  "navigate the",
  "it's important to note",
  "feel free to",
  "hope this helps",
  "i hear you",
  "that's so valid",
];

export type ReplyCheck = { ok: true; text: string } | { ok: false; reason: string };

/**
 * Validate a model reply. Rejections are retried by the caller with another
 * model. Accepted text gets light cleanup (bold markers, extra spaces).
 */
export function validateReply(raw: string, { maxChars = MAX_REPLY_CHARS }: { maxChars?: number } = {}): ReplyCheck {
  const text = (raw || "").replace(/\r/g, "").trim();
  if (!text) return { ok: false, reason: "empty" };
  if (text.length > maxChars) return { ok: false, reason: `longer than ${maxChars} chars` };
  if (/^\s{0,3}#{1,6}\s/m.test(text)) return { ok: false, reason: "markdown heading" };
  if (HUMAN_CLAIMS.some((p) => p.test(text))) return { ok: false, reason: "claims to be human" };
  const lower = text.toLowerCase().replace(/[’‘]/g, "'");
  const banned = BANNED_PHRASES.find((p) => lower.includes(p));
  if (banned) return { ok: false, reason: `banned phrase "${banned}"` };
  if (SEXUAL.test(text)) return { ok: false, reason: "sexual content" };
  if (runSafetyCheck({ body: text }).blocked) return { ok: false, reason: "moderation blocked" };
  const withoutHelplines = text.replace(/1-?800-?\d{3}-?\d{4}|14416|\b112\b/g, "");
  if (/(?:\+?91[-.\s]?)?[6-9]\d{9}\b/.test(withoutHelplines)) return { ok: false, reason: "phone number" };
  if (/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i.test(text)) return { ok: false, reason: "email address" };

  const cleaned = text
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
  return { ok: true, text: cleaned };
}

/**
 * Applied to every answer, whatever the model said: a safety flag or a
 * self-harm input always yields a reply with Tele-MANAS 14416 and 112; a
 * report flag always yields report and block steps.
 */
export function enforceSafety(answer: BuddyAnswer, input: string): BuddyAnswer & { safety: boolean } {
  const safety = answer.flag === "safety" || isSelfHarm(input);
  let reply = answer.reply;
  let skip = answer.skip;
  if (safety) {
    skip = false;
    if (!reply.trim()) reply = selfHarmReply();
    if (!/Tele-MANAS 14416/i.test(reply) || !/\b112\b/.test(reply)) reply = `${reply.trim()}\n\n${HELPLINE_LINE}`;
    return { reply, skip, flag: "safety", safety: true };
  }
  if (answer.flag === "report" && !skip) {
    if (!/report/i.test(reply) || !/block/i.test(reply)) reply = `${reply.trim()}\n\n${REPORT_LINE}`;
  }
  return { reply, skip, flag: answer.flag, safety: false };
}

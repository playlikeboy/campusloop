import type { InferSelectModel } from "drizzle-orm";

import type { posts } from "@/server/db/schema";

type ContentStatus = InferSelectModel<typeof posts>["status"];

type SafetyDecision = {
  status: ContentStatus;
  riskScore: number;
  blocked: boolean;
  messages: string[];
};

/** Someone a threat can be aimed at. Without a target, "shoot your shot" and "heart attack" are just words. */
const TARGET = String.raw`(?:you|u|him|her|them|someone|somebody|everyone|everybody|(?:that|this|the)\s+(?:guy|girl|boy|kid|prof|professor|teacher|warden|guard|hod|dean|principal|senior|junior))`;
const PLACE = String.raw`(?:the|this|our|your|my)\s+(?:college|campus|school|university|hostel|dorm|building|library|classroom|exam\s+hall|fest)`;
const INTENT = String.raw`\b(?:i|we)(?:['’]?ll|\s+will|(?:['’]?m|\s+am|['’]re|\s+are)?\s+(?:going\s+to|gonna)|\s+(?:want\s+to|wanna))`;
/** "I'll shoot you a message" is not a threat. */
const NOT_A_FAVOUR = String.raw`(?!\s+(?:a|an|the|some|my)\b)`;

const THREAT = new RegExp(
  [
    `${INTENT}\\s+(?:kill|murder|stab|shoot|attack|hurt)\\s+${TARGET}\\b${NOT_A_FAVOUR}`,
    String.raw`\b(?:kill|murder|stab)\s+(?:him|her|them)\b`,
    `\\bbeat\\s+(?:${TARGET}\\s+up|up\\s+${TARGET})\\b`,
    `\\b(?:bomb|blow\\s+up|shoot\\s+up|burn\\s+down|attack|set\\s+fire\\s+to)\\s+(?:${PLACE}|${TARGET})\\b`,
    String.raw`\b(?:planted|there\s+is|there['’]s)\s+a\s+bomb\b`,
    String.raw`\bset\s+(?:him|her|them)\s+on\s+fire\b`,
  ].join("|"),
  "i"
);

/** Another person's contact details or private media. Words like "leak" or "expose" alone say nothing. */
const EXPOSES_SOMEONE = new RegExp(
  [
    String.raw`\bdoxx?(?:ed|ing)?\b`,
    String.raw`\b(?:his|her|their)\s+(?:(?:phone|mobile|whatsapp|contact|room|roll)\s+)?(?:number|no\.?)\s*(?:is|:|=|-)?\s*\+?\d`,
    String.raw`\b(?:his|her|their)\s+(?:home\s+)?address\s+is\b`,
    String.raw`\b(?:call|text|message|whatsapp|spam)\s+(?:him|her)\s+(?:on|at)\s*\+?\d`,
    String.raw`\b(?:leak|leaked|leaking)\s+(?:his|her|their)\s+(?:nudes?|photos?|pics?|videos?|chats?|number|address)\b`,
  ].join("|"),
  "i"
);

/**
 * `risk` only sorts the review queue. A post goes live unless a check says
 * `hold` (it exposes another person) or `block` (a threat or severe abuse):
 * people who write something ordinary must see it published at once.
 */
const checks = [
  {
    name: "phone number",
    risk: 35,
    message: "Remove phone numbers before posting.",
    pattern: /(?:\+?91[-.\s]?)?[6-9]\d{9}\b/,
  },
  {
    name: "email address",
    risk: 30,
    message: "Remove email addresses before posting.",
    pattern: /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i,
  },
  {
    name: "address",
    risk: 35,
    message: "Avoid sharing exact addresses, rooms, hostels, or private locations.",
    pattern: /\b(?:room|flat|house|hostel|block|wing|sector|street|lane|near)\s+[a-z0-9-]{1,20}\b/i,
  },
  {
    name: "doxxing",
    risk: 70,
    message: "Posts that share someone else's contact details or private photos need review.",
    pattern: EXPOSES_SOMEONE,
    hold: true,
  },
  {
    name: "threat",
    risk: 90,
    message: "Threats or calls for violence are not allowed.",
    pattern: THREAT,
    block: true,
  },
  {
    name: "severe abuse",
    risk: 80,
    message: "Severe abuse or targeted harassment is not allowed.",
    pattern: /\b(?:kill yourself|kys|go die|ruin their life)\b/i,
    block: true,
  },
] as const;

export function runSafetyCheck(input: { title?: string | null; body: string }): SafetyDecision {
  const content = `${input.title ?? ""}\n${input.body}`.trim();
  const messages = new Set<string>();
  let riskScore = 0;
  let blocked = false;
  let held = false;

  for (const check of checks) {
    if (check.pattern.test(content)) {
      riskScore += check.risk;
      messages.add(check.message);
      blocked = blocked || Boolean("block" in check && check.block);
      held = held || Boolean("hold" in check && check.hold);
    }
  }

  const repeatedInsults = content.match(/\b(?:idiot|loser|trash|creep|fraud)\b/gi)?.length ?? 0;
  if (repeatedInsults >= 3) {
    riskScore += 25;
    messages.add("This looks like targeted abuse. Rewrite it to criticize behavior without harassment.");
  }

  if (blocked) {
    return {
      status: "PENDING_REVIEW",
      riskScore: Math.min(riskScore, 100),
      blocked: true,
      messages: Array.from(messages),
    };
  }

  return {
    status: held ? "PENDING_REVIEW" : "PUBLISHED",
    riskScore: Math.min(riskScore, 100),
    blocked: false,
    messages: Array.from(messages),
  };
}

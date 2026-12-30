import { ANONYMITY_STATEMENT, COMPLIANCE_LINE } from "@/constants/landing";

/**
 * Landing copy. Plain words, short lines, and only things the product does today.
 * CampusLoop is a social app first: courses and notes get one mention, not the headline.
 * Live counts come from getPublicStats() and are never written here.
 */

/** Page title and description, shared by the metadata and the structured data. */
export const LANDING_SEO = {
  title: "CampusLoop: the social app for college students",
  description:
    "Post, confess, vote, make plans and chat with students from your own college and campuses around the world. Free to join with any email.",
  /** What people do here, for the WebApplication structured data. */
  features: [
    "Campus feed and polls",
    "Anonymous confessions",
    "Direct messages and group chats",
    "Clubs and communities",
    "Events with reminders",
    "Meme War, DP Battle and a daily quiz",
    "Campus Match for verified students aged 18 and over",
    "Notes, past papers and courses",
  ],
} as const;

export const HERO = {
  title: "Where college hangs out",
  lead: "CampusLoop is the social app for college students. Post, confess, vote, make plans and chat, with your own college and everyone else's.",
  cta: "Join free",
  look: "Look around first",
  pileNote: "These are examples. Vote in the poll, or drag the stickers around.",
} as const;

/** The safety promise, one fact per line. Wording matches what the product does today. */
export const SAFETY_POINTS: ReadonlyArray<readonly [string, string]> = [
  [
    "Real students get the badge",
    "Anyone can join. Verify with a college email or the GitHub Student Pack and you get a verified badge, so everyone knows you actually study there.",
  ],
  ["No name on anonymous posts", "Anonymous posts never show your name to anyone."],
  [
    "Five reports hide a post",
    "Every post has a report button. When five people use it, the post is hidden until a person checks it.",
  ],
];

export const SAFETY_COMPLIANCE = COMPLIANCE_LINE;

export const FAQS: ReadonlyArray<readonly [string, string]> = [
  [
    "What is CampusLoop?",
    "A social app for college students. Every college has its own space with a feed, confessions, polls, clubs, events and chat, and you can also see what students at other colleges are posting.",
  ],
  [
    "Who can join?",
    "Anyone. Sign up with any email, pick your college and you're in: post, comment, vote and chat. Verify with your college email or the GitHub Student Developer Pack to get the verified badge and unlock things like anonymous posts and Campus Match.",
  ],
  ["Can anyone see who wrote an anonymous post?", ANONYMITY_STATEMENT],
  ["Is it free?", "Yes. Joining, posting and chatting are free."],
  [
    "Can I look around without an account?",
    "Yes. The feed, confessions, clubs and events are open to read. You need an account to post, vote and chat.",
  ],
  [
    "Who can use Campus Match?",
    "Only verified students aged 18 or over. You only see that someone liked you when you like them back.",
  ],
  [
    "Is there anything for exams?",
    "Yes. Students share notes and past papers by branch, and there are full video courses. All of it is free.",
  ],
  [
    "My college isn't listed. What now?",
    "Search for it on this page. Not there? Send a request and we'll look at adding it.",
  ],
];

import { ANONYMITY_STATEMENT, COMPLIANCE_LINE } from "@/constants/landing";

/**
 * Landing copy. Plain words, short lines, and only things the product does today.
 * Live counts come from getPublicStats() and are never written here.
 */

export const HERO = {
  /** The headline is set in two lines; the second sits on a white sticker. */
  titleLead: "Free courses.",
  titleSticker: "And your campus.",
  lead: "Full video courses, notes and past papers for your semester. Plus a feed with people from your own college. Free with any email.",
  cta: "Start a free course",
  join: "Join free",
} as const;

/** What lives on CampusLoop, as the running tape under the hero. Each word is a real section. */
export const TAPE_WORDS = [
  { label: "Free courses", href: "/courses" },
  { label: "Notes", href: "/academics" },
  { label: "Past papers", href: "/academics" },
  { label: "Events", href: "/events" },
  { label: "Clubs", href: "/communities" },
  { label: "Confessions", href: "/confessions" },
  { label: "Polls", href: "/feeds" },
] as const;

/** The safety promise, one fact per line. Wording matches what the product does today. */
export const SAFETY_POINTS: ReadonlyArray<readonly [string, string]> = [
  [
    "Real students get the badge",
    "Anyone can join. Verify with a college email or the GitHub Student Pack and you get a verified badge, so everyone knows you actually study there.",
  ],
  ["No name on anonymous posts", "Anonymous posts never show your name to anyone."],
  [
    "Three reports hide a post",
    "Every post has a report button, and three reports hide it until a person checks it, within 24 hours.",
  ],
];

export const SAFETY_COMPLIANCE = COMPLIANCE_LINE;

export const FAQS: ReadonlyArray<readonly [string, string]> = [
  [
    "Who can join?",
    "Anyone. Sign up with any email, pick your college and you're in: post, comment, vote and chat. Verify with your college email or the GitHub Student Developer Pack to get the verified badge and unlock things like anonymous posts and Campus Match.",
  ],
  ["Can anyone see who wrote an anonymous post?", ANONYMITY_STATEMENT],
  ["Is it free?", "Yes. Joining is free, and notes, past papers and courses are free to open too. No cap."],
  [
    "Do I need an account to watch a course?",
    "Not to start. The first lectures play right away. An account saves your place and your notes, and opens the rest.",
  ],
  [
    "Do courses give a certificate?",
    "Yes. Watch the course to the end and you get a CampusLoop certificate with a link you can add to LinkedIn. CampusLoop issues it, not the university or the creator.",
  ],
  [
    "Who can use Campus Match?",
    "Only verified students aged 18 or over. You only see that someone liked you when you like them back.",
  ],
  [
    "My college isn't listed. What now?",
    "Search for it on this page. Not there? Send a request and we'll look at adding it.",
  ],
];

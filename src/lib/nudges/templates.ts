/**
 * Nudge template library: the push and email copy the autopilot and Admin ->
 * Nudges send. Pure data plus small predicates; no database imports, so the
 * admin client and the tests can use it.
 *
 * Copy rules (owner's brief):
 * - Cheeky, short, Indian college voice. Hinglish sparingly. Emoji is fine.
 * - Never manipulative: no guilt, no mental-health guilt, no body or
 *   appearance jokes, nothing sexual, no fake urgency or scarcity.
 * - Never fake activity. Every number comes from a real query. A variant that
 *   uses a number is ineligible when that number is 0 or missing (see
 *   variantEligible in ./engine.ts), so "0 new posts" can never go out.
 *
 * Variables: {{first_name}} and {{college}} come from the profile (with an
 * inline fallback: {{first_name|friend}}). The rest are counts or labels
 * filled from real data: see NUMERIC_VARS and TEXT_VARS.
 */

import { COURSE_BACK_TEMPLATE_KEYS, COURSE_BACK_TEMPLATES, STUDY_PLAN_TEMPLATE } from "./course-templates";

export const NUMERIC_VARS = [
  "days_away",
  "new_posts",
  "new_confessions",
  "posters",
  "streak",
  "unread",
  "notifications",
  "challenges_left",
  "season_days_left",
  "asks",
  "crushes",
  "events_week",
  "events_today",
  "new_members",
  "birthdays_today",
  "posts_week",
  "lecture_num",
  "lecture_min",
  "course_idle_days",
  "replies",
  "classmates_new",
  "qa_answers",
] as const;
export type NumericVar = (typeof NUMERIC_VARS)[number];

export const TEXT_VARS = ["first_name", "college", "season", "course", "lecture_title", "qa_course"] as const;
export type TextVar = (typeof TEXT_VARS)[number];

export type NudgeVars = Partial<Record<NumericVar, number>> & Partial<Record<TextVar, string | null>>;

export type NudgeTrigger =
  | "inactive"
  | "streak"
  | "chats"
  | "campus"
  | "season"
  | "setup"
  | "weekend"
  | "birthday"
  | "ask"
  | "crush"
  | "events"
  | "new_member"
  | "course";

export type VariantId = "a" | "b" | "c";

export interface NudgeVariant {
  id: VariantId;
  title: string;
  body: string;
  /** Optional email subject for this variant; falls back to the template email subject. */
  emailSubject?: string;
}

export interface NudgeEmail {
  subject: string;
  preheader: string;
  heading: string;
  /** Markdown, as in Admin -> Emails (render.ts): paragraphs, **bold**, [link](/path), [[Pill]](/path). */
  body: string;
  buttonLabel: string;
}

/**
 * What a template needs to be true about the student before any copy is
 * considered. Numbers are checked again per variant.
 */
export type NudgeCondition =
  | "away_3_7"
  | "away_7_14"
  | "away_14_30"
  | "away_30_45"
  | "away_1_plus"
  | "streak_at_risk"
  | "unread_chats"
  | "season_almost_done"
  | "season_last_days"
  | "onboarding_unfinished"
  | "college_not_picked"
  | "not_verified"
  | "birthday_today"
  | "first_week"
  | "day1"
  | "day2"
  | "new_member_week"
  | "course_idle"
  | "none";

export interface NudgeTemplate {
  key: string;
  name: string;
  trigger: NudgeTrigger;
  description: string;
  /** Higher wins when several templates fit the same student. */
  priority: number;
  /** In-app destination (site-relative). */
  url: string;
  condition: NudgeCondition;
  /** A "missed you" type: never within 20h of the student's last visit. */
  missedYou: boolean;
  /** The member asked for it: never sent by the autopilot or an admin, and exempt from caps and repeats. */
  requested?: boolean;
  /** IST send window in minutes from midnight, [start, end). */
  window: [number, number];
  /** IST weekdays (0 = Sunday) the template may go out on. All days when absent. */
  days?: number[];
  /** Variables that must be > 0 for the template at all (on top of what the copy uses). */
  requires?: NumericVar[];
  /** Inclusive lower bounds on counts (e.g. streak >= 7). */
  minCounts?: Partial<Record<NumericVar, number>>;
  /** Exclusive upper bounds on counts (e.g. streak < 7). */
  maxCounts?: Partial<Record<NumericVar, number>>;
  variants: NudgeVariant[];
  /** Only templates with an email can go out by email. */
  email?: NudgeEmail;
}

const H = (h: number, m = 0) => h * 60 + m;

/** Daytime window most templates use: after class mornings, before dinner ends. */
const DAY: [number, number] = [H(10), H(21)];

export const NUDGE_TEMPLATES: NudgeTemplate[] = [
  // ─── Inactivity, escalating ─────────────────────────────────────────────
  {
    key: "inactive_3d",
    name: "Away 3 days",
    trigger: "inactive",
    description: "Seen 3 to 6 days ago. Light and playful.",
    priority: 40,
    url: "/feeds?scope=CAMPUS",
    condition: "away_3_7",
    missedYou: true,
    window: DAY,
    requires: ["new_posts"],
    variants: [
      { id: "a", title: "Psst {{first_name|friend}} 👀", body: "{{new_posts}} new {{new_posts#post#posts}} at {{college}} since you left. Quick scroll?" },
      { id: "b", title: "Your campus kept talking", body: "{{new_posts}} {{new_posts#post#posts}} at {{college}} in {{days_away}} {{days_away#day#days}}. Catch up in 2 minutes." },
      { id: "c", title: "Arre, where did you go?", body: "{{college}} has been busy. Come see what's new." },
    ],
  },
  {
    key: "inactive_7d",
    name: "Away 7 days",
    trigger: "inactive",
    description: "Seen 7 to 13 days ago. Still friendly, slightly louder.",
    priority: 41,
    url: "/feeds?scope=CAMPUS",
    condition: "away_7_14",
    missedYou: true,
    window: DAY,
    variants: [
      { id: "a", title: "A whole week, {{first_name|friend}}? 🥲", body: "{{new_posts}} new {{new_posts#post#posts}} at {{college}}. We saved your seat." },
      { id: "b", title: "{{college}} misses you (a little)", body: "{{posters}} {{posters#person#people}} posted while you were away." },
      { id: "c", title: "7 days, no scroll. Respect.", body: "But {{college}} posted {{new_posts}} {{new_posts#time#times}}. Take a peek?" },
    ],
    email: {
      subject: "{{first_name|Hey}}, {{college}} kept going without you",
      preheader: "A quick look at what you missed this week.",
      heading: "It's been a week 👋",
      body: "Hey {{first_name|there}},\n\nWhile you were away, **{{new_posts}} new {{new_posts#post#posts}}** went up at {{college}}.\n\nNo pressure. When you have two minutes, the feed is right where you left it.",
      buttonLabel: "Open my campus feed",
    },
  },
  {
    key: "inactive_14d",
    name: "Away 14 days",
    trigger: "inactive",
    description: "Seen 14 to 29 days ago. Honest check-in.",
    priority: 42,
    url: "/feeds?scope=CAMPUS",
    condition: "away_14_30",
    missedYou: true,
    window: DAY,
    variants: [
      { id: "a", title: "Two weeks! Exams or vacation? 📚🏖️", body: "Either way, {{college}} has {{new_posts}} new {{new_posts#post#posts}} waiting." },
      { id: "b", title: "Still on CampusLoop, {{first_name|friend}}?", body: "{{posters}} {{posters#person#people}} from {{college}} posted since you left." },
      { id: "c", title: "Not trying to be clingy, but", body: "{{college}} posted {{new_posts}} {{new_posts#time#times}}. Just saying." },
    ],
    email: {
      subject: "Two weeks at {{college}}, in one email",
      preheader: "What people posted while you were away.",
      heading: "Long time, {{first_name|friend}}",
      body: "It's been a couple of weeks. Since then, **{{new_posts}} {{new_posts#post#posts}}** went up at {{college}} from **{{posters}} {{posters#person#people}}**.\n\nIf you're buried in exams, all the best. We'll be here.",
      buttonLabel: "See what's new",
    },
  },
  {
    key: "inactive_30d",
    name: "Away 30 days (last one)",
    trigger: "inactive",
    description: "Seen 30 to 44 days ago. The last nudge: after this the autopilot stops until they come back.",
    priority: 43,
    url: "/feeds",
    condition: "away_30_45",
    missedYou: true,
    window: [H(11), H(19)],
    variants: [
      { id: "a", title: "These reminders don't seem to work 😅", body: "So we'll stop for now. Your account stays right here, {{first_name|friend}}." },
      { id: "b", title: "Okay, we get the hint 🫡", body: "No more reminders from us. Drop by whenever you feel like it." },
      { id: "c", title: "Last ping, promise", body: "We'll go quiet now. {{college}} will be here when you're back." },
    ],
    email: {
      subject: "We'll stop the reminders for now",
      preheader: "Your account stays as it is.",
      heading: "These reminders don't seem to work",
      body: "Hey {{first_name|there}},\n\nWe've nudged you a few times and you've been busy. Fair enough, so we're pausing the reminders.\n\nYour profile, posts and chats stay exactly where they are. Come back whenever you like.",
      buttonLabel: "Open CampusLoop",
    },
  },

  // ─── Streak ───────────────────────────────────────────────────────────
  {
    key: "streak_at_risk",
    name: "Streak at risk",
    trigger: "streak",
    description: "Active yesterday, nothing yet today. Evening only (19:00 to 22:00 IST).",
    priority: 90,
    url: "/streaks",
    condition: "streak_at_risk",
    missedYou: false,
    window: [H(19), H(22)],
    requires: ["streak"],
    maxCounts: { streak: 7 },
    variants: [
      { id: "a", title: "Your {{streak}}-day streak ends at midnight 🔥", body: "One post, vote or comment keeps it alive." },
      { id: "b", title: "🔥 {{streak}} days. Don't let it go cold", body: "A single vote counts. 10 seconds, done." },
      { id: "c", title: "Streak check, {{first_name|friend}}", body: "{{streak}} days and counting. One small action before midnight?" },
    ],
  },
  {
    key: "streak_big",
    name: "Big streak at risk",
    trigger: "streak",
    description: "Same as streak at risk, for streaks of 7 days or more.",
    priority: 91,
    url: "/streaks",
    condition: "streak_at_risk",
    missedYou: false,
    window: [H(19), H(22)],
    requires: ["streak"],
    minCounts: { streak: 7 },
    variants: [
      { id: "a", title: "{{streak}} days?! Legend behaviour 🏆", body: "Keep it going tonight. One vote is enough." },
      { id: "b", title: "Your {{streak}}-day streak wants a snack", body: "Feed it one post or comment before midnight." },
    ],
  },

  // ─── Chats ────────────────────────────────────────────────────────────
  {
    key: "unread_chats",
    name: "Unread chats",
    trigger: "chats",
    description: "Messages waiting for 2+ hours that the student has not seen.",
    priority: 80,
    url: "/chat",
    condition: "unread_chats",
    missedYou: false,
    window: DAY,
    variants: [
      { id: "a", title: "{{unread}} unread {{unread#message#messages}} 💬", body: "Someone's waiting on a reply, {{first_name|friend}}." },
      { id: "b", title: "Your DMs are getting lonely", body: "{{unread}} {{unread#message#messages}} you haven't opened yet." },
      { id: "c", title: "Reply karo yaar 😄", body: "{{unread}} {{unread#message#messages}} in your inbox." },
    ],
  },

  // ─── Campus activity since last visit ─────────────────────────────────
  {
    key: "new_posts",
    name: "New posts at your college",
    trigger: "campus",
    description: "Posts at the student's college since their last visit (1+ day away).",
    priority: 30,
    url: "/feeds?scope=CAMPUS",
    condition: "away_1_plus",
    missedYou: true,
    window: [H(17), H(21)],
    variants: [
      { id: "a", title: "{{new_posts}} new {{new_posts#post#posts}} at {{college}}", body: "Posted since you were last here." },
      { id: "b", title: "{{posters}} {{posters#person#people}} from {{college}} posted", body: "While you were away. Have a look?" },
      { id: "c", title: "Fresh on your campus feed ✨", body: "{{new_posts}} {{new_posts#post#posts}} you haven't seen yet." },
    ],
  },
  {
    key: "new_confessions",
    name: "New confessions",
    trigger: "campus",
    description: "Confessions at the student's college since their last visit.",
    priority: 32,
    url: "/confessions?scope=CAMPUS",
    condition: "away_1_plus",
    missedYou: true,
    window: [H(18), H(21, 30)],
    variants: [
      { id: "a", title: "{{new_confessions}} new {{new_confessions#confession#confessions}} at {{college}} 🤫", body: "You know you want to read them." },
      { id: "b", title: "The confession wall has tea ☕", body: "{{new_confessions}} new {{new_confessions#one#ones}} since your last visit." },
    ],
  },
  {
    key: "unread_notifications",
    name: "Unread notifications",
    trigger: "campus",
    description: "Unread notifications piled up while away.",
    priority: 35,
    url: "/notifications",
    condition: "away_1_plus",
    missedYou: true,
    window: DAY,
    variants: [
      { id: "a", title: "{{notifications}} {{notifications#notification#notifications}} waiting 🔔", body: "Likes, replies and follows you haven't seen." },
      { id: "b", title: "People were busy with your stuff", body: "{{notifications}} unread {{notifications#notification#notifications}}, {{first_name|friend}}." },
    ],
  },
  {
    key: "new_members",
    name: "New people at your college",
    trigger: "campus",
    description: "Students from the same college who joined in the last 7 days.",
    priority: 25,
    url: "/explore",
    condition: "away_1_plus",
    missedYou: true,
    window: [H(12), H(20)],
    variants: [
      { id: "a", title: "{{new_members}} new {{new_members#face#faces}} from {{college}} 👋", body: "Joined CampusLoop this week. Say hi?" },
      { id: "b", title: "Your batch is growing", body: "{{new_members}} {{new_members#person#people}} from {{college}} joined this week." },
    ],
  },
  {
    key: "first_week",
    name: "First week check-in",
    trigger: "campus",
    description: "Joined 2 to 6 days ago and has not posted; their college has posts this week.",
    priority: 45,
    url: "/feeds?scope=CAMPUS",
    condition: "first_week",
    missedYou: true,
    window: [H(12), H(20)],
    variants: [
      { id: "a", title: "Settling in, {{first_name|friend}}?", body: "{{college}} posted {{posts_week}} {{posts_week#time#times}} this week. Jump in." },
      { id: "b", title: "First post jitters? 😄", body: "{{posts_week}} {{posts_week#post#posts}} at {{college}} this week. Yours could be next." },
    ],
  },

  // ─── New members, days 1 and 2 ─────────────────────────────────────────
  // Members 0 to 7 days old get these even while the main autopilot is off
  // (see NEW_MEMBER_TEMPLATE_KEYS and settings.ts). Each needs a real count
  // above 0; a member who is on the app right now (seen in the last 6 hours)
  // is left alone.
  {
    key: "day1_replies",
    name: "Day 1: someone replied",
    trigger: "new_member",
    description:
      "Joined 6 hours to 7 days ago. Real people replied, mentioned them, or commented on their welcome post since their last visit.",
    priority: 78,
    url: "/notifications",
    condition: "new_member_week",
    missedYou: false,
    window: [H(10), H(22)],
    requires: ["replies"],
    variants: [
      { id: "a", title: "{{replies}} {{replies#reply#replies}} waiting for you 💬", body: "People answered you. Go say something back." },
      { id: "b", title: "Someone said hi, {{first_name|friend}} 👋", body: "{{replies}} new {{replies#reply#replies}} since you left. Your move." },
    ],
    email: {
      subject: "{{first_name|Hey}}, people replied to you",
      preheader: "A few words are waiting on CampusLoop.",
      heading: "You got replies",
      body: "Hey {{first_name|there}},\n\n**{{replies}} {{replies#reply#replies}}** came in since your last visit: replies, mentions or hellos on your welcome post.\n\nA quick reply is how friendships start here.",
      buttonLabel: "See replies",
    },
  },
  {
    key: "qa_answered",
    name: "Course question answered",
    trigger: "new_member",
    description: "Joined in the last 7 days. Someone answered their course question since their last visit.",
    priority: 76,
    url: "/courses/my",
    condition: "new_member_week",
    missedYou: false,
    window: [H(10), H(22)],
    requires: ["qa_answers"],
    variants: [
      { id: "a", title: "Your question got {{qa_answers}} {{qa_answers#answer#answers}} ✍️", body: "Someone in {{qa_course}} answered you." },
      { id: "b", title: "Doubt cleared? 🤓", body: "{{qa_answers}} new {{qa_answers#answer#answers}} on your {{qa_course}} question." },
    ],
    email: {
      subject: "Your {{qa_course}} question has an answer",
      preheader: "Someone took the time to reply.",
      heading: "Your question was answered",
      body: "Hey {{first_name|there}},\n\nYou asked a question in **{{qa_course}}**. It now has **{{qa_answers}} {{qa_answers#answer#answers}}**.",
      buttonLabel: "Read the answer",
    },
  },
  {
    key: "day1_course_resume",
    name: "Day 1: resume course",
    trigger: "new_member",
    description: "Joined 18 to 48 hours ago and has an unfinished course. Names the next lecture and opens it.",
    priority: 56,
    url: "/courses/my",
    condition: "day1",
    missedYou: false,
    window: [H(10), H(22)],
    requires: ["lecture_num"],
    variants: [
      { id: "a", title: "Lecture {{lecture_num}} of {{course}} is waiting", body: "Your spot is saved. One lecture, then chai ☕" },
      { id: "b", title: "Next up: lecture {{lecture_num}} 🎓", body: "{{course}}, right where you left it." },
    ],
    email: {
      subject: "Lecture {{lecture_num}} of {{course}} is waiting",
      preheader: "Your place is saved.",
      heading: "Ready for lecture {{lecture_num}}?",
      body: "Hey {{first_name|there}},\n\nYou started **{{course}}**. Lecture {{lecture_num}} is next, and your place is saved.",
      buttonLabel: "Resume the course",
    },
  },
  {
    key: "day2_classmates",
    name: "Day 2: classmates joined",
    trigger: "new_member",
    description: "Joined 36 to 72 hours ago with a real college. Real members from the same college joined after them.",
    priority: 46,
    url: "/explore",
    condition: "day2",
    missedYou: false,
    window: [H(12), H(21)],
    requires: ["classmates_new"],
    variants: [
      { id: "a", title: "{{classmates_new}} more from {{college}} joined 👋", body: "All after you. Say hi first?" },
      { id: "b", title: "Your batch is showing up", body: "{{classmates_new}} {{classmates_new#person#people}} from {{college}} joined since you did." },
    ],
    email: {
      subject: "{{classmates_new}} more from {{college}} joined",
      preheader: "They joined after you did.",
      heading: "Your campus is filling up",
      body: "Hey {{first_name|there}},\n\n**{{classmates_new}} {{classmates_new#person#people}}** from {{college}} joined CampusLoop since you did.\n\nSay hi before everyone else does.",
      buttonLabel: "See who joined",
    },
  },

  // ─── Unfinished courses (3, 7 and 14 days quiet) ───────────────────────
  ...COURSE_BACK_TEMPLATES,
  STUDY_PLAN_TEMPLATE,

  // ─── Season ──────────────────────────────────────────────────────────
  {
    key: "season_almost_done",
    name: "Season challenges almost done",
    trigger: "season",
    description: "At least one challenge done and only 1 or 2 left.",
    priority: 60,
    url: "/play/season",
    condition: "season_almost_done",
    missedYou: false,
    window: [H(16), H(21)],
    variants: [
      { id: "a", title: "Only {{challenges_left}} {{challenges_left#challenge#challenges}} left in {{season}} 🎯", body: "You're so close to finishing the set." },
      { id: "b", title: "{{season}}: almost there", body: "{{challenges_left}} {{challenges_left#challenge#challenges}} to go. Easy ones too." },
    ],
  },
  {
    key: "season_last_days",
    name: "Season ending soon",
    trigger: "season",
    description: "Season ends in 3 days or less and the student has challenges left.",
    priority: 62,
    url: "/play/season",
    condition: "season_last_days",
    missedYou: false,
    window: [H(16), H(21)],
    variants: [
      { id: "a", title: "{{season}} ends in {{season_days_left}} {{season_days_left#day#days}}", body: "{{challenges_left}} {{challenges_left#challenge#challenges}} left on your card." },
      { id: "b", title: "Last call for {{season}} ❄️", body: "{{season_days_left}} {{season_days_left#day#days}} left, {{challenges_left}} {{challenges_left#challenge#challenges}} to go." },
    ],
  },

  // ─── Account setup ───────────────────────────────────────────────────
  {
    key: "onboarding_unfinished",
    name: "Onboarding not finished",
    trigger: "setup",
    description: "Signed up 1 to 30 days ago and never finished onboarding.",
    priority: 70,
    url: "/onboarding",
    condition: "onboarding_unfinished",
    missedYou: true,
    window: [H(11), H(20)],
    variants: [
      { id: "a", title: "You're 1 minute away 🙌", body: "Finish your profile and see your campus feed." },
      { id: "b", title: "Half a profile, full potential", body: "Finish setting up, {{first_name|friend}}. It's quick." },
      { id: "c", title: "Your campus is one step away", body: "Pick your college and you're in." },
    ],
    email: {
      subject: "Finish setting up CampusLoop (1 minute)",
      preheader: "Pick your college and you're in.",
      heading: "Almost there, {{first_name|friend}}",
      body: "You started signing up but didn't quite finish.\n\nPick your college, add a name, and your campus feed opens up: confessions, events, notes and people from your batch.",
      buttonLabel: "Finish my profile",
    },
  },
  {
    key: "college_not_picked",
    name: "College not picked",
    trigger: "setup",
    description: "Still on the placeholder campus (no real college).",
    priority: 65,
    url: "/feeds",
    condition: "college_not_picked",
    missedYou: true,
    window: [H(11), H(20)],
    variants: [
      { id: "a", title: "Which college are you at? 🎓", body: "Two taps and your feed fills up with your campus." },
      { id: "b", title: "Your feed is missing your college", body: "Pick it once. Confessions, events and notes follow." },
    ],
  },
  {
    key: "not_verified",
    name: "Not verified",
    trigger: "setup",
    description: "Finished onboarding 3+ days ago, not college-verified.",
    priority: 20,
    url: "/settings/verify",
    condition: "not_verified",
    missedYou: true,
    window: [H(11), H(20)],
    variants: [
      { id: "a", title: "Get the verified tick ✅", body: "Verify with your college email and unlock everything at {{college}}." },
      { id: "b", title: "Verified = trusted", body: "One college email and you're a verified {{college}} student." },
    ],
    email: {
      subject: "Get verified at {{college}}",
      preheader: "One college email, and you're in.",
      heading: "Get your verified tick",
      body: "Verified students can do everything on CampusLoop, and people trust a verified profile more.\n\nIt takes one college email, or your GitHub Student Developer Pack.",
      buttonLabel: "Verify my account",
    },
  },

  // ─── Weekend ─────────────────────────────────────────────────────────
  {
    key: "weekend_campus",
    name: "Weekend on campus",
    trigger: "weekend",
    description: "Saturday or Sunday late morning: this week's posts at their college.",
    priority: 28,
    url: "/feeds?scope=CAMPUS",
    condition: "away_1_plus",
    missedYou: true,
    window: [H(10, 30), H(13)],
    days: [0, 6],
    variants: [
      { id: "a", title: "Weekend plans? 🏕️", body: "{{posts_week}} {{posts_week#post#posts}} at {{college}} this week. See what's happening." },
      { id: "b", title: "Lazy Sunday scroll?", body: "{{college}} posted {{posts_week}} {{posts_week#time#times}} this week." },
    ],
  },
  {
    key: "weekend_events",
    name: "Events this week",
    trigger: "events",
    description: "Upcoming events at their college in the next 7 days.",
    priority: 33,
    url: "/events",
    condition: "none",
    missedYou: true,
    window: [H(10, 30), H(19)],
    variants: [
      { id: "a", title: "{{events_week}} {{events_week#event#events}} at {{college}} this week 🎉", body: "Have a look at what's on." },
      { id: "b", title: "What's on at {{college}}?", body: "{{events_week}} {{events_week#event#events}} coming up in the next 7 days." },
    ],
  },
  {
    key: "events_today",
    name: "Events today",
    trigger: "events",
    description: "Events at their college starting later today.",
    priority: 50,
    url: "/events",
    condition: "none",
    missedYou: false,
    window: [H(9), H(14)],
    variants: [
      { id: "a", title: "{{events_today}} {{events_today#event#events}} at {{college}} today", body: "Free this evening? Have a look." },
      { id: "b", title: "Today on campus 📍", body: "{{events_today}} {{events_today#event#events}} happening at {{college}}." },
    ],
  },

  // ─── Birthdays ───────────────────────────────────────────────────────
  {
    key: "birthday_self",
    name: "Happy birthday",
    trigger: "birthday",
    description: "It's the student's birthday (IST).",
    priority: 100,
    url: "/feeds",
    condition: "birthday_today",
    missedYou: false,
    window: [H(9), H(12)],
    variants: [
      { id: "a", title: "Happy birthday, {{first_name|friend}}! 🎂", body: "Have the best day. Cake is mandatory." },
      { id: "b", title: "It's your day 🥳", body: "Happy birthday from everyone at CampusLoop." },
    ],
  },
  {
    key: "birthday_classmates",
    name: "Birthdays at your college",
    trigger: "birthday",
    description: "Students at their college with a public birthday today.",
    priority: 27,
    url: "/birthdays",
    condition: "none",
    missedYou: false,
    window: [H(9), H(13)],
    variants: [
      { id: "a", title: "{{birthdays_today}} {{birthdays_today#birthday#birthdays}} at {{college}} today 🎈", body: "Drop a wish. It makes their day." },
      { id: "b", title: "Cake alert at {{college}} 🍰", body: "{{birthdays_today}} {{birthdays_today#person is#people are}} celebrating today." },
    ],
  },

  // ─── Ask and crush (real counts only, never who) ────────────────────
  {
    key: "ask_waiting",
    name: "Anonymous questions waiting",
    trigger: "ask",
    description: "Unanswered messages in the student's Ask inbox since their last visit.",
    priority: 75,
    url: "/ask",
    condition: "none",
    missedYou: false,
    window: DAY,
    variants: [
      { id: "a", title: "{{asks}} anonymous {{asks#question#questions}} for you 👀", body: "Open your Ask inbox. Answer the good ones." },
      { id: "b", title: "Someone asked you something 🤔", body: "{{asks}} new {{asks#message#messages}} in your Ask inbox." },
    ],
  },
  {
    key: "crush_vault",
    name: "New crush on you",
    trigger: "crush",
    description: "Students who added them to Secret Crush since their last visit. Never says who.",
    priority: 72,
    url: "/crush",
    condition: "none",
    missedYou: false,
    window: [H(12), H(21)],
    variants: [
      { id: "a", title: "Someone has a crush on you 👀", body: "{{crushes}} new in your crush vault. Names only show on a match." },
      { id: "b", title: "Your crush vault has news", body: "{{crushes}} {{crushes#person#people}} added you. Only a match reveals names." },
    ],
  },
];

/** Templates the new-member autopilot may send (members 0 to 7 days old) while the main autopilot is off. */
export const NEW_MEMBER_TEMPLATE_KEYS = ["day1_replies", "qa_answered", "day1_course_resume", "day2_classmates"] as const;

/** Everything that may go out while the main autopilot is off: new members, plus reminders to go on with a course. */
export const ALWAYS_ON_TEMPLATE_KEYS: readonly string[] = [...NEW_MEMBER_TEMPLATE_KEYS, ...COURSE_BACK_TEMPLATE_KEYS];

export const TEMPLATE_BY_KEY: Record<string, NudgeTemplate> = Object.fromEntries(NUDGE_TEMPLATES.map((t) => [t.key, t]));

const VAR_RE = /\{\{\s*([a-z_]+)\s*(?:\|\s*([^}]*?))?\s*\}\}/gi;
/** {{count#one#many}}: the singular or plural word for a count, so "1 new post" reads right. */
const PLURAL_RE = /\{\{\s*([a-z_]+)\s*#([^#}]*)#([^}]*)\}\}/gi;

/** Names of every variable used in the given strings. */
export function variablesIn(...texts: (string | null | undefined)[]): string[] {
  const out = new Set<string>();
  for (const text of texts) {
    if (!text) continue;
    for (const m of text.matchAll(VAR_RE)) out.add(m[1].toLowerCase());
    for (const m of text.matchAll(PLURAL_RE)) out.add(m[1].toLowerCase());
  }
  return [...out];
}

export function isNumericVar(name: string): name is NumericVar {
  return (NUMERIC_VARS as readonly string[]).includes(name);
}

const TEXT_FALLBACKS: Record<TextVar, string> = {
  first_name: "there",
  college: "your college",
  season: "this season",
  course: "your course",
  lecture_title: "the next lecture",
  qa_course: "your course",
};

function cleanText(value: string | null | undefined, max = 60): string {
  return (value ?? "")
    // biome-ignore lint/suspicious/noControlCharactersInRegex: stripping control characters is the point
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

/**
 * Fills variables in plain text (push copy). Numbers are formatted en-IN.
 * `keep` lists variables to leave untouched (the email renderer fills and
 * escapes first_name and college itself). Unknown variables stay as typed.
 */
export function fillVariables(template: string, vars: NudgeVars, keep: readonly string[] = []): string {
  const withPlurals = template.replace(PLURAL_RE, (match, rawName: string, one: string, many: string) => {
    const name = rawName.toLowerCase();
    if (!isNumericVar(name)) return match;
    const n = vars[name];
    if (typeof n !== "number" || !Number.isFinite(n)) return match;
    return Math.floor(n) === 1 ? one : many;
  });
  return withPlurals.replace(VAR_RE, (match, rawName: string, fallback?: string) => {
    const name = rawName.toLowerCase();
    if (keep.includes(name)) return match;
    if (isNumericVar(name)) {
      const n = vars[name];
      return typeof n === "number" && Number.isFinite(n) ? Math.floor(n).toLocaleString("en-IN") : match;
    }
    if ((TEXT_VARS as readonly string[]).includes(name)) {
      const value = cleanText(vars[name as TextVar]);
      if (value) return value;
      return cleanText(fallback) || TEXT_FALLBACKS[name as TextVar];
    }
    return match;
  });
}

/** Example values for admin previews and tests. Clearly labelled as samples in the UI. */
export const SAMPLE_VARS: NudgeVars = {
  first_name: "Aarav",
  college: "BIT Mesra",
  season: "Winter Lights",
  days_away: 8,
  new_posts: 42,
  new_confessions: 9,
  posters: 17,
  streak: 12,
  unread: 3,
  notifications: 7,
  challenges_left: 2,
  season_days_left: 3,
  asks: 2,
  crushes: 1,
  events_week: 4,
  events_today: 2,
  new_members: 11,
  birthdays_today: 3,
  posts_week: 64,
  course: "CS50x",
  qa_course: "CS50x",
  lecture_num: 3,
  lecture_title: "Algorithms",
  lecture_min: 45,
  course_idle_days: 4,
  replies: 2,
  classmates_new: 4,
  qa_answers: 1,
};

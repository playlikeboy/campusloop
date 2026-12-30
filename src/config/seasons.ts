/**
 * Seasons registry. Client-safe (no DB imports).
 *
 * To add a season: add ONE entry to SEASONS below. Nothing else needs editing.
 * The theme CSS, the admin list, the feed banner, the decoration layer, the logo
 * emblem and /play/season all read this file.
 *
 * Rules for an entry (src/server/seasons/seasons.test.ts fails if one is broken):
 * - `id` is unique, lowercase with dashes.
 * - `startsAt` / `endsAt` are India dates (YYYY-MM-DD), both inclusive, and do
 *   not overlap another season.
 * - `theme.light` / `theme.dark` only use the tokens in SEASON_TOKENS. Values are
 *   `rgb(r g b)` or a primitive from src/ui/styles/tokens.css such as `var(--n-0)`.
 *   Every text / background pair must reach WCAG AA.
 * - 5 to 8 challenges, each counted with a metric from SEASON_METRICS.
 */
import { LampDesk } from "lucide-react";
import type { ComponentType } from "react";
import {
  ColourSplashEmblem,
  RadioMastEmblem,
  SantaHatEmblem,
  type SeasonEmblemProps,
} from "@/features/seasons/components/emblems";

/** Existing design tokens a season may re-tint, plus the season-only tokens. */
export const SEASON_TOKENS = [
  // Existing tokens (src/ui/styles/tokens.css)
  "--bg",
  "--surface",
  "--surface-muted",
  "--surface-raised",
  "--surface-sunken",
  "--border",
  "--border-strong",
  "--brand",
  "--brand-hover",
  "--brand-fg",
  "--brand-text",
  "--brand-subtle",
  "--brand-subtle-border",
  "--ring",
  "--sticker-bg",
  "--sticker-border",
  "--sticker-header",
  "--sticker-header-fg",
  "--poll-track",
  "--poll-fill",
  "--poll-fill-chosen",
  // Season-only tokens (defaults at the end of src/app/globals.css)
  "--season-accent",
  "--season-accent-fg",
  "--season-accent-text",
  "--season-glow",
  "--season-field",
  "--season-field-fg",
  "--season-field-muted",
  "--season-fx",
] as const;

export type SeasonToken = (typeof SEASON_TOKENS)[number];
export type SeasonTheme = Partial<Record<SeasonToken, string>>;

export const SEASON_DECORATIONS = ["snow", "neon-rain", "confetti", "none"] as const;
export type SeasonDecoration = (typeof SEASON_DECORATIONS)[number];

/**
 * What a challenge counts. Each metric is one indexed count for the signed-in
 * student inside the season dates (see src/server/seasons/progress.ts).
 */
export const SEASON_METRICS = [
  "posts",
  "comments",
  "poll_votes",
  "upvotes_given",
  "active_days",
  "quiz_days",
  "this_or_that_votes",
  "dp_votes",
  "memes_posted",
  "lectures",
] as const;
export type SeasonMetric = (typeof SEASON_METRICS)[number];

export interface SeasonChallenge {
  id: string;
  title: string;
  /** One short line: what to do. */
  description: string;
  metric: SeasonMetric;
  target: number;
  /** Where the student goes to do it. */
  href: string;
}

export interface SeasonCopy {
  bannerTitle: string;
  bannerText: string;
  /** Shown above the challenge list. */
  challengesIntro: string;
  /** Shown to a signed-in student with no progress yet. */
  emptyState: string;
  /** Shown when every challenge is done. */
  completeTitle: string;
  completeText: string;
  /** One line used when this season is the "Next season" teaser. */
  teaser: string;
}

export interface SeasonDefinition {
  id: string;
  name: string;
  tagline: string;
  /** First day, India date, inclusive (YYYY-MM-DD). */
  startsAt: string;
  /** Last day, India date, inclusive (YYYY-MM-DD). */
  endsAt: string;
  theme: { light: SeasonTheme; dark: SeasonTheme };
  decoration: SeasonDecoration;
  /** Inline SVG component or a lucide icon. */
  emblem: ComponentType<SeasonEmblemProps>;
  copy: SeasonCopy;
  challenges: SeasonChallenge[];
}

const WHITE = "var(--n-0)";
const INK = "var(--n-900)";

export const SEASONS: SeasonDefinition[] = [
  {
    id: "winter-lights",
    name: "Winter Lights",
    tagline: "Snow, warm lights and a few small wins before the year ends.",
    startsAt: "2026-12-01",
    endsAt: "2027-01-05",
    decoration: "snow",
    emblem: SantaHatEmblem,
    theme: {
      light: {
        "--brand": "rgb(29 95 214)",
        "--brand-hover": "rgb(22 76 178)",
        "--brand-fg": WHITE,
        "--brand-text": "rgb(22 76 178)",
        "--brand-subtle": "rgb(234 242 255)",
        "--brand-subtle-border": "rgb(184 209 255)",
        "--ring": "rgb(29 95 214)",
        "--sticker-header": "rgb(29 95 214)",
        "--sticker-header-fg": WHITE,
        "--poll-fill": "rgb(214 228 255)",
        "--poll-fill-chosen": "rgb(184 209 255)",
        "--season-accent": "rgb(200 28 48)",
        "--season-accent-fg": WHITE,
        "--season-accent-text": "rgb(176 22 40)",
        "--season-glow": "rgb(255 190 80)",
        "--season-field": "rgb(16 36 78)",
        "--season-field-fg": WHITE,
        "--season-field-muted": "rgb(196 214 250)",
        "--season-fx": "rgb(140 178 240)",
      },
      dark: {
        "--brand": "rgb(47 108 224)",
        "--brand-hover": "rgb(29 95 214)",
        "--brand-fg": WHITE,
        "--brand-text": "rgb(160 196 255)",
        "--brand-subtle": "rgb(16 32 66)",
        "--brand-subtle-border": "rgb(30 56 110)",
        "--ring": "rgb(110 160 255)",
        "--sticker-header": "rgb(47 108 224)",
        "--sticker-header-fg": WHITE,
        "--poll-fill": "rgb(16 32 66)",
        "--poll-fill-chosen": "rgb(30 56 110)",
        "--season-accent": "rgb(200 28 48)",
        "--season-accent-fg": WHITE,
        "--season-accent-text": "rgb(255 138 148)",
        "--season-glow": "rgb(255 190 80)",
        "--season-field": "rgb(18 40 88)",
        "--season-field-fg": WHITE,
        "--season-field-muted": "rgb(196 214 250)",
        "--season-fx": WHITE,
      },
    },
    copy: {
      bannerTitle: "Winter Lights is here",
      bannerText: "Eight small challenges before the year ends.",
      challengesIntro: "Do them in any order. Progress updates as you use CampusLoop.",
      emptyState: "Nothing counted yet. Your first post or comment starts it.",
      completeTitle: "All eight done",
      completeText: "You finished Winter Lights. Enjoy the break.",
      teaser: "Snow, warm lights and eight small challenges.",
    },
    challenges: [
      {
        id: "first-snow",
        title: "First snow",
        description: "Share 3 posts this season.",
        metric: "posts",
        target: 3,
        href: "/post/new",
      },
      {
        id: "warm-words",
        title: "Warm words",
        description: "Leave 10 comments on other students' posts.",
        metric: "comments",
        target: 10,
        href: "/feeds",
      },
      {
        id: "gift-givers",
        title: "Gift giver",
        description: "Upvote 25 posts you liked.",
        metric: "upvotes_given",
        target: 25,
        href: "/feeds",
      },
      {
        id: "campus-wishlist",
        title: "Campus wishlist",
        description: "Vote in 8 polls.",
        metric: "poll_votes",
        target: 8,
        href: "/feeds?type=POLL",
      },
      {
        id: "lights-on",
        title: "Lights on",
        description: "Be active on 12 different days.",
        metric: "active_days",
        target: 12,
        href: "/streaks",
      },
      {
        id: "fireside-quiz",
        title: "Fireside quiz",
        description: "Finish the daily quiz on 5 days.",
        metric: "quiz_days",
        target: 5,
        href: "/play/trivia",
      },
      {
        id: "cocoa-or-chai",
        title: "Cocoa or chai",
        description: "Answer 15 This or That polls.",
        metric: "this_or_that_votes",
        target: 15,
        href: "/play/this-or-that",
      },
      {
        id: "study-by-lamplight",
        title: "Study by lamplight",
        description: "Finish 5 lectures in any course.",
        metric: "lectures",
        target: 5,
        href: "/courses",
      },
    ],
  },
  {
    id: "neon-nights",
    name: "Neon Nights",
    tagline: "The city after dark: late posts, loud polls and lights on wet roads.",
    startsAt: "2027-01-06",
    endsAt: "2027-02-16",
    decoration: "neon-rain",
    emblem: RadioMastEmblem,
    theme: {
      light: {
        "--brand": "rgb(0 116 133)",
        "--brand-hover": "rgb(0 96 110)",
        "--brand-fg": WHITE,
        "--brand-text": "rgb(0 96 110)",
        "--brand-subtle": "rgb(226 247 250)",
        "--brand-subtle-border": "rgb(160 222 230)",
        "--ring": "rgb(0 116 133)",
        "--sticker-header": "rgb(0 116 133)",
        "--sticker-header-fg": WHITE,
        "--poll-fill": "rgb(200 238 243)",
        "--poll-fill-chosen": "rgb(160 222 230)",
        "--season-accent": "rgb(214 20 130)",
        "--season-accent-fg": WHITE,
        "--season-accent-text": "rgb(184 14 110)",
        "--season-glow": "rgb(255 170 60)",
        "--season-field": "rgb(10 14 26)",
        "--season-field-fg": WHITE,
        "--season-field-muted": "rgb(176 190 214)",
        "--season-fx": "rgb(0 150 170)",
      },
      dark: {
        "--bg": "rgb(7 10 18)",
        "--surface": "rgb(11 16 27)",
        "--surface-muted": "rgb(21 28 43)",
        "--surface-raised": "rgb(21 28 43)",
        "--surface-sunken": "rgb(5 7 13)",
        "--border": "rgb(31 41 60)",
        "--border-strong": "rgb(49 62 87)",
        "--brand": "rgb(0 124 142)",
        "--brand-hover": "rgb(0 108 124)",
        "--brand-fg": WHITE,
        "--brand-text": "rgb(94 226 242)",
        "--brand-subtle": "rgb(6 44 54)",
        "--brand-subtle-border": "rgb(12 74 88)",
        "--ring": "rgb(60 200 220)",
        "--sticker-bg": "rgb(21 28 43)",
        "--sticker-border": "rgb(31 41 60)",
        "--sticker-header": "rgb(0 124 142)",
        "--sticker-header-fg": WHITE,
        "--poll-track": "rgb(31 41 60)",
        "--poll-fill": "rgb(6 44 54)",
        "--poll-fill-chosen": "rgb(12 74 88)",
        "--season-accent": "rgb(214 20 130)",
        "--season-accent-fg": WHITE,
        "--season-accent-text": "rgb(255 122 196)",
        "--season-glow": "rgb(255 180 70)",
        "--season-field": "rgb(24 16 52)",
        "--season-field-fg": WHITE,
        "--season-field-muted": "rgb(190 186 226)",
        "--season-fx": "rgb(94 226 242)",
      },
    },
    copy: {
      bannerTitle: "Neon Nights is on",
      bannerText: "Six weeks, seven challenges, one loud campus.",
      challengesIntro: "Do them in any order. Progress updates as you use CampusLoop.",
      emptyState: "Nothing counted yet. Post something or vote in a poll to start.",
      completeTitle: "You ran the city",
      completeText: "All seven Neon Nights challenges are done.",
      teaser: "Night city, neon signs and seven new challenges.",
    },
    challenges: [
      {
        id: "on-air",
        title: "On air",
        description: "Share 5 posts this season.",
        metric: "posts",
        target: 5,
        href: "/post/new",
      },
      {
        id: "street-talk",
        title: "Street talk",
        description: "Leave 20 comments.",
        metric: "comments",
        target: 20,
        href: "/feeds",
      },
      {
        id: "green-lights",
        title: "Green lights",
        description: "Upvote 40 posts.",
        metric: "upvotes_given",
        target: 40,
        href: "/feeds",
      },
      {
        id: "city-vote",
        title: "City vote",
        description: "Vote in 12 polls.",
        metric: "poll_votes",
        target: 12,
        href: "/feeds?type=POLL",
      },
      {
        id: "night-shift",
        title: "Night shift",
        description: "Be active on 20 different days.",
        metric: "active_days",
        target: 20,
        href: "/streaks",
      },
      {
        id: "face-off",
        title: "Face-off",
        description: "Pick a winner in 30 DP Battles.",
        metric: "dp_votes",
        target: 30,
        href: "/play/dp-battle",
      },
      {
        id: "billboard",
        title: "Billboard",
        description: "Post a meme in 3 weekly Meme Wars.",
        metric: "memes_posted",
        target: 3,
        href: "/play/meme-war",
      },
    ],
  },
  {
    id: "colour-rush",
    name: "Colour Rush",
    tagline: "Fest weeks and Holi. Bright colours and a busy campus.",
    startsAt: "2027-03-08",
    endsAt: "2027-03-28",
    decoration: "confetti",
    emblem: ColourSplashEmblem,
    theme: {
      light: {
        "--brand": "rgb(168 30 160)",
        "--brand-hover": "rgb(140 22 134)",
        "--brand-fg": WHITE,
        "--brand-text": "rgb(140 22 134)",
        "--brand-subtle": "rgb(252 236 251)",
        "--brand-subtle-border": "rgb(240 190 236)",
        "--ring": "rgb(168 30 160)",
        "--sticker-header": "rgb(168 30 160)",
        "--sticker-header-fg": WHITE,
        "--poll-fill": "rgb(246 214 243)",
        "--poll-fill-chosen": "rgb(240 190 236)",
        "--season-accent": "rgb(0 122 116)",
        "--season-accent-fg": WHITE,
        "--season-accent-text": "rgb(0 104 99)",
        "--season-glow": "rgb(255 176 32)",
        "--season-field": "rgb(72 16 88)",
        "--season-field-fg": WHITE,
        "--season-field-muted": "rgb(238 204 244)",
        "--season-fx": "rgb(214 60 190)",
      },
      dark: {
        "--brand": "rgb(176 44 170)",
        "--brand-hover": "rgb(156 34 150)",
        "--brand-fg": WHITE,
        "--brand-text": "rgb(246 160 240)",
        "--brand-subtle": "rgb(58 14 60)",
        "--brand-subtle-border": "rgb(96 28 98)",
        "--ring": "rgb(232 120 226)",
        "--sticker-header": "rgb(176 44 170)",
        "--sticker-header-fg": WHITE,
        "--poll-fill": "rgb(58 14 60)",
        "--poll-fill-chosen": "rgb(96 28 98)",
        "--season-accent": "rgb(0 122 116)",
        "--season-accent-fg": WHITE,
        "--season-accent-text": "rgb(94 222 210)",
        "--season-glow": "rgb(255 176 32)",
        "--season-field": "rgb(72 16 88)",
        "--season-field-fg": WHITE,
        "--season-field-muted": "rgb(238 204 244)",
        "--season-fx": "rgb(246 160 240)",
      },
    },
    copy: {
      bannerTitle: "Colour Rush has started",
      bannerText: "Three weeks of fest season. Five quick challenges.",
      challengesIntro: "Short season, short list. Do them in any order.",
      emptyState: "Nothing counted yet. Share a fest photo or vote in a poll.",
      completeTitle: "Fully coloured",
      completeText: "You finished every Colour Rush challenge.",
      teaser: "Fest weeks, Holi colours and five quick challenges.",
    },
    challenges: [
      {
        id: "throw-colour",
        title: "Throw some colour",
        description: "Share 4 posts this season.",
        metric: "posts",
        target: 4,
        href: "/post/new",
      },
      {
        id: "fest-chatter",
        title: "Fest chatter",
        description: "Leave 12 comments.",
        metric: "comments",
        target: 12,
        href: "/feeds",
      },
      {
        id: "pick-a-side",
        title: "Pick a side",
        description: "Answer 20 This or That polls.",
        metric: "this_or_that_votes",
        target: 20,
        href: "/play/this-or-that",
      },
      {
        id: "crowd-favourite",
        title: "Crowd favourite",
        description: "Upvote 30 posts.",
        metric: "upvotes_given",
        target: 30,
        href: "/feeds",
      },
      {
        id: "meme-stall",
        title: "Meme stall",
        description: "Post a meme in 2 weekly Meme Wars.",
        metric: "memes_posted",
        target: 2,
        href: "/play/meme-war",
      },
    ],
  },
  {
    id: "grind-mode",
    name: "Grind Mode",
    tagline: "Exam weeks. Fewer distractions, steady work.",
    startsAt: "2027-04-12",
    endsAt: "2027-05-16",
    // Exam season: no moving decoration on purpose.
    decoration: "none",
    emblem: LampDesk,
    theme: {
      light: {
        "--brand": "rgb(48 78 138)",
        "--brand-hover": "rgb(38 62 112)",
        "--brand-fg": WHITE,
        "--brand-text": "rgb(38 62 112)",
        "--brand-subtle": "rgb(236 241 250)",
        "--brand-subtle-border": "rgb(190 204 230)",
        "--ring": "rgb(48 78 138)",
        "--sticker-header": "rgb(48 78 138)",
        "--sticker-header-fg": WHITE,
        "--poll-fill": "rgb(216 226 244)",
        "--poll-fill-chosen": "rgb(190 204 230)",
        "--season-accent": "var(--y-500)",
        "--season-accent-fg": INK,
        "--season-accent-text": "var(--y-800)",
        "--season-glow": "var(--y-300)",
        "--season-field": "rgb(22 30 48)",
        "--season-field-fg": WHITE,
        "--season-field-muted": "rgb(190 202 226)",
        "--season-fx": "rgb(48 78 138)",
      },
      dark: {
        "--brand": "rgb(62 96 168)",
        "--brand-hover": "rgb(48 78 138)",
        "--brand-fg": WHITE,
        "--brand-text": "rgb(168 192 240)",
        "--brand-subtle": "rgb(20 30 54)",
        "--brand-subtle-border": "rgb(38 56 96)",
        "--ring": "rgb(120 150 220)",
        "--sticker-header": "rgb(62 96 168)",
        "--sticker-header-fg": WHITE,
        "--poll-fill": "rgb(20 30 54)",
        "--poll-fill-chosen": "rgb(38 56 96)",
        "--season-accent": "var(--y-500)",
        "--season-accent-fg": INK,
        "--season-accent-text": "var(--y-300)",
        "--season-glow": "var(--y-300)",
        "--season-field": "rgb(28 38 62)",
        "--season-field-fg": WHITE,
        "--season-field-muted": "rgb(190 202 226)",
        "--season-fx": "rgb(168 192 240)",
      },
    },
    copy: {
      bannerTitle: "Grind Mode is on",
      bannerText: "Exam weeks. Six small study habits to keep.",
      challengesIntro: "Small, steady steps. Do them between study sessions.",
      emptyState: "Nothing counted yet. One daily quiz is a good start.",
      completeTitle: "Exams, handled",
      completeText: "You finished every Grind Mode challenge. Go rest.",
      teaser: "Exam weeks, a calmer look and six study habits.",
    },
    challenges: [
      {
        id: "show-up",
        title: "Show up",
        description: "Be active on 15 different days.",
        metric: "active_days",
        target: 15,
        href: "/streaks",
      },
      {
        id: "quick-revision",
        title: "Quick revision",
        description: "Finish the daily quiz on 10 days.",
        metric: "quiz_days",
        target: 10,
        href: "/play/trivia",
      },
      {
        id: "answer-a-doubt",
        title: "Answer a doubt",
        description: "Leave 15 comments that help someone.",
        metric: "comments",
        target: 15,
        href: "/feeds",
      },
      {
        id: "share-what-helped",
        title: "Share what helped",
        description: "Share 3 posts with notes, tips or questions.",
        metric: "posts",
        target: 3,
        href: "/post/new",
      },
      {
        id: "useful-finds",
        title: "Useful finds",
        description: "Upvote 20 posts that helped you.",
        metric: "upvotes_given",
        target: 20,
        href: "/feeds",
      },
      {
        id: "class-opinion",
        title: "Class opinion",
        description: "Vote in 6 polls.",
        metric: "poll_votes",
        target: 6,
        href: "/feeds?type=POLL",
      },
    ],
  },
];

export const SEASON_ROUTE = "/play/season";

/** `platform_settings` key. Value: "auto" (by date), "off", or a season id. */
export const SEASON_SETTING_KEY = "active_season";

/** localStorage keys and the <html> attributes the boot script sets from them. */
export const SEASON_STORAGE = {
  /** "off" turns the moving decoration off for this browser. */
  effects: "cl_season_fx",
  /** Prefix + season id = "1" once the feed banner is dismissed. */
  bannerPrefix: "cl_season_banner_",
  /** Season id (or "off") an admin is previewing in this browser. */
  preview: "cl_season_preview",
  /** The admin setting ("auto", "off" or a season id), copied from /api/season for the boot script. */
  admin: "cl_season_admin",
  /** When the admin setting was last fetched (ms). */
  adminFetchedAt: "cl_season_admin_at",
} as const;

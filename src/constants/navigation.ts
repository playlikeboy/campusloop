import type { LucideIcon } from "lucide-react";
import { OTHER_PRODUCTS, productBadge } from "@/constants/products";
import {
  BarChart3,
  Activity,
  Bell,
  BellRing,
  Bookmark,
  BookOpen,
  Calendar,
  CirclePlus,
  Compass,
  FileText,
  Flame,
  FlaskConical,
  Gamepad2,
  Ghost,
  GraduationCap,
  Heart,
  HelpCircle,
  Home,
  Inbox,
  KeyRound,
  LayoutGrid,
  Link2,
  Mail,
  Megaphone,
  MessageCircle,
  MessageCircleQuestion,
  MessageSquare,
  Pin,
  PlayCircle,
  School,
  ScrollText,
  Send,
  Server,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Snowflake,
  Terminal,
  TrendingUp,
  User,
  UserPlus,
  Users,
  Zap,
  Bot,
  LayoutDashboard,
  SlidersHorizontal,
  Gavel,
  Flag,
} from "lucide-react";

/**
 * Single source of truth for app navigation.
 * Every nav surface (sidebar, bottom bar, drawer, More page) reads from this file.
 * The app is three places: Campus, Learn and You. CampusLoop is a social app
 * first, so the feed and the people come before the study pages.
 */

/** Semantic badge tones, rendered through the Badge primitive's variants. */
export type NavBadgeTone = "brand" | "reward" | "crush" | "success" | "warning" | "neutral";

export interface NavItem {
  icon: LucideIcon;
  href: string;
  label: string;
  /** One short line, used on the More page only. */
  desc?: string;
  badge?: string;
  badgeTone?: NavBadgeTone;
  /** Opens in a new tab; href is an absolute URL. */
  external?: boolean;
  /** Still being tested. Listed under "Try new things" on the More page. */
  beta?: boolean;
  /** Bottom tabs only: other path prefixes that light up this tab. */
  match?: string[];
}

export type NavGroupId = "home" | "learn" | "you" | "more";

export interface NavGroup {
  id?: NavGroupId | "other";
  group: string;
  items: NavItem[];
}

/** Canonical routes. Use these constants instead of string literals in nav code. */
export const ROUTES = {
  home: "/feeds",
  explore: "/explore",
  notifications: "/notifications",
  newPost: "/post/new",
  chat: "/chat",
  profile: "/profile",
  communities: "/communities",
  events: "/events",
  confessions: "/confessions",
  stories: "/stories/new",
  colleges: "/colleges",
  birthdays: "/birthdays",
  match: "/matching",
  crush: "/crush",
  board: "/board",
  buySell: "/board?tab=sell",
  housing: "/board?tab=housing",
  rideshare: "/board?tab=rides",
  lostFound: "/board?tab=lost-found",
  academics: "/academics",
  courses: "/courses",
  articles: "/articles",
  developer: "/developer",
  streaks: "/streaks",
  play: "/play",
  invites: "/invites",
  ask: "/ask",
  saved: "/saved",
  settings: "/settings",
  safety: "/safety",
  help: "/help",
  download: "/download",
  more: "/more",
} as const;

/**
 * Left out of every menu on purpose, because almost nobody used them: stories,
 * Secret Crush, birthdays and the campus board. Their pages, data and links
 * (profile, search, notifications) still work. See docs/APP_UI_REBUILD.md.
 * The campus board and stories come back for a busy college: CAMPUS_ITEMS below.
 */
export const NAV_GROUPS: NavGroup[] = [
  {
    id: "home",
    group: "Campus",
    items: [
      { icon: Home, href: ROUTES.home, label: "Feed", desc: "Posts from your campus" },
      { icon: Compass, href: ROUTES.explore, label: "Explore", desc: "Trending posts, tags and people" },
      { icon: Ghost, href: ROUTES.confessions, label: "Confessions", desc: "Say it without your name" },
      {
        icon: Users,
        href: ROUTES.communities,
        label: "Communities",
        desc: "Clubs and groups at your college",
      },
      { icon: Calendar, href: ROUTES.events, label: "Events", desc: "Fests, hackathons and workshops" },
      { icon: MessageCircle, href: ROUTES.chat, label: "Chat", desc: "Your messages" },
    ],
  },
  {
    id: "learn",
    group: "Learn",
    items: [
      {
        icon: PlayCircle,
        href: ROUTES.courses,
        label: "Courses",
        desc: "Free courses from colleges and creators",
      },
      {
        icon: GraduationCap,
        href: ROUTES.academics,
        label: "Notes",
        desc: "Notes, PYQs and syllabus",
      },
      { icon: BookOpen, href: ROUTES.articles, label: "Articles", desc: "Placement guides and long reads" },
    ],
  },
  {
    id: "you",
    group: "You",
    items: [
      { icon: User, href: ROUTES.profile, label: "Profile", desc: "Your posts and info" },
      { icon: Bell, href: ROUTES.notifications, label: "Notifications", desc: "Replies, likes and mentions" },
      { icon: Bookmark, href: ROUTES.saved, label: "Saved", desc: "Posts you saved" },
      { icon: Flame, href: ROUTES.streaks, label: "Streaks", desc: "Your daily streak and Loop Points" },
      { icon: UserPlus, href: ROUTES.invites, label: "Invite friends", desc: "Your link and top inviters" },
      { icon: Settings, href: ROUTES.settings, label: "Settings", desc: "Account, privacy and alerts" },
    ],
  },
];

/** Less used places: in the drawer and on the More page, not in the sidebar. */
export const MORE_GROUP: NavGroup = {
  id: "more",
  group: "More",
  items: [
    { icon: Gamepad2, href: ROUTES.play, label: "Play", desc: "DP Battle, Meme War, quizzes and badges" },
    {
      icon: Heart,
      href: ROUTES.match,
      label: "Campus Match",
      desc: "Meet students who like what you like",
    },
    {
      icon: MessageCircleQuestion,
      href: ROUTES.ask,
      label: "Anonymous messages",
      desc: "Your ask-me link and inbox",
    },
    { icon: School, href: ROUTES.colleges, label: "Colleges", desc: "Find any college on CampusLoop" },
    {
      icon: Terminal,
      href: ROUTES.developer,
      label: "Developers",
      desc: "API keys and MCP for your tools",
      beta: true,
    },
    { icon: ShieldCheck, href: ROUTES.safety, label: "Safety", desc: "Community rules and reporting" },
    { icon: HelpCircle, href: ROUTES.help, label: "Help", desc: "Questions and contact" },
  ],
};

/** Other apps by the CampusLoop team, from the shared list in constants/products. Shown on the More page, not in the drawer. */
export const EXTERNAL_PRODUCTS: NavItem[] = OTHER_PRODUCTS.map((p) => ({
  icon: p.icon,
  href: p.href,
  label: p.name,
  desc: p.tagline,
  external: true,
  badge: productBadge(p),
  badgeTone: "neutral",
}));

const ALL_ITEMS = [...NAV_GROUPS, MORE_GROUP].flatMap((g) => g.items);

/** Shown only at a college with enough active members (src/lib/campus-unlock.ts). */
export const CAMPUS_ITEMS: NavItem[] = [
  {
    icon: Pin,
    href: ROUTES.board,
    label: "Campus board",
    desc: "Housing, rides, lost and found, buy and sell",
  },
  { icon: CirclePlus, href: ROUTES.stories, label: "Stories", desc: "Share a photo or a note for 24 hours" },
];

/** Adds the campus rows to the Campus group, after Events. A closed campus changes nothing. */
export function withCampusItems(sections: NavGroup[], campusOpen: boolean | undefined): NavGroup[] {
  if (!campusOpen) return sections;
  return sections.map((section) =>
    section.id === "home"
      ? {
          ...section,
          items: section.items.flatMap((item) => (item.href === ROUTES.events ? [item, ...CAMPUS_ITEMS] : [item])),
        }
      : section
  );
}

/** Desktop sidebar: the three groups, then More. */
export const DESKTOP_NAV_SECTIONS: NavGroup[] = [
  ...NAV_GROUPS,
  { id: "more", group: "", items: [{ icon: LayoutGrid, href: ROUTES.more, label: "More" }] },
];

/** Flat list of the sidebar rows. */
export const DESKTOP_NAV_ITEMS: NavItem[] = DESKTOP_NAV_SECTIONS.flatMap((g) => g.items);

/**
 * Mobile bottom tab bar: Feed, Chat, Courses, Notes. Social comes first.
 * Everything else social (Explore,
 * Confessions, Communities, Events) is in the Feed tab's chip rail; your own
 * pages are under the avatar in the top bar. Guests do not see Chat.
 * `match` lists the other pages that belong to each tab.
 */
export const MOBILE_BOTTOM_ITEMS: NavItem[] = [
  {
    icon: Home,
    href: ROUTES.home,
    label: "Feed",
    match: [ROUTES.explore, "/search", "/hashtag", ROUTES.confessions, ROUTES.communities, ROUTES.events, "/posts", ROUTES.play],
  },
  { icon: MessageCircle, href: ROUTES.chat, label: "Chat" },
  { icon: PlayCircle, href: ROUTES.courses, label: "Courses" },
  { icon: GraduationCap, href: ROUTES.academics, label: "Notes", match: [ROUTES.articles] },
];

/** Mobile drawer: every group, in order. */
export const DRAWER_SECTIONS: NavGroup[] = [...NAV_GROUPS, MORE_GROUP];

/** More page: the less used places first, then every group, plus other apps. */
export const MORE_HUB_SECTIONS: NavGroup[] = [
  MORE_GROUP,
  ...NAV_GROUPS,
  { id: "other", group: "Other apps", items: EXTERNAL_PRODUCTS },
];

/** Features still being tested. */
export const BETA_HUB_ITEMS: NavItem[] = ALL_ITEMS.filter((i) => i.beta).map((i) => ({
  ...i,
  badge: i.badge ?? "Beta",
  badgeTone: i.badgeTone ?? "neutral",
}));

/* ───────────────────────── Admin console ───────────────────────── */

export interface AdminNavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  desc: string;
  keywords?: string[];
}

/**
 * Admin navigation: one source for the sidebar, mobile drawer and Cmd+K search.
 * Groups: Overview, Growth, Users, Content, Messaging, AI, Settings. Real tools only.
 * Pages owned by other features (nudges, AI personas, polls, emails) are linked here.
 */
export const ADMIN_NAV_SECTIONS: { title: string; items: AdminNavItem[] }[] = [
  {
    title: "Overview",
    items: [
      {
        href: "/admin",
        label: "Overview",
        icon: LayoutDashboard,
        desc: "KPIs, funnel, retention and what needs attention",
        keywords: ["dashboard", "home", "kpi", "dau", "wau", "metrics", "command centre"],
      },
      {
        href: "/admin/inbox",
        label: "Inbox",
        icon: Inbox,
        desc: "Everything waiting for a decision",
        keywords: ["pending", "requests", "todo", "hub requests"],
      },
      {
        href: "/admin/analytics",
        label: "Analytics",
        icon: Activity,
        desc: "Growth, features and GA4",
        keywords: ["metrics", "dau", "ga4", "traffic"],
      },
      {
        href: "/admin/experiments",
        label: "Experiments",
        icon: FlaskConical,
        desc: "Feed ranking A/B results",
        keywords: ["ab test", "ranking"],
      },
    ],
  },
  {
    title: "Growth",
    items: [
      {
        href: "/admin/colleges",
        label: "Colleges",
        icon: School,
        desc: "Campus hubs and email domains",
        keywords: ["institutions", "hubs"],
      },
      {
        href: "/admin/outreach",
        label: "Outreach",
        icon: Mail,
        desc: "College contacts and campaigns",
        keywords: ["email", "campaign"],
      },
      {
        href: "/admin/links",
        label: "Short links",
        icon: Link2,
        desc: "campusloop.space/s/ links and referral clicks",
        keywords: ["referral", "utm", "acquisition", "source"],
      },
      {
        href: "/admin/feed",
        label: "Feed boosts",
        icon: TrendingUp,
        desc: "Pin and boost posts in feeds",
        keywords: ["curation", "pin"],
      },
      {
        href: "/admin/composio",
        label: "Reddit import",
        icon: Zap,
        desc: "Import campus subreddit discussions",
        keywords: ["reddit", "ingestion", "composio"],
      },
    ],
  },
  {
    title: "Users",
    items: [
      {
        href: "/admin/users",
        label: "Members",
        icon: Users,
        desc: "Search, filter, export and act on accounts",
        keywords: ["students", "users", "ban", "suspend", "verify", "points", "csv"],
      },
      {
        href: "/admin/access",
        label: "Member access",
        icon: ShieldCheck,
        desc: "What unverified members can do, and verified counts",
        keywords: ["verify", "verified", "gmail", "trust", "github", "permissions"],
      },
      {
        href: "/admin/oauth-apps",
        label: "Developer apps",
        icon: KeyRound,
        desc: "Login with CampusLoop apps",
        keywords: ["oauth", "oidc", "login with campusloop", "clients"],
      },
    ],
  },
  {
    title: "Content",
    items: [
      {
        href: "/admin/moderation",
        label: "Moderation",
        icon: Gavel,
        desc: "One queue for posts, comments and confessions; bulk actions",
        keywords: ["moderation", "hide", "delete", "warn", "most reported", "bulk"],
      },
      {
        href: "/admin/review",
        label: "Review queue",
        icon: ShieldAlert,
        desc: "Posts held by the safety filter",
        keywords: ["moderation", "flagged", "held"],
      },
      {
        href: "/admin/reports",
        label: "Reports",
        icon: Flag,
        desc: "Content reported by students",
        keywords: ["abuse", "flags", "ask"],
      },
      {
        href: "/admin/confessions",
        label: "Confessions",
        icon: Ghost,
        desc: "Anonymous posts and identity reveals",
        keywords: ["anonymous"],
      },
      { href: "/admin/posts", label: "Posts", icon: FileText, desc: "All posts across campuses" },
      { href: "/admin/comments", label: "Comments", icon: MessageSquare, desc: "All comments" },
      {
        href: "/admin/academics",
        label: "Study material",
        icon: BookOpen,
        desc: "Notes and PYQs",
        keywords: ["notes", "pyq", "vault"],
      },
    ],
  },
  {
    title: "Messaging",
    items: [
      {
        href: "/admin/emails",
        label: "Emails",
        icon: Send,
        desc: "Email templates to groups of students",
        keywords: ["email", "campaign", "newsletter", "segment", "unsubscribe"],
      },
      {
        href: "/admin/nudges",
        label: "Nudges",
        icon: BellRing,
        desc: "Re-engagement pushes and emails, autopilot and manual",
        keywords: ["notification", "push", "reminder", "re-engagement", "autopilot", "streak", "win back"],
      },
      {
        href: "/admin/broadcasts",
        label: "Broadcasts",
        icon: Megaphone,
        desc: "Banners shown on campus feeds",
        keywords: ["announcement"],
      },
      {
        href: "/admin/polls",
        label: "Polls and Telegram",
        icon: BarChart3,
        desc: "Scheduled polls: Telegram and app results",
        keywords: ["poll", "survey", "research", "telegram"],
      },
    ],
  },
  {
    title: "AI",
    items: [
      {
        href: "/admin/ai-buddy",
        label: "AI personas",
        icon: Bot,
        desc: "Loopy and the other AIs: switches, budget, models, log",
        keywords: ["loopy", "ai", "bot", "byte", "scout", "chai", "dot", "llm", "openrouter"],
      },
    ],
  },
  {
    title: "Settings",
    items: [
      {
        href: "/admin/settings",
        label: "Platform settings",
        icon: SlidersHorizontal,
        desc: "Maintenance banner, sign-ups, seeded posts and every kill switch",
        keywords: ["flags", "kill switch", "maintenance", "banner", "signups", "feature flags"],
      },
      {
        href: "/admin/seasons",
        label: "Seasons",
        icon: Snowflake,
        desc: "Seasonal look, decoration and challenges: Auto, Off or Force",
        keywords: ["season", "theme", "winter", "snow", "challenges", "decoration"],
      },
      {
        href: "/admin/system",
        label: "System health",
        icon: Server,
        desc: "Database, cache and edge checks",
        keywords: ["status", "diagnostics"],
      },
      {
        href: "/admin/audit",
        label: "Audit log",
        icon: ScrollText,
        desc: "Every admin action, before and after",
        keywords: ["history", "log"],
      },
    ],
  },
];

/**
 * Old or duplicate paths and where they should go (permanent).
 * Kept here so the route map and the redirect list never drift apart;
 * next.config.ts can map these into `redirects()`.
 */
export const LEGACY_ROUTE_REDIRECTS: { source: string; destination: string }[] = [
  { source: "/rideshare", destination: ROUTES.rideshare },
  { source: "/ride-share", destination: ROUTES.rideshare },
  { source: "/housing", destination: ROUTES.housing },
  { source: "/housing-and-flats", destination: ROUTES.housing },
  { source: "/lost-and-found", destination: ROUTES.lostFound },
  { source: "/buy-and-sell", destination: ROUTES.buySell },
  { source: "/living/:path*", destination: ROUTES.board },
  { source: "/streak", destination: ROUTES.streaks },
  { source: "/discover", destination: ROUTES.explore },
  { source: "/search", destination: ROUTES.explore },
  { source: "/utilities", destination: ROUTES.board },
  { source: "/campus", destination: ROUTES.board },
  { source: "/hub", destination: ROUTES.board },
  { source: "/ecosystem", destination: ROUTES.more },
  ...["/random", "/gaming", "/atlas", "/capsule", "/ai", "/marketplace"].map((source) => ({
    source,
    destination: ROUTES.home,
  })),
  { source: "/dating", destination: ROUTES.match },
  { source: "/dating/discover", destination: ROUTES.match },
  { source: "/dating/:path(filters|likes|matches|requests|settings)", destination: `${ROUTES.match}/:path` },
];

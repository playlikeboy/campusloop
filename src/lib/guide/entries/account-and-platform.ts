import type { GuideEntry } from "../types";

const U = "2026-10-23";

export const ACCOUNT_AND_PLATFORM: GuideEntry[] = [
  {
    slug: "loop-points-and-streaks",
    title: "Loop Points and streaks",
    summary: "Earn Loop Points (LP) for helpful activity and keep a daily campus streak.",
    category: "Account & safety",
    audiences: ["Students", "Investors"],
    routes: [{ path: "/streaks", label: "Your streak" }],
    purpose:
      "Reward contributions that make the campus better: helpful posts, uploads, invites, and consistent daily participation with an interactive GitHub-style heatmap.",
    whyUse: [
      "Show your reputation on your profile.",
      "Reach milestones that show on your profile.",
      "Track your annual contribution heatmap on /streaks with Day 1 start counting.",
    ],
    howToUse: [
      "Post, comment, upload notes and invite friends to earn LP.",
      "Open /streaks to see your 52-week activity heatmap, current streak, and milestones.",
      "Come back daily to keep the flame alive and progress through milestone tiers.",
    ],
    useCases: [
      { who: "Student", scenario: "Uploads notes every week and becomes a top contributor on campus." },
    ],
    investorAngle:
      "Gamification aligns individual status with network health and gives retention levers that can be tuned and measured.",
    faq: [{ q: "Can I lose LP?", a: "LP can be removed for content that moderators take down." }],
    related: ["upload-notes", "invites-and-referrals"],
    keywords: ["Loop Points", "streak", "gamification"],
    essaySlug: "loop-points",
    updated: U,
  },
  {
    slug: "invites-and-referrals",
    title: "Invites and referrals",
    summary: "Invite classmates with your link and earn Loop Points when they join.",
    category: "Account & safety",
    audiences: ["Students", "Investors"],
    routes: [
      { path: "/invites", label: "Your invite link and top inviters" },
      { path: "/join", label: "Join via invite" },
    ],
    purpose: "Campus networks grow person to person. Referrals reward students who bring their friends.",
    whyUse: ["Your friends make your feed better.", "Earn LP for every verified signup."],
    howToUse: [
      "Open Invite friends from the menu, or the Points tab on your profile.",
      "Copy your link, send it on WhatsApp, or show the QR code.",
      "You earn 50 LP when a friend joins with a verified college email.",
      "See who invited the most students in your college, your country or everywhere under Top connectors.",
    ],
    useCases: [{ who: "Class rep", scenario: "Invites the whole section in the first week." }],
    investorAngle:
      "Referral loops drive low-cost acquisition and campus-by-campus density, the key to network effects.",
    faq: [
      { q: "Do invites work for other colleges?", a: "Yes, friends verify with their own college email." },
      {
        q: "My friend joined with a personal email. Do I get points?",
        a: "Yes, once they verify a college email. Until then they are in Campus Preview and do not count.",
      },
    ],
    related: ["loop-points-and-streaks", "getting-started"],
    keywords: ["invite friends", "referral"],
    updated: "2026-12-30",
  },
  {
    slug: "share-to-stories",
    title: "Share a post to your story",
    summary: "Turn any post, poll or confession into a story image for Instagram or WhatsApp.",
    category: "Account & safety",
    audiences: ["Students", "Investors"],
    routes: [{ path: "/feeds", label: "Feed" }],
    purpose: "A good post should travel. The share sheet makes a ready story image with a link back.",
    whyUse: [
      "One tap makes a 9:16 image sized for Instagram and WhatsApp stories.",
      "Friends who join from your shared link count as your invites.",
    ],
    howToUse: [
      "Tap Share on any post.",
      "Pick a colour, then send it to WhatsApp, share the image, or download it for your Instagram story.",
      "Anonymous posts stay anonymous: the image never shows a name or handle.",
    ],
    useCases: [{ who: "Class rep", scenario: "Shares a poll to the section WhatsApp group to get votes." }],
    investorAngle: "Every shared card is a free impression with a tracked link back to sign-up.",
    faq: [
      {
        q: "Does a shared confession show who wrote it?",
        a: "No. The image says Anonymous student and the college name only.",
      },
    ],
    related: ["invites-and-referrals", "loop-points-and-streaks"],
    keywords: ["share to Instagram story", "WhatsApp share", "story card"],
    updated: "2026-11-19",
  },
  {
    slug: "instagram-links",
    title: "Instagram links page",
    summary: "One page with every link from the CampusLoop Instagram bio.",
    category: "Account & safety",
    audiences: ["Students", "Investors"],
    routes: [{ path: "/ig", label: "Links from Instagram" }],
    purpose: "Visitors from Instagram get one short page: join, find your college, notes, events, courses.",
    whyUse: ["The fastest way from a reel to your college page.", "Works for students and for aspirants."],
    howToUse: ["Open the link in the CampusLoop Instagram bio.", "Tap Join with college email or pick a section."],
    useCases: [{ who: "Fresher", scenario: "Sees a reel, taps the bio link and finds their college in two taps." }],
    investorAngle: "Tagged links show which channel and which post each sign-up came from.",
    faq: [{ q: "Is the page only for Instagram?", a: "No, anyone can open it. Its links are tagged as Instagram." }],
    related: ["getting-started", "invites-and-referrals"],
    keywords: ["link in bio", "Instagram"],
    updated: "2026-11-19",
  },
  {
    slug: "notifications",
    title: "Notifications",
    summary:
      "In-app and push alerts for replies, matches, messages, orders and more, with per-type controls.",
    category: "Account & safety",
    audiences: ["Students"],
    routes: [
      { path: "/notifications", label: "Notifications" },
      { path: "/settings", label: "Notification settings" },
    ],
    purpose: "Tell you about things that need you, without spamming you.",
    whyUse: ["Know when someone replies, matches or messages.", "Mute what you do not care about."],
    howToUse: [
      "Open /notifications or tap the bell.",
      "Allow push when prompted (install the app on iOS first).",
      "Choose which types you get in Settings.",
    ],
    useCases: [{ who: "Student", scenario: "Mutes likes but keeps replies and matches." }],
    investorAngle: "Well-targeted notifications are the main re-engagement channel.",
    faq: [
      {
        q: "Why am I not getting push on iPhone?",
        a: "Install CampusLoop to your home screen first; iOS only allows push for installed web apps.",
      },
    ],
    related: ["install-the-app", "settings"],
    keywords: ["notifications", "push"],
    updated: U,
  },
  {
    slug: "privacy-and-anonymity",
    title: "Privacy and anonymity",
    summary:
      "Control what others see: anonymous posting, feed filters, blocks, private birthday, and location.",
    category: "Account & safety",
    audiences: ["Students", "Investors"],
    routes: [{ path: "/settings", label: "Settings & privacy" }],
    purpose: "Students only speak honestly when they control their identity and data.",
    whyUse: [
      "Post anonymously when you need to.",
      "Hide anonymous posts from your feed with one switch.",
      "Block anyone everywhere at once.",
    ],
    howToUse: [
      "Toggle anonymous when creating a post.",
      "Use the All & Anon / Public only switch in the menu to filter your feed.",
      "Block from any profile or chat. Blocks apply to feed, stories, chat, matching and suggestions.",
      "Manage date-of-birth privacy and other options in Settings.",
    ],
    useCases: [
      {
        who: "Student",
        scenario: "Blocks an ex, who then disappears from their feed, stories and match deck.",
      },
    ],
    privacy: [
      "Anonymous identity is sealed and only revealed to moderators for serious safety cases, with an audit log.",
      "Email, exact location and private date of birth are never shown to other students.",
      "Anonymous post authors are never recorded in behaviour data used for ranking.",
    ],
    investorAngle:
      "Privacy controls are what make verified identity and anonymity coexist, a combination competitors do not offer.",
    faq: [{ q: "Does blocking notify them?", a: "No." }],
    related: ["verification-and-safety", "confessions", "nearby-location"],
    keywords: ["privacy", "anonymous", "block user"],
    updated: U,
  },
  {
    slug: "verification-and-safety",
    title: "Verification, safety and moderation",
    summary:
      "College email verification, reporting, keyword filters and a moderation team keep CampusLoop safe.",
    category: "Account & safety",
    audiences: ["Students", "Investors", "Admins"],
    routes: [
      { path: "/safety", label: "Safety" },
      { path: "/help", label: "Help & FAQs" },
    ],
    purpose: "Trust is the product. Verification stops outsiders; moderation handles the rest.",
    whyUse: ["No fake profiles or outsiders.", "Harmful content is filtered and reviewed fast."],
    howToUse: [
      "Report any post, comment, profile or chat from its menu.",
      "Choose a reason; moderators review the queue.",
      "Block immediately if you feel unsafe.",
      "If your post is held, it is waiting for a moderator. Posts with too many links, short links or scam wording are held this way until you verify.",
    ],
    useCases: [
      { who: "Student", scenario: "Reports a harassing confession; it is removed and the author actioned." },
    ],
    privacy: [
      "Reports are confidential.",
      "Members under 18 stay out of Campus Match, Secret Crush, birthdays and people suggestions.",
      "Joining, sending an anonymous message and asking for a college run a Cloudflare check that you are a person. Most people never see it.",
    ],
    investorAngle:
      "Safety infrastructure (verification, filters, review queue, audit log) is costly to build and is a durable barrier to entry.",
    faq: [
      {
        q: "What happens after I report?",
        a: "Automated filters act first; a moderator reviews and can remove content or restrict accounts.",
      },
      {
        q: "How does CampusLoop stop spam accounts?",
        a: "An unverified member can post two links a week to sites we don't know, and six links in total. After that a moderator checks each post first. Links in posts carry no search ranking value, and a banned account loses its public page.",
      },
    ],
    related: ["privacy-and-anonymity", "admin-console", "verify-student-status"],
    keywords: ["safety", "report", "moderation", "spam", "held post"],
    essaySlug: "verification-safety",
    updated: "2026-12-30",
  },
  {
    slug: "verify-student-status",
    title: "Verified students and members",
    summary:
      "Anyone can join their college on CampusLoop. Verify with your college email or the GitHub Student Developer Pack to get the verified badge and unlock everything.",
    category: "Account & safety",
    audiences: ["Students", "Investors", "Admins"],
    routes: [
      { path: "/settings/verify", label: "Verify your student status" },
      { path: "/onboarding", label: "Onboarding" },
    ],
    purpose:
      "Many students don't trust a new app with their college email on day one. Members can join their real campus with any email, while the verified badge, Verified only feeds and admin controls keep the community trustworthy.",
    whyUse: [
      "Join your college with a personal email and use the normal app straight away.",
      "Verify later in one step: a link to your college inbox, or your GitHub Student Developer Pack status.",
      "Verified students get a highlighted badge next to their name everywhere, and the Verified only feed filter shows only them.",
    ],
    howToUse: [
      "Sign up with any email. In onboarding, search for your college and pick it. You join as an unverified member.",
      "Open Settings, then Verify your student status (/settings/verify).",
      "Choose Verify college email and open the link we send to your college inbox, or choose Verify with GitHub Student Pack and sign in with GitHub.",
      "Once verified, the badge appears next to your name and locked actions open up.",
      "If you tap something that needs verification, a Verify to unlock sheet shows both ways to verify.",
    ],
    useCases: [
      {
        who: "Student wary of sharing a college email",
        scenario: "Joins with gmail, posts and chats as a member, then verifies with the GitHub Student Pack a week later.",
      },
      {
        who: "Campus admin",
        scenario: "Sets a community to Only verified students can post, so announcements come from verified people.",
      },
    ],
    tips: [
      "Members still in Campus Preview see a Pick your college prompt. Nobody is moved to a college automatically.",
      "Community admins can turn on Only verified students can post in community settings.",
    ],
    privacy: [
      "GitHub verification reads only your GitHub username, id and student status. CampusLoop never stores your GitHub access token and revokes it after the check.",
      "One GitHub account can verify only one CampusLoop profile.",
      "Members show a small Not verified label on their profile and post author line. It is neutral, never a warning.",
    ],
    investorAngle:
      "Open membership grows the network while trust tiers keep verification valuable: admins tune what unverified members can do from one page, and verified status stays the signal that makes matching, anonymity and marketplaces safe.",
    faq: [
      {
        q: "What can members do without verifying?",
        a: "By default they can post, comment, vote, message, join communities, register for events, upload media, post stories and play. Anonymous posts, Campus Match, Secret Crush, creating communities and creating events need verification. Admins can change this.",
      },
      {
        q: "Are there other limits on members?",
        a: "Yes. Members have hourly limits on posts, comments, messages and votes, and their first posts may wait in the moderation queue before going live. Posts can hold two links a week to sites we don't know and six links in total; more than that waits for a moderator. Articles and comments with a link to an unknown site need a verified account.",
      },
      {
        q: "How does GitHub Student Pack verification work?",
        a: "You sign in with GitHub on /settings/verify. GitHub Education tells us whether your account has student status. If it does, your profile is verified.",
      },
    ],
    related: ["verification-and-safety", "settings", "admin-console"],
    keywords: ["verified badge", "verify student", "github student developer pack", "gmail", "unverified member"],
    essaySlug: "verification-safety",
    updated: "2026-12-30",
  },
  {
    slug: "settings",
    title: "Settings",
    summary: "Manage your profile, privacy, notifications, appearance and account.",
    category: "Account & safety",
    audiences: ["Students"],
    routes: [{ path: "/settings", label: "Settings" }],
    purpose: "One place to control your account.",
    whyUse: ["Change how you appear and what you receive."],
    howToUse: [
      "Open the menu and tap Settings & Privacy.",
      "Edit sections and save.",
      "Switch light or dark appearance from the menu.",
    ],
    useCases: [{ who: "Student", scenario: "Turns off email notifications and switches to dark mode." }],
    investorAngle: "Clear controls reduce churn from users who would otherwise leave rather than adjust.",
    faq: [{ q: "How do I sign out?", a: "Menu, then Sign out." }],
    related: ["notifications", "privacy-and-anonymity"],
    keywords: ["settings"],
    updated: U,
  },
  {
    slug: "install-the-app",
    title: "Install the app",
    summary: "Add CampusLoop to your home screen for a full-screen app with push notifications.",
    category: "Account & safety",
    audiences: ["Students"],
    routes: [{ path: "/feeds", label: "Any page" }],
    purpose: "Get an app-like experience without an app store.",
    whyUse: ["Opens full screen from your home screen.", "Required for push on iPhone."],
    howToUse: [
      "Android (Chrome): tap the install prompt or menu, then Install app.",
      "iPhone (Safari): tap Share, then Add to Home Screen.",
      "Desktop (Chrome or Edge): click the install icon in the address bar.",
    ],
    useCases: [{ who: "Student", scenario: "Installs it to get match and message alerts instantly." }],
    investorAngle: "A PWA avoids app-store friction and fees while keeping native-like retention.",
    faq: [{ q: "Is there a Play Store app?", a: "The web app installs directly; no store needed." }],
    related: ["notifications"],
    keywords: ["install app", "PWA"],
    updated: U,
  },
  {
    slug: "personalized-ranking",
    title: "How personalised ranking works",
    summary: "A plain-language explanation of how the feed, matches, notes and suggestions are ordered.",
    category: "Platform",
    audiences: ["Students", "Investors", "Developers"],
    routes: [
      { path: "/feeds", label: "Feed" },
      { path: "/matching", label: "Matches" },
      { path: "/academics", label: "Notes" },
    ],
    purpose: "Be transparent about the algorithms so students trust what they see.",
    whyUse: ["Understand why you see what you see.", "Know how to shape it."],
    howToUse: [
      "Feed (For You): recency, votes and replies (replies count more), your campus, people you follow or engage with, post types you engage with, types and authors you scroll past quickly (shown less), nearby campuses, a boost for new posts and new authors, and variety so one author cannot fill the screen.",
      "Latest: strictly newest first, no personalisation, with the same weekly limit per account so one person cannot fill it.",
      "Matches: shared interests, campus, branch and year, how likely the other person is to like you back, recent activity, distance, and fair exposure for less-seen profiles. Only mutual gender preferences are shown.",
      "Notes: your college, branch and semester, a confidence-based quality score, what similar students saved, freshness and exam season.",
      "People to follow: friends of friends, people you already engage with, shared interests, same campus or branch, and nearby students.",
      "Stories: unwatched first, then closeness and freshness.",
    ],
    useCases: [
      { who: "Student", scenario: "Wants fewer memes, so scrolls past them; For You adapts within days." },
    ],
    privacy: [
      "Ranking uses your own activity on CampusLoop. Anonymous authors are never recorded.",
      "Blocks are applied before ranking, so blocked people never appear.",
    ],
    investorAngle:
      "Ranking is measured, not guessed: a 50/50 experiment compares personalised and baseline ranking on skip rate, reading time and replies, visible to admins.",
    faq: [{ q: "Is there a chronological option?", a: "Yes, Latest." }],
    related: ["campus-feed", "campus-match", "academic-vault"],
    keywords: ["feed algorithm", "recommendation system", "how ranking works"],
    updated: "2026-12-28",
  },
  {
    slug: "developer-mcp",
    title: "Developer and MCP access",
    summary:
      "Connect CampusLoop to AI tools like Claude, Cursor and Windsurf with MCP, including publishing interactive articles with smart blocks.",
    category: "Platform",
    audiences: ["Developers", "Investors"],
    routes: [{ path: "/developer", label: "Developer portal" }],
    purpose:
      "Let students and builders use campus knowledge (notes, events, articles) inside their AI tools.",
    whyUse: [
      "Ask your AI assistant about your campus notes or events.",
      "Build tools on top of CampusLoop data.",
    ],
    howToUse: [
      "Open /developer.",
      "Generate a personal MCP API key.",
      "Add the CampusLoop MCP server and key to your AI client's config.",
      "For articles: call get_smart_blocks_spec, draft with smart blocks, check with validate_article_content, then create_article.",
    ],
    useCases: [{ who: "Developer", scenario: "Lets Claude search the Academic Vault while studying." }],
    privacy: ["Keys are personal and revocable; access follows your account's permissions."],
    investorAngle:
      "An open AI and API surface positions CampusLoop as campus infrastructure, not just an app.",
    faq: [{ q: "Is it free?", a: "Yes for personal use." }],
    related: ["academic-vault"],
    keywords: ["MCP", "API", "Claude", "developer"],
    updated: U,
  },
  {
    slug: "login-with-campusloop",
    title: "Login with CampusLoop",
    summary:
      "A sign-in button other websites and CampusLoop's own apps can add, like Login with Google, that can also confirm you are a verified college student.",
    category: "Platform",
    audiences: ["Students", "Developers", "Investors"],
    routes: [
      { path: "/oauth/authorize", label: "Sign-in and consent screen" },
      { path: "/settings/connected-apps", label: "Connected apps" },
      { path: "/developer/apps/new", label: "Register an app (developers)" },
      { path: "/developers", label: "Developer documentation" },
    ],
    purpose:
      'Student discounts, campus tools, hackathons and other apps all need to know "is this person a real student?". Login with CampusLoop answers that in one click, without the student uploading an ID card again, and without the site getting more than it needs.',
    whyUse: [
      "Sign in to other apps with your CampusLoop account instead of making a new password.",
      "Prove you're a verified student to get student-only offers, events and tools.",
      "You see exactly what an app asks for before you allow it, and can remove its access anytime.",
    ],
    howToUse: [
      "On a website, tap Login with CampusLoop.",
      "Sign in to CampusLoop if you aren't already.",
      "Read what the app wants (for example: your name and photo, and whether you're a verified student) and tap Allow, or Cancel.",
      "You go back to the app, signed in. Next time it's one tap, because you've already agreed.",
      "To see or remove apps, open Settings, Connected apps.",
      "Developers: open /developer, tap New app, add redirect URIs, and copy the client ID (and secret for server apps). Every scope works immediately. Use Copy prompt to let an AI coding agent set it up, or follow /developers/SKILL.md.",
    ],
    useCases: [
      {
        who: "Student",
        scenario: "Signs in to DSALoop with CampusLoop and keeps one account across our apps.",
      },
      {
        who: "Brand",
        scenario: "Gives a student discount only to people whose CampusLoop account is college-verified.",
      },
      {
        who: "Hackathon",
        scenario: "Restricts registration to verified students from participating colleges.",
      },
    ],
    privacy: [
      "Apps see only what you approve on the consent screen: at most your name, username, photo, email, college, branch, degree, year and verified-student status. Your phone number, birthday, gender, location, dating profile and anonymous posts are never shared with any app.",
      "Each app gets a different anonymous ID for you, so two apps can't match you up. CampusLoop's own apps share one ID.",
      "Apps never see your password. Sign-in uses the OpenID Connect standard with PKCE.",
      "Remove an app's access anytime; it is signed out on its next check.",
    ],
    investorAngle:
      "Identity is a network effect: every site that adds Login with CampusLoop sends new students to sign up and makes CampusLoop the default verified-student identity in India, a position other providers do not hold.",
    faq: [
      {
        q: "What does an app learn about me?",
        a: "Only what the consent screen lists, such as your name, photo, email, college and whether you're a verified student. Never your phone, birthday, gender, location or anonymous activity.",
      },
      {
        q: "Can an app post or message as me?",
        a: "No. Login with CampusLoop only shares profile information; it gives no posting or messaging access.",
      },
      {
        q: "Is it a standard I can use as a developer?",
        a: "Yes. It is a standard OpenID Connect provider with issuer https://campusloop.space, so libraries like Auth.js, Clerk, Supabase, Firebase and openid-client work with it. Docs, quickstarts, the JS SDK (https://campusloop.space/sdk/v1/campusloop.js) and official buttons are at /developers.",
      },
    ],
    related: ["developer-mcp", "verification-and-safety", "ecosystem-suite"],
    keywords: [
      "login with campusloop",
      "sign in with campusloop",
      "SKILL.md",
      "better auth",
      "AI agent setup",
      "student verification api",
      "verified student login",
      "OpenID Connect",
      "OAuth",
    ],
    updated: U,
  },
  {
    slug: "admin-console",
    title: "Admin console",
    summary:
      "Internal tools for the CampusLoop team: moderation, content, analytics, experiments and system health.",
    category: "Platform",
    audiences: ["Admins", "Investors"],
    routes: [{ path: "/admin", label: "Admin console (staff only)" }],
    purpose: "Run a safe, healthy platform at scale with a small team.",
    whyUse: [
      "Clear every pending request from one inbox.",
      "Curate the feed and broadcasts.",
      "Watch analytics, ranking experiments and system health.",
    ],
    howToUse: [
      "Requests: the Inbox shows everything waiting for a decision (posts held by the safety filter, student reports, college hub requests, new developer apps), with the review queue, reports, confessions and developer apps one click away.",
      "People & campuses: users, colleges, outreach and campus broadcasts.",
      "Content: posts, comments, study material, feed boosts, Reddit import and short links.",
      "Insights: analytics, ranking experiments, system health and the audit log.",
    ],
    useCases: [
      {
        who: "Moderator",
        scenario: "Clears the review queue each morning and checks the experiment dashboard weekly.",
      },
    ],
    privacy: ["Identity reveals for anonymous content are restricted and audit-logged."],
    investorAngle: "Operational tooling keeps cost per user low as campuses are added.",
    faq: [{ q: "Who can access it?", a: "Only CampusLoop staff with admin roles." }],
    related: ["verification-and-safety", "personalized-ranking"],
    keywords: ["admin", "moderation tools"],
    updated: U,
  },
  {
    slug: "ecosystem-suite",
    title: "More apps and tools",
    summary: "One page that lists every CampusLoop tool, plus our other apps DSALoop and baby.",
    category: "Platform",
    audiences: ["Students", "Developers", "Investors"],
    routes: [{ path: "/more", label: "More" }],
    purpose:
      "Keep interview prep, journaling and campus tools in their own places so the feed stays about your campus.",
    whyUse: [
      "Practise DSA problems on DSALoop.",
      "Keep a private journal on baby.",
      "Find Play, Campus Match, colleges and developer tools from one page.",
    ],
    howToUse: [
      "Tap More in the menu, or open /more.",
      "Scroll the groups: Learn, Campus, You and More.",
      "Tap a tool to open it. Other apps open in a new tab.",
    ],
    useCases: [
      { who: "Computer science student", scenario: "Practises DSA on DSALoop before placement season." },
      { who: "Student", scenario: "Writes a private journal on baby during mid-sems." },
    ],
    privacy: ["The More page shows nothing about you. Other apps have their own privacy policies."],
    investorAngle:
      "Several products on one verified account let CampusLoop serve students on careers, wellbeing and daily campus life, not only social posts.",
    faq: [
      {
        q: "Do I need a separate account for DSALoop or baby?",
        a: "No. Sign in with your CampusLoop account.",
      },
      { q: "Can I connect my own AI agents?", a: "Yes, through the Developer & MCP Portal at /developer." },
    ],
    related: ["developer-mcp", "getting-started"],
    keywords: ["more apps", "DSALoop", "baby", "campus apps", "campus tools"],
    updated: "2026-12-29",
  },
];

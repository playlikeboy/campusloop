import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { createdAt, id, updatedAt, userRoleEnum, userStatusEnum } from "./common";
import { institutions } from "./institutions";

export const userProfiles = pgTable(
  "user_profiles",
  {
    id: id(),
    userId: text("user_id").notNull(),
    username: text("username").notNull(),
    displayName: text("display_name").notNull(),
    officialName: text("official_name"),
    email: text("email"),
    avatarUrl: text("avatar_url"),
    bannerUrl: text("banner_url"),
    headline: text("headline"),
    institutionId: text("institution_id")
      .notNull()
      .references(() => institutions.id, { onDelete: "restrict" }),
    course: text("course"),
    branch: text("branch"),
    year: integer("year"),
    bio: text("bio"),
    gender: text("gender").default("MALE"),
    dob: text("dob"), // Format: YYYY-MM-DD
    isDobPrivate: boolean("is_dob_private").default(false).notNull(),
    interests: jsonb("interests").$type<string[]>().default(sql`'[]'::jsonb`).notNull(),
    photos: jsonb("photos").$type<string[]>().default(sql`'[]'::jsonb`).notNull(),
    targetInstitutionIds: jsonb("target_institution_ids")
      .$type<string[]>()
      .default(sql`'[]'::jsonb`)
      .notNull(),
    datingPreferences: jsonb("dating_preferences").$type<{
      gender?: "DEFAULT" | "MALE" | "FEMALE" | "ALL";
      scope?: "GLOBAL" | "CAMPUS";
      sort?: "COMPATIBILITY" | "RECENT" | "POPULAR";
      isEnabled?: boolean;
    }>(),
    onboardingCompleted: boolean("onboarding_completed").default(false).notNull(),
    role: userRoleEnum("role").default("STUDENT").notNull(),
    status: userStatusEnum("status").default("ACTIVE").notNull(),
    referralCount: integer("referral_count").default(0).notNull(),
    referredById: text("referred_by_id").references((): AnyPgColumn => userProfiles.id, {
      onDelete: "set null",
    }),
    points: integer("points").default(0).notNull(),
    anonymousUsername: text("anonymous_username"),
    feedVisibility: text("feed_visibility").default("ALL").notNull(),
    /**
     * Student social / coding / creative / professional links.
     * Shape: { platforms: Record<platformKey, username|url>, custom: [{label, url}] }
     * Catalogued in src/lib/account/social-links.ts — keys are whitelisted there.
     */
    socialLinks: jsonb("social_links")
      .$type<{ platforms?: Record<string, string>; custom?: { label: string; url: string }[] }>()
      .default(sql`'{"platforms":{},"custom":[]}'::jsonb`)
      .notNull(),
    /**
     * Heartbeat timestamp driving presence. "Online" is derived from this
     * being recent rather than stored as a boolean, so a closed tab, a lost
     * connection or a crashed worker all decay to offline on their own —
     * there is no stale "true" left behind for anyone to clean up.
     */
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
    isSeeded: boolean("is_seeded").default(false).notNull(),
    /**
     * Marks CampusLoop's own AI account (Loopy, src/lib/ai-buddy). It is always
     * shown with an "AI" badge and is left out of member counts, leaderboards,
     * people search, dating and every email or nudge audience.
     */
    isAi: boolean("is_ai").default(false).notNull(),
    /** Member setting: show posts by CampusLoop's AI personas in my feed. */
    showAiPosts: boolean("show_ai_posts").default(true).notNull(),
    isCollegeVerified: boolean("is_college_verified").default(false).notNull(),
    /**
     * How the verified badge was earned: 'college_email' | 'github_student' | 'admin'.
     * Null for unverified members. `isCollegeVerified` stays the single
     * "verified student" flag that every badge and filter reads; this column
     * only records the route (see src/lib/account/trust.ts).
     */
    verificationMethod: text("verification_method"),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    /** GitHub Student Developer Pack verification. The access token is never stored. */
    githubUserId: text("github_user_id"),
    githubLogin: text("github_login"),
    /**
     * CampusLoop Plus / Pro one-time pass (src/lib/plans). FREE, PLUS or PRO.
     * The pass is in force only while plan_expires_at is in the future; always
     * read it through activePlan() in src/lib/plans/catalog.ts.
     */
    plan: text("plan").default("FREE").notNull(),
    planExpiresAt: timestamp("plan_expires_at", { withTimezone: true }),
    /** Profile accent theme key (src/lib/plans/themes.ts). Applies while a pass is active. */
    profileTheme: text("profile_theme"),
    createdAt,
    updatedAt,
  },
  (table) => [
    uniqueIndex("user_profiles_user_id_idx").on(table.userId),
    uniqueIndex("user_profiles_username_idx").on(table.username),
    uniqueIndex("user_profiles_anon_username_idx").on(table.anonymousUsername),
    index("user_profiles_institution_idx").on(table.institutionId),
    index("user_profiles_points_idx").on(table.points),
    index("user_profiles_branch_idx").on(table.branch),
    index("user_profiles_last_seen_idx").on(table.lastSeenAt),
    index("user_profiles_is_seeded_idx").on(table.isSeeded),
    index("user_profiles_college_verified_idx").on(table.isCollegeVerified),
    // One GitHub account can verify only one CampusLoop profile.
    uniqueIndex("user_profiles_github_user_id_idx").on(table.githubUserId),
  ]
);

/**
 * Last known location per student, kept out of user_profiles on purpose: many
 * queries load whole profile rows (`with: { user: true }`), and coordinates must
 * never ride along. Read only through src/server/geo/location.ts.
 * - IP: city-level from Cloudflare geo, refreshed automatically.
 * - GPS: explicit browser opt-in, rounded to ~1 km before storage.
 */
export const userLocations = pgTable(
  "user_locations",
  {
    profileId: text("profile_id")
      .primaryKey()
      .references(() => userProfiles.id, { onDelete: "cascade" }),
    source: text("source").notNull(), // "IP" | "GPS"
    country: text("country"),
    region: text("region"),
    city: text("city"),
    latitude: doublePrecision("latitude"),
    longitude: doublePrecision("longitude"),
    accuracyM: integer("accuracy_m"),
    gpsUpdatedAt: timestamp("gps_updated_at", { withTimezone: true }),
    updatedAt,
  },
  (table) => [index("user_locations_lat_lng_idx").on(table.latitude, table.longitude)]
);

export const blocks = pgTable(
  "blocks",
  {
    id: id(),
    blockerId: text("blocker_id")
      .notNull()
      .references(() => userProfiles.id, { onDelete: "cascade" }),
    blockedUserId: text("blocked_user_id")
      .notNull()
      .references(() => userProfiles.id, { onDelete: "cascade" }),
    createdAt,
  },
  (table) => [uniqueIndex("blocks_blocker_blocked_idx").on(table.blockerId, table.blockedUserId)]
);

export const follows = pgTable(
  "follows",
  {
    id: id(),
    followerId: text("follower_id")
      .notNull()
      .references(() => userProfiles.id, { onDelete: "cascade" }),
    followingId: text("following_id")
      .notNull()
      .references(() => userProfiles.id, { onDelete: "cascade" }),
    /**
     * True when the reverse edge also exists — i.e. the two students follow
     * each other and are "friends". Denormalized so friend lists and counts
     * are a single indexed scan instead of a self-join against follows.
     * Maintained by followUser / unfollowUser in src/server/social/follows.ts.
     */
    isMutual: boolean("is_mutual").default(false).notNull(),
    createdAt,
  },
  (table) => [
    uniqueIndex("follows_follower_following_idx").on(table.followerId, table.followingId),
    // Reverse covering index: lets the mutual-edge lookup be index-only.
    index("follows_following_follower_idx").on(table.followingId, table.followerId),
    // Keyset pagination for the follower / following list pages
    index("follows_following_created_idx").on(table.followingId, table.createdAt),
    index("follows_follower_created_idx").on(table.followerId, table.createdAt),
    // Partial index — the friends list only ever scans mutual edges
    index("follows_mutual_created_idx").on(table.followerId, table.createdAt).where(sql`${table.isMutual}`),
  ]
);

/**
 * Web Push endpoints registered by a student's browsers. One row per device;
 * the endpoint is the natural key, and a 404/410 from the push service means
 * the subscription is dead and the row should be deleted.
 */
export const pushSubscriptions = pgTable(
  "push_subscriptions",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => userProfiles.id, { onDelete: "cascade" }),
    endpoint: text("endpoint").notNull(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    userAgent: text("user_agent"),
    failureCount: integer("failure_count").default(0).notNull(),
    createdAt,
    updatedAt,
  },
  (table) => [
    uniqueIndex("push_subscriptions_endpoint_idx").on(table.endpoint),
    index("push_subscriptions_user_idx").on(table.userId),
  ]
);

/**
 * Expo push tokens from the Android app (one row per install). The token is
 * the natural key: registering it again moves it to the current account.
 * Rows are pruned when Expo answers DeviceNotRegistered.
 * Created by drizzle/manual/0012_device_push_tokens.sql.
 */
export const devicePushTokens = pgTable(
  "device_push_tokens",
  {
    id: id(),
    profileId: text("profile_id")
      .notNull()
      .references(() => userProfiles.id, { onDelete: "cascade" }),
    expoToken: text("expo_token").notNull(),
    platform: text("platform").default("android").notNull(), // android | ios
    createdAt,
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("device_push_tokens_expo_token_idx").on(table.expoToken),
    index("device_push_tokens_profile_idx").on(table.profileId),
  ]
);

/**
 * Anonymous identity vault. Maps a pseudonym handle to the AES-256-GCM
 * sealed profile id of the real author. Deliberately has NO foreign key to
 * user_profiles, so no SQL join can deanonymize content — resolution requires
 * ANON_VAULT_SECRET and is restricted to audited ADMIN-only server actions.
 */
export const anonIdentityVault = pgTable(
  "anon_identity_vault",
  {
    id: id(),
    handle: text("handle").notNull(),
    sealedIdentity: text("sealed_identity").notNull(),
    createdAt,
    updatedAt,
  },
  (table) => [uniqueIndex("anon_identity_vault_handle_idx").on(table.handle)]
);

export type UserProfile = typeof userProfiles.$inferSelect;
export type NewUserProfile = typeof userProfiles.$inferInsert;
export type Follow = typeof follows.$inferSelect;
export type NewFollow = typeof follows.$inferInsert;
export type PushSubscription = typeof pushSubscriptions.$inferSelect;
export type NewPushSubscription = typeof pushSubscriptions.$inferInsert;
export type AnonIdentityVaultEntry = typeof anonIdentityVault.$inferSelect;
export type NewAnonIdentityVaultEntry = typeof anonIdentityVault.$inferInsert;

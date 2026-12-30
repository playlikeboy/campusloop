"use server";

import { randomUUID } from "node:crypto";
import { and, desc, eq, or, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { getDb } from "@/server/db";
import { communities, communityMembers, communityWebhooks, posts, userProfiles } from "@/server/db/schema";
import { hexclaveServerApp } from "@/server/auth/hexclave";
import { notifyCommunityJoinApproved, notifyCommunityJoinRequest } from "@/server/communities/community-notifications";
import { assertCapability } from "@/server/auth/trust-server";
import { adjustCommunityPoints, COMMUNITY_JOIN_POINTS } from "@/server/social/social-points";
import { isMemberAdvert, LOOKS_LIKE_ADVERT } from "@/server/moderation/member-spam";
import { assertNotSanctioned } from "@/server/auth/user-sanctions";

export interface CreateCommunityInput {
  name: string;
  slug?: string;
  description?: string;
  category?: string;
  privacy?: "PUBLIC" | "PRIVATE" | "UNLISTED";
  allowAnonymousPosts?: boolean;
  rules?: string; // JSON stringified array of { title: string, description: string }
  avatarUrl?: string;
  bannerUrl?: string;
}

export interface UpdateCommunitySettingsInput {
  id: string;
  name?: string;
  description?: string;
  category?: string;
  privacy?: "PUBLIC" | "PRIVATE" | "UNLISTED";
  allowAnonymousPosts?: boolean;
  /** Only verified students can post in this community. */
  verifiedOnlyPosting?: boolean;
  rules?: string;
  avatarUrl?: string;
  bannerUrl?: string;
}

function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, "")
    .replace(/[\s_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export async function createCommunity(input: CreateCommunityInput) {
  const user = await hexclaveServerApp.getUser();
  if (!user) throw new Error("Not authenticated");

  const name = input.name?.trim();
  if (!name) {
    throw new Error("Community name cannot be empty");
  }

  const db = getDb();
  const profile = await db.query.userProfiles.findFirst({
    where: eq(userProfiles.userId, user.id),
  });

  if (!profile) throw new Error("Profile not found");
  await assertNotSanctioned(profile);
  await assertCapability(profile, "create_community");
  if (isMemberAdvert(profile, name, input.description, input.rules)) throw new Error(LOOKS_LIKE_ADVERT);

  const baseSlug = input.slug?.trim() ? slugify(input.slug) : slugify(name);
  const randomSuffix = Math.random().toString(36).substring(2, 6);
  const uniqueSlug = `${baseSlug}-${randomSuffix}`;
  const inviteCode = `join_${Math.random().toString(36).substring(2, 10)}`;

  try {
    const [newComm] = await db
      .insert(communities)
      .values({
        name,
        slug: uniqueSlug,
        description: input.description?.trim() || null,
        category: input.category || "General",
        privacy: input.privacy || "PUBLIC",
        allowAnonymousPosts: input.allowAnonymousPosts ?? true,
        rules: input.rules || null,
        avatarUrl: input.avatarUrl || null,
        bannerUrl: input.bannerUrl || null,
        creatorId: profile.id,
        inviteCode,
        points: 100, // Founding bonus
      })
      .returning();

    // Auto-join the creator as ADMIN
    await db.insert(communityMembers).values({
      communityId: newComm.id,
      userId: profile.id,
      role: "ADMIN",
      status: "ACTIVE",
    });

    // Reward creator with +100 LP
    await db
      .update(userProfiles)
      .set({ points: sql`${userProfiles.points} + 100` })
      .where(eq(userProfiles.id, profile.id));

    revalidatePath("/communities");
    return newComm;
  } catch (error) {
    if ((error as { code?: string }).code === "23505") {
      throw new Error("A community with this name or slug already exists. Please choose a different name.");
    }
    throw error;
  }
}

export async function updateCommunitySettings(input: UpdateCommunitySettingsInput) {
  const user = await hexclaveServerApp.getUser();
  if (!user) throw new Error("Not authenticated");

  const db = getDb();
  const profile = await db.query.userProfiles.findFirst({
    where: eq(userProfiles.userId, user.id),
  });

  if (!profile) throw new Error("Profile not found");
  await assertNotSanctioned(profile);

  // Verify that user is the creator or an ADMIN
  const membership = await db.query.communityMembers.findFirst({
    where: and(
      eq(communityMembers.communityId, input.id),
      eq(communityMembers.userId, profile.id),
      eq(communityMembers.role, "ADMIN"),
      eq(communityMembers.status, "ACTIVE")
    ),
  });

  const comm = await db.query.communities.findFirst({
    where: eq(communities.id, input.id),
  });

  if (!comm) throw new Error("Community not found");
  if (comm.creatorId !== profile.id && !membership) {
    throw new Error("Only community admins can modify community settings");
  }
  if (isMemberAdvert(profile, input.name, input.description, input.rules)) throw new Error(LOOKS_LIKE_ADVERT);

  const [updated] = await db
    .update(communities)
    .set({
      name: input.name ? input.name.trim() : comm.name,
      description: input.description !== undefined ? input.description?.trim() : comm.description,
      category: input.category || comm.category,
      privacy: input.privacy || comm.privacy,
      allowAnonymousPosts: input.allowAnonymousPosts ?? comm.allowAnonymousPosts,
      verifiedOnlyPosting: input.verifiedOnlyPosting ?? comm.verifiedOnlyPosting,
      rules: input.rules !== undefined ? input.rules : comm.rules,
      avatarUrl: input.avatarUrl !== undefined ? input.avatarUrl : comm.avatarUrl,
      bannerUrl: input.bannerUrl !== undefined ? input.bannerUrl : comm.bannerUrl,
      updatedAt: new Date(),
    })
    .where(eq(communities.id, input.id))
    .returning();

  revalidatePath(`/communities/${input.id}`);
  revalidatePath(`/communities/${input.id}/settings`);
  return updated;
}

export async function joinCommunity(communityId: string) {
  const user = await hexclaveServerApp.getUser();
  if (!user) throw new Error("Not authenticated");

  const db = getDb();
  const profile = await db.query.userProfiles.findFirst({
    where: eq(userProfiles.userId, user.id),
  });

  if (!profile) throw new Error("Profile not found");
  await assertNotSanctioned(profile);
  await assertCapability(profile, "join_community");

  const comm = await db.query.communities.findFirst({
    where: eq(communities.id, communityId),
  });

  if (!comm) throw new Error("Community not found");

  // Check if already a member or requested
  const existing = await db.query.communityMembers.findFirst({
    where: and(eq(communityMembers.communityId, communityId), eq(communityMembers.userId, profile.id)),
  });

  if (existing) {
    // A ban is kept: toggling must not delete the row and let the member rejoin.
    if (existing.status === "BANNED") throw new Error("You are banned from this community");
    // Leave community / cancel request
    await db
      .delete(communityMembers)
      .where(and(eq(communityMembers.communityId, communityId), eq(communityMembers.userId, profile.id)));
    // An ACTIVE member's join gave the community points; take them back so
    // leave-and-rejoin cannot farm them.
    if (existing.status === "ACTIVE") {
      await adjustCommunityPoints(communityId, -COMMUNITY_JOIN_POINTS);
    }

    revalidatePath(`/communities/${communityId}`);
    revalidatePath("/communities");
    return { joined: false, status: "NONE" };
  } else {
    // Join community: for PRIVATE groups, status is PENDING; for PUBLIC or UNLISTED, status is ACTIVE
    const initialStatus = comm.privacy === "PRIVATE" ? "PENDING" : "ACTIVE";

    await db.insert(communityMembers).values({
      communityId,
      userId: profile.id,
      role: "MEMBER",
      status: initialStatus,
    });

    if (initialStatus === "PENDING") {
      await notifyCommunityJoinRequest(comm, profile);
    }

    // Reward community with +15 LP on new active member join
    if (initialStatus === "ACTIVE") {
      await db
        .update(communities)
        .set({ points: sql`${communities.points} + 15` })
        .where(eq(communities.id, communityId));
    }

    revalidatePath(`/communities/${communityId}`);
    revalidatePath("/communities");
    return { joined: initialStatus === "ACTIVE", status: initialStatus };
  }
}

export async function approveJoinRequest(communityId: string, targetUserId: string) {
  const user = await hexclaveServerApp.getUser();
  if (!user) throw new Error("Not authenticated");

  const db = getDb();
  const profile = await db.query.userProfiles.findFirst({
    where: eq(userProfiles.userId, user.id),
  });

  if (!profile) throw new Error("Profile not found");
  await assertNotSanctioned(profile);

  // Verify caller is ADMIN or creator
  const comm = await db.query.communities.findFirst({
    where: eq(communities.id, communityId),
  });
  if (!comm) throw new Error("Community not found");

  const callerMembership = await db.query.communityMembers.findFirst({
    where: and(
      eq(communityMembers.communityId, communityId),
      eq(communityMembers.userId, profile.id),
      eq(communityMembers.role, "ADMIN"),
      eq(communityMembers.status, "ACTIVE")
    ),
  });

  if (comm.creatorId !== profile.id && !callerMembership) {
    throw new Error("Unauthorized to approve member requests");
  }

  const [approved] = await db
    .update(communityMembers)
    .set({ status: "ACTIVE" })
    .where(
      and(
        eq(communityMembers.communityId, communityId),
        eq(communityMembers.userId, targetUserId),
        eq(communityMembers.status, "PENDING")
      )
    )
    .returning({ userId: communityMembers.userId });

  // Only a real PENDING -> ACTIVE change earns points and a notification, so a
  // double-tap cannot farm LP or ping the student twice.
  if (!approved) {
    revalidatePath(`/communities/${communityId}/members`);
    return { success: true };
  }

  await notifyCommunityJoinApproved(comm, targetUserId, profile.id);

  // Award +15 LP to community
  await db
    .update(communities)
    .set({ points: sql`${communities.points} + 15` })
    .where(eq(communities.id, communityId));

  revalidatePath(`/communities/${communityId}/members`);
  return { success: true };
}

export async function rejectJoinRequest(communityId: string, targetUserId: string) {
  const user = await hexclaveServerApp.getUser();
  if (!user) throw new Error("Not authenticated");

  const db = getDb();
  const profile = await db.query.userProfiles.findFirst({
    where: eq(userProfiles.userId, user.id),
  });

  if (!profile) throw new Error("Profile not found");
  await assertNotSanctioned(profile);

  // Same rule as approving: only the creator or an admin may decline.
  const comm = await db.query.communities.findFirst({ where: eq(communities.id, communityId) });
  if (!comm) throw new Error("Community not found");
  const callerMembership = await db.query.communityMembers.findFirst({
    where: and(
      eq(communityMembers.communityId, communityId),
      eq(communityMembers.userId, profile.id),
      eq(communityMembers.role, "ADMIN"),
      eq(communityMembers.status, "ACTIVE")
    ),
  });
  if (comm.creatorId !== profile.id && !callerMembership) {
    throw new Error("Unauthorized to decline member requests");
  }

  await db
    .delete(communityMembers)
    .where(
      and(
        eq(communityMembers.communityId, communityId),
        eq(communityMembers.userId, targetUserId),
        eq(communityMembers.status, "PENDING")
      )
    );

  revalidatePath(`/communities/${communityId}/members`);
  return { success: true };
}

export async function recordCommunityInviteShare(communityId: string) {
  const user = await hexclaveServerApp.getUser();
  if (!user) return { success: false };

  const db = getDb();
  const profile = await db.query.userProfiles.findFirst({
    where: eq(userProfiles.userId, user.id),
  });

  if (!profile) return { success: false };

  // Reward user +10 LP for sharing community link
  await db
    .update(userProfiles)
    .set({ points: sql`${userProfiles.points} + 10` })
    .where(eq(userProfiles.id, profile.id));

  // Reward community +10 LP
  await db
    .update(communities)
    .set({ points: sql`${communities.points} + 10` })
    .where(eq(communities.id, communityId));

  return { success: true, pointsAwarded: 10 };
}

export interface CreateCommunityWebhookInput {
  communityId: string;
  name: string;
  botName?: string;
  avatarUrl?: string;
}

export async function getCommunityWebhooks(communityId: string) {
  const user = await hexclaveServerApp.getUser();
  if (!user) throw new Error("Not authenticated");

  const db = getDb();
  const profile = await db.query.userProfiles.findFirst({
    where: eq(userProfiles.userId, user.id),
  });
  if (!profile) throw new Error("Profile not found");
  await assertNotSanctioned(profile);

  const comm = await db.query.communities.findFirst({
    where: or(eq(communities.id, communityId), eq(communities.slug, communityId)),
  });
  if (!comm) throw new Error("Community not found");

  const isCreator = comm.creatorId === profile.id;
  const adminMembership = await db.query.communityMembers.findFirst({
    where: and(
      eq(communityMembers.communityId, comm.id),
      eq(communityMembers.userId, profile.id),
      eq(communityMembers.role, "ADMIN"),
      eq(communityMembers.status, "ACTIVE")
    ),
  });

  if (!isCreator && !adminMembership) {
    throw new Error("Unauthorized: Only community admins can manage webhooks");
  }

  const webhooks = await db.query.communityWebhooks.findMany({
    where: eq(communityWebhooks.communityId, comm.id),
    orderBy: [desc(communityWebhooks.createdAt)],
  });

  return webhooks;
}

export async function createCommunityWebhook(input: CreateCommunityWebhookInput) {
  const user = await hexclaveServerApp.getUser();
  if (!user) throw new Error("Not authenticated");

  const name = input.name?.trim();
  if (!name) throw new Error("Webhook name is required");

  const db = getDb();
  const profile = await db.query.userProfiles.findFirst({
    where: eq(userProfiles.userId, user.id),
  });
  if (!profile) throw new Error("Profile not found");
  await assertNotSanctioned(profile);

  const comm = await db.query.communities.findFirst({
    where: or(eq(communities.id, input.communityId), eq(communities.slug, input.communityId)),
  });
  if (!comm) throw new Error("Community not found");

  const isCreator = comm.creatorId === profile.id;
  const adminMembership = await db.query.communityMembers.findFirst({
    where: and(
      eq(communityMembers.communityId, comm.id),
      eq(communityMembers.userId, profile.id),
      eq(communityMembers.role, "ADMIN"),
      eq(communityMembers.status, "ACTIVE")
    ),
  });

  if (!isCreator && !adminMembership) {
    throw new Error("Unauthorized: Only community admins can create webhooks");
  }

  const token = `cl_wh_${randomUUID().replace(/-/g, "")}`;

  const [newWebhook] = await db
    .insert(communityWebhooks)
    .values({
      communityId: comm.id,
      name,
      token,
      botName: input.botName?.trim() || "CampusBot",
      avatarUrl: input.avatarUrl?.trim() || null,
      isActive: true,
      createdById: profile.id,
      postsCount: 0,
    })
    .returning();

  revalidatePath(`/communities/${comm.slug || comm.id}/settings`);
  return newWebhook;
}

export async function toggleCommunityWebhook(webhookId: string, isActive: boolean) {
  const user = await hexclaveServerApp.getUser();
  if (!user) throw new Error("Not authenticated");

  const db = getDb();
  const profile = await db.query.userProfiles.findFirst({
    where: eq(userProfiles.userId, user.id),
  });
  if (!profile) throw new Error("Profile not found");
  await assertNotSanctioned(profile);

  const webhook = await db.query.communityWebhooks.findFirst({
    where: eq(communityWebhooks.id, webhookId),
  });
  if (!webhook) throw new Error("Webhook not found");

  const comm = await db.query.communities.findFirst({
    where: eq(communities.id, webhook.communityId),
  });
  if (!comm) throw new Error("Community not found");

  const isCreator = comm.creatorId === profile.id;
  const adminMembership = await db.query.communityMembers.findFirst({
    where: and(
      eq(communityMembers.communityId, comm.id),
      eq(communityMembers.userId, profile.id),
      eq(communityMembers.role, "ADMIN"),
      eq(communityMembers.status, "ACTIVE")
    ),
  });

  if (!isCreator && !adminMembership) {
    throw new Error("Unauthorized");
  }

  const [updated] = await db
    .update(communityWebhooks)
    .set({
      isActive,
      updatedAt: new Date(),
    })
    .where(eq(communityWebhooks.id, webhookId))
    .returning();

  revalidatePath(`/communities/${comm.slug || comm.id}/settings`);
  return updated;
}

export async function regenerateCommunityWebhookToken(webhookId: string) {
  const user = await hexclaveServerApp.getUser();
  if (!user) throw new Error("Not authenticated");

  const db = getDb();
  const profile = await db.query.userProfiles.findFirst({
    where: eq(userProfiles.userId, user.id),
  });
  if (!profile) throw new Error("Profile not found");
  await assertNotSanctioned(profile);

  const webhook = await db.query.communityWebhooks.findFirst({
    where: eq(communityWebhooks.id, webhookId),
  });
  if (!webhook) throw new Error("Webhook not found");

  const comm = await db.query.communities.findFirst({
    where: eq(communities.id, webhook.communityId),
  });
  if (!comm) throw new Error("Community not found");

  const isCreator = comm.creatorId === profile.id;
  const adminMembership = await db.query.communityMembers.findFirst({
    where: and(
      eq(communityMembers.communityId, comm.id),
      eq(communityMembers.userId, profile.id),
      eq(communityMembers.role, "ADMIN"),
      eq(communityMembers.status, "ACTIVE")
    ),
  });

  if (!isCreator && !adminMembership) {
    throw new Error("Unauthorized");
  }

  const newToken = `cl_wh_${randomUUID().replace(/-/g, "")}`;

  const [updated] = await db
    .update(communityWebhooks)
    .set({
      token: newToken,
      updatedAt: new Date(),
    })
    .where(eq(communityWebhooks.id, webhookId))
    .returning();

  revalidatePath(`/communities/${comm.slug || comm.id}/settings`);
  return updated;
}

export async function deleteCommunityWebhook(webhookId: string) {
  const user = await hexclaveServerApp.getUser();
  if (!user) throw new Error("Not authenticated");

  const db = getDb();
  const profile = await db.query.userProfiles.findFirst({
    where: eq(userProfiles.userId, user.id),
  });
  if (!profile) throw new Error("Profile not found");
  await assertNotSanctioned(profile);

  const webhook = await db.query.communityWebhooks.findFirst({
    where: eq(communityWebhooks.id, webhookId),
  });
  if (!webhook) throw new Error("Webhook not found");

  const comm = await db.query.communities.findFirst({
    where: eq(communities.id, webhook.communityId),
  });
  if (!comm) throw new Error("Community not found");

  const isCreator = comm.creatorId === profile.id;
  const adminMembership = await db.query.communityMembers.findFirst({
    where: and(
      eq(communityMembers.communityId, comm.id),
      eq(communityMembers.userId, profile.id),
      eq(communityMembers.role, "ADMIN"),
      eq(communityMembers.status, "ACTIVE")
    ),
  });

  if (!isCreator && !adminMembership) {
    throw new Error("Unauthorized");
  }

  await db.delete(communityWebhooks).where(eq(communityWebhooks.id, webhookId));

  revalidatePath(`/communities/${comm.slug || comm.id}/settings`);
  return { success: true };
}

export async function sendTestCommunityWebhookPost(webhookId: string) {
  const user = await hexclaveServerApp.getUser();
  if (!user) throw new Error("Not authenticated");

  const db = getDb();
  const profile = await db.query.userProfiles.findFirst({
    where: eq(userProfiles.userId, user.id),
  });
  if (!profile) throw new Error("Profile not found");
  await assertNotSanctioned(profile);

  const webhook = await db.query.communityWebhooks.findFirst({
    where: eq(communityWebhooks.id, webhookId),
  });
  if (!webhook) throw new Error("Webhook not found");

  const comm = await db.query.communities.findFirst({
    where: eq(communities.id, webhook.communityId),
  });
  if (!comm) throw new Error("Community not found");

  const adminMembership = await db.query.communityMembers.findFirst({
    where: and(
      eq(communityMembers.communityId, comm.id),
      eq(communityMembers.userId, profile.id),
      eq(communityMembers.role, "ADMIN"),
      eq(communityMembers.status, "ACTIVE")
    ),
  });
  if (comm.creatorId !== profile.id && !adminMembership) throw new Error("Unauthorized");
  if (isMemberAdvert(profile, webhook.name, webhook.botName)) throw new Error(LOOKS_LIKE_ADVERT);

  const postId = randomUUID();

  const [newPost] = await db
    .insert(posts)
    .values({
      id: postId,
      authorId: profile.id,
      pseudonym: `[Bot] ${webhook.botName}`,
      institutionId: profile.institutionId,
      type: "NORMAL",
      scope: "CAMPUS",
      isAnonymous: false,
      title: "Test post",
      body: `Test post from the **${webhook.name}** webhook in **c/${comm.name}**. If you can see this, the webhook works.`,
      communityId: comm.id,
      status: "PUBLISHED",
      riskScore: 0,
    })
    .returning();

  await db
    .update(communityWebhooks)
    .set({
      postsCount: sql`${communityWebhooks.postsCount} + 1`,
      lastUsedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(communityWebhooks.id, webhook.id));

  revalidatePath(`/communities/${comm.slug || comm.id}`);
  return { success: true, postId: newPost.id };
}

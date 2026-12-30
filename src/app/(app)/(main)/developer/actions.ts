"use server";

import { randomUUID } from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { getDb } from "@/server/db";
import { userMcpKeys, userProfiles } from "@/server/db/schema";
import { hexclaveServerApp } from "@/server/auth/hexclave";
import { authenticateMcpKey } from "@/server/mcp/auth";
import { handleMcpJsonRpc } from "@/server/mcp/server";

export async function getUserMcpKeys() {
  const user = await hexclaveServerApp.getUser();
  if (!user) throw new Error("Not authenticated");

  const db = getDb();
  const profile = await db.query.userProfiles.findFirst({
    where: eq(userProfiles.userId, user.id),
  });
  if (!profile) throw new Error("Student profile not found");

  const keys = await db.query.userMcpKeys.findMany({
    where: eq(userMcpKeys.userId, profile.id),
    orderBy: [desc(userMcpKeys.createdAt)],
  });

  return keys;
}

export async function createMcpKey(name?: string) {
  const user = await hexclaveServerApp.getUser();
  if (!user) throw new Error("Not authenticated");

  const db = getDb();
  const profile = await db.query.userProfiles.findFirst({
    where: eq(userProfiles.userId, user.id),
  });
  if (!profile) throw new Error("Student profile not found");

  // Limit keys per student to 5
  const existingCount = await db.query.userMcpKeys.findMany({
    where: eq(userMcpKeys.userId, profile.id),
    columns: { id: true },
  });
  if (existingCount.length >= 5) {
    throw new Error("Maximum of 5 MCP API keys allowed per account. Please delete or rotate an unused key.");
  }

  const generatedKey = `cl_mcp_${randomUUID().replace(/-/g, "")}`;
  const keyName =
    (typeof name === "string" ? name.trim() : "").slice(0, 80) || `IDE Key #${existingCount.length + 1}`;

  const [newKey] = await db
    .insert(userMcpKeys)
    .values({
      userId: profile.id,
      name: keyName,
      key: generatedKey,
      isActive: true,
      permissions: ["read", "write", "chat", "exclusive"],
      requestsCount: 0,
    })
    .returning();

  revalidatePath("/developer");
  revalidatePath("/settings");
  return newKey;
}

export async function toggleMcpKey(keyId: string, isActive: boolean) {
  const user = await hexclaveServerApp.getUser();
  if (!user) throw new Error("Not authenticated");

  const db = getDb();
  const profile = await db.query.userProfiles.findFirst({
    where: eq(userProfiles.userId, user.id),
  });
  if (!profile) throw new Error("Student profile not found");

  const [updated] = await db
    .update(userMcpKeys)
    .set({
      isActive,
      updatedAt: new Date(),
    })
    .where(and(eq(userMcpKeys.id, keyId), eq(userMcpKeys.userId, profile.id)))
    .returning();

  revalidatePath("/developer");
  return updated;
}

export async function regenerateMcpKey(keyId: string) {
  const user = await hexclaveServerApp.getUser();
  if (!user) throw new Error("Not authenticated");

  const db = getDb();
  const profile = await db.query.userProfiles.findFirst({
    where: eq(userProfiles.userId, user.id),
  });
  if (!profile) throw new Error("Student profile not found");

  const newSecret = `cl_mcp_${randomUUID().replace(/-/g, "")}`;

  const [updated] = await db
    .update(userMcpKeys)
    .set({
      key: newSecret,
      updatedAt: new Date(),
    })
    .where(and(eq(userMcpKeys.id, keyId), eq(userMcpKeys.userId, profile.id)))
    .returning();

  revalidatePath("/developer");
  return updated;
}

export async function deleteMcpKey(keyId: string) {
  const user = await hexclaveServerApp.getUser();
  if (!user) throw new Error("Not authenticated");

  const db = getDb();
  const profile = await db.query.userProfiles.findFirst({
    where: eq(userProfiles.userId, user.id),
  });
  if (!profile) throw new Error("Student profile not found");

  await db.delete(userMcpKeys).where(and(eq(userMcpKeys.id, keyId), eq(userMcpKeys.userId, profile.id)));

  revalidatePath("/developer");
  return { success: true };
}

export async function testExecuteMcpTool(keyString: string, toolName: string, args: Record<string, unknown>) {
  const startTime = Date.now();
  try {
    const user = await hexclaveServerApp.getUser();
    if (!user) throw new Error("Not authenticated");
    if (typeof keyString !== "string" || !keyString.trim()) {
      throw new Error("Select one of your MCP keys first");
    }
    if (typeof toolName !== "string" || !toolName.trim() || toolName.length > 160) {
      throw new Error("Choose a valid MCP tool");
    }
    if (!args || typeof args !== "object" || Array.isArray(args)) {
      throw new Error("Tool arguments must be a JSON object");
    }

    const db = getDb();
    const profile = await db.query.userProfiles.findFirst({
      where: eq(userProfiles.userId, user.id),
    });
    if (!profile) throw new Error("Student profile not found");

    const ownedKey = await db.query.userMcpKeys.findFirst({
      where: and(eq(userMcpKeys.userId, profile.id), eq(userMcpKeys.key, keyString.trim())),
    });
    if (!ownedKey || !ownedKey.isActive) {
      throw new Error("Choose an active key owned by your account");
    }

    const context = await authenticateMcpKey(ownedKey.key, "CampusLoop Playground");
    const response = await handleMcpJsonRpc(
      {
        jsonrpc: "2.0",
        id: "playground-test",
        method: "tools/call",
        params: {
          name: toolName.trim(),
          arguments: args,
        },
      },
      context
    );

    const latencyMs = Date.now() - startTime;
    return {
      success: !response.error,
      latencyMs,
      response,
    };
  } catch (err: unknown) {
    const latencyMs = Date.now() - startTime;
    return {
      success: false,
      latencyMs,
      error: err instanceof Error ? err.message : "Execution error",
    };
  }
}

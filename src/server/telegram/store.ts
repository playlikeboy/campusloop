/**
 * Server state for the bot. The last welcome message id lives in Neon
 * (`platform_settings`, one row per chat). Join times and the welcome claim
 * live in Upstash Redis with a TTL; without Redis, join times are unknown
 * (the 24h rule is skipped) and the claim falls back to this isolate's memory.
 */

import { eq } from "drizzle-orm";
import { getDb } from "@/server/db";
import { platformSettings } from "@/server/db/schema";
import { getRedis } from "@/server/platform/redis";
import type { TelegramStore } from "./handler";

const JOIN_TTL_SEC = 24 * 60 * 60;
const CLAIM_TTL_SEC = 10 * 60;

const welcomeKey = (chatId: number) => `telegram:last_welcome:${chatId}`;
const joinKey = (chatId: number, userId: number) => `tg:joined:${chatId}:${userId}`;
const claimKey = (chatId: number, userId: number) => `tg:welcomed:${chatId}:${userId}`;

const memoryClaims = new Map<string, number>();

export function createServerTelegramStore(): TelegramStore {
  return {
    async getLastWelcome(chatId) {
      try {
        const row = await getDb().query.platformSettings.findFirst({ where: eq(platformSettings.key, welcomeKey(chatId)) });
        const id = Number(row?.value);
        return Number.isInteger(id) && id > 0 ? id : null;
      } catch {
        return null;
      }
    },

    async setLastWelcome(chatId, messageId) {
      const value = String(messageId);
      try {
        await getDb()
          .insert(platformSettings)
          .values({ key: welcomeKey(chatId), value, updatedAt: new Date() })
          .onConflictDoUpdate({ target: platformSettings.key, set: { value, updatedAt: new Date() } });
      } catch (error) {
        console.warn("[telegram] could not save last welcome id:", error instanceof Error ? error.message : "unknown");
      }
    },

    async markJoined(chatId, userId) {
      try {
        await getRedis()?.set(joinKey(chatId, userId), Date.now(), { ex: JOIN_TTL_SEC });
      } catch {
        // Best effort.
      }
    },

    async isRecentJoiner(chatId, userId) {
      const redis = getRedis();
      if (!redis) return null;
      try {
        return (await redis.exists(joinKey(chatId, userId))) === 1;
      } catch {
        return null;
      }
    },

    async claimWelcome(chatId, userId) {
      const key = claimKey(chatId, userId);
      const redis = getRedis();
      if (redis) {
        try {
          return (await redis.set(key, 1, { nx: true, ex: CLAIM_TTL_SEC })) === "OK";
        } catch {
          // Fall through to memory.
        }
      }
      const now = Date.now();
      for (const [k, expires] of memoryClaims) if (expires <= now) memoryClaims.delete(k);
      if (memoryClaims.has(key)) return false;
      memoryClaims.set(key, now + CLAIM_TTL_SEC * 1000);
      return true;
    },
  };
}

import { and, count, eq, gte } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/server/db";
import { askBlocks, askMessages, askSettings, userProfiles } from "@/server/db/schema";
import { decideAskRateLimit, moderateAskMessage, validateAskBody } from "@/lib/ask/rules";
import { askSenderHash, notifyAskMessage } from "@/server/ask/server";
import { runInBackground } from "@/server/platform/background";
import { logAdminEvent } from "@/server/telegram/admin-log";
import { sendTelegramDmAlert } from "@/server/telegram/dm-alerts";
import { runSafetyCheck } from "@/server/moderation/rules";
import { cleanInviteCode } from "@/lib/referrals/invite";
import { verifyHuman } from "@/server/security/turnstile";
import { getCachedAuthUser, getCachedBareProfile } from "@/server/platform/server-cache";

export const dynamic = "force-dynamic";

const json = (body: Record<string, unknown>, status = 200) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } });

/**
 * Sends one anonymous message to `/ask/<username>`. No login needed.
 * The sender stays anonymous: only a salted hash of IP + user agent is kept,
 * for rate limits and the owner's block button.
 */
export async function POST(req: Request, { params }: { params: Promise<{ username: string }> }) {
  const { username: raw } = await params;
  const username = cleanInviteCode(raw);
  if (!username) return json({ error: "This link doesn't exist." }, 404);

  const data = (await req.json().catch(() => ({}))) as { body?: unknown; humanToken?: unknown };
  const valid = validateAskBody(data.body);
  if (!valid.ok) return json({ error: valid.error }, 400);
  const human = await verifyHuman(data.humanToken, "ask");
  if (!human.ok) return json({ error: human.error }, 403);

  const db = getDb();
  const [owner] = await db
    .select({
      id: userProfiles.id,
      userId: userProfiles.userId,
      status: userProfiles.status,
      onboarded: userProfiles.onboardingCompleted,
      enabled: askSettings.enabled,
      promptId: askSettings.promptId,
    })
    .from(userProfiles)
    .leftJoin(askSettings, eq(askSettings.profileId, userProfiles.id))
    .where(eq(userProfiles.username, username))
    .limit(1);

  if (!owner || owner.status !== "ACTIVE" || !owner.onboarded) return json({ error: "This link doesn't exist." }, 404);
  if (!owner.enabled) return json({ error: "This link is turned off." }, 410);

  const viewer = await getCachedAuthUser();
  if (viewer && viewer.id === owner.userId) return json({ error: "You can't send a message to yourself." }, 400);
  // A signed-in sender who is not active (suspended, banned) can't use the link either.
  if (viewer) {
    const viewerProfile = await getCachedBareProfile(viewer.id);
    if (viewerProfile && viewerProfile.status !== "ACTIVE") return json({ error: "Your account can't send messages." }, 403);
  }

  const senderHash = askSenderHash(req);
  const now = Date.now();
  const [blocked, [senderCount], [recipientCount]] = await Promise.all([
    db
      .select({ id: askBlocks.id })
      .from(askBlocks)
      .where(and(eq(askBlocks.recipientId, owner.id), eq(askBlocks.senderHash, senderHash)))
      .limit(1),
    db
      .select({ n: count() })
      .from(askMessages)
      .where(and(eq(askMessages.senderHash, senderHash), gte(askMessages.createdAt, new Date(now - 3_600_000)))),
    db
      .select({ n: count() })
      .from(askMessages)
      .where(and(eq(askMessages.recipientId, owner.id), gte(askMessages.createdAt, new Date(now - 86_400_000)))),
  ]);

  const rate = decideAskRateLimit({
    senderLastHour: Number(senderCount?.n ?? 0),
    recipientLastDay: Number(recipientCount?.n ?? 0),
  });
  if (!rate.ok) {
    return json(
      {
        error:
          rate.reason === "sender"
            ? "You've sent a lot of messages. Try again in an hour."
            : "This inbox is full for today. Try again tomorrow.",
      },
      429
    );
  }

  // A blocked sender gets the normal reply; nothing is stored or delivered.
  if (blocked.length > 0) return json({ ok: true });

  const decision = moderateAskMessage(runSafetyCheck({ body: valid.body }), valid.body);
  if (decision.action === "reject") {
    return json({ error: "This message can't be sent. Threats and bullying are not allowed on CampusLoop." }, 400);
  }

  await db.insert(askMessages).values({
    recipientId: owner.id,
    body: valid.body,
    promptId: owner.promptId ?? "anon",
    status: decision.action === "hide" ? "HIDDEN" : "RECEIVED",
    riskScore: decision.riskScore,
    senderHash,
  });

  if (decision.action === "deliver") {
    runInBackground(notifyAskMessage(owner.id), "ask notify");
    // Count only: no body, no sender.
    logAdminEvent({ type: "ask", recipientId: owner.id });
    sendTelegramDmAlert(owner.id, "ask");
  }

  return json({ ok: true });
}

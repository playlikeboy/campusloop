/**
 * Scheduled official polls. Called by the Telegram cron every 15 minutes
 * (POST /api/cron/telegram?task=tick).
 *
 * Per platform, at most one poll per IST day: the first tick of the day plans
 * a time (11:00-21:30 IST) and a kind with the epsilon-greedy learner, the
 * first tick after that time posts it. Polls close after 24h; Telegram polls
 * get stopPoll and a one-line result in the same topic. Product-research
 * results also go to the Campusloop Logs group (#poll).
 *
 * App polls are posted only from the official account (OFFICIAL_ACCOUNT_USERNAME,
 * default "campusloop"). If that profile does not exist, app polls are skipped.
 */

import { and, eq, gte, isNull, lt, sql } from "drizzle-orm";
import { getDb } from "@/server/db";
import { platformSettings, pollOptions, pollResults, posts, pollVotes, userProfiles } from "@/server/db/schema";
import { sendAdminLog } from "@/server/telegram/admin-log";
import { createTelegramApi, type TelegramApi } from "@/server/telegram/api";
import { TELEGRAM_GROUP_CHAT_ID, telegramAppUrl } from "@/server/telegram/config";
import { escapeHtml } from "@/server/telegram/messages";
import { type BankPoll, bankPoll, type PollPlatform } from "./bank";
import {
  chooseSlot,
  istDateOf,
  istHourOf,
  NO_REPEAT_DAYS,
  pickPoll,
  type Rng,
  type SlotStat,
  scheduledAt,
} from "./learning";

const DAY_MS = 86_400_000;
const PLATFORMS: PollPlatform[] = ["telegram", "app"];

interface Plan {
  at: string;
  bankId: string;
  kind: string;
  explored: boolean;
  posted: boolean;
}

const planKey = (platform: PollPlatform, istDate: string) => `polls:plan:${platform}:${istDate}`;

async function readPlan(key: string): Promise<Plan | null> {
  const row = await getDb().query.platformSettings.findFirst({ where: eq(platformSettings.key, key) });
  try {
    return row ? (JSON.parse(row.value) as Plan) : null;
  } catch {
    return null;
  }
}

async function writePlan(key: string, plan: Plan): Promise<void> {
  const value = JSON.stringify(plan);
  await getDb()
    .insert(platformSettings)
    .values({ key, value, updatedAt: new Date() })
    .onConflictDoUpdate({ target: platformSettings.key, set: { value, updatedAt: new Date() } });
}

export async function loadSlotStats(): Promise<SlotStat[]> {
  const rows = await getDb()
    .select({
      kind: pollResults.kind,
      hour: pollResults.hourIst,
      platform: pollResults.platform,
      polls: sql<number>`count(*)::int`,
      votes: sql<number>`coalesce(sum(${pollResults.totalVoters}), 0)::int`,
    })
    .from(pollResults)
    .where(sql`${pollResults.closedAt} is not null`)
    .groupBy(pollResults.kind, pollResults.hourIst, pollResults.platform);
  return rows.map((r) => ({ ...r, kind: r.kind as SlotStat["kind"], polls: Number(r.polls), votes: Number(r.votes) }));
}

async function recentBankIds(platform: PollPlatform, now: Date): Promise<Set<string>> {
  const rows = await getDb()
    .select({ bankId: pollResults.bankId })
    .from(pollResults)
    .where(and(eq(pollResults.platform, platform), gte(pollResults.postedAt, new Date(now.getTime() - NO_REPEAT_DAYS * DAY_MS))));
  return new Set(rows.map((r) => r.bankId));
}

export async function findOfficialAccount() {
  const username = (process.env.OFFICIAL_ACCOUNT_USERNAME || "campusloop").toLowerCase();
  return getDb().query.userProfiles.findFirst({
    where: eq(userProfiles.username, username),
    columns: { id: true, institutionId: true, username: true },
  });
}

async function postTelegram(api: TelegramApi, poll: BankPoll, chatId: number): Promise<boolean> {
  const sent = await api.call<{ message_id: number; poll?: { id: string } }>("sendPoll", {
    chat_id: chatId,
    question: poll.question,
    options: poll.options.map((text) => ({ text })),
    is_anonymous: true,
    ...(poll.thread ? { message_thread_id: poll.thread } : {}),
  });
  if (!sent?.poll?.id) return false;
  await getDb()
    .insert(pollResults)
    .values({
      bankId: poll.id,
      kind: poll.kind,
      platform: "telegram",
      hourIst: istHourOf(new Date()),
      telegramPollId: sent.poll.id,
      telegramChatId: chatId,
      telegramMessageId: sent.message_id,
      telegramThreadId: poll.thread ?? null,
      optionCounts: poll.options.map((text) => ({ text, votes: 0 })),
    });
  return true;
}

async function postApp(poll: BankPoll): Promise<boolean> {
  const official = await findOfficialAccount();
  if (!official?.institutionId) {
    console.warn("[polls] no official account; app poll skipped");
    return false;
  }
  const db = getDb();
  const [post] = await db
    .insert(posts)
    .values({
      authorId: official.id,
      institutionId: official.institutionId,
      type: "POLL",
      scope: "GLOBAL",
      body: poll.question,
      isAnonymous: false,
      status: "PUBLISHED",
    })
    .returning({ id: posts.id });
  await db.insert(pollOptions).values(poll.options.map((text) => ({ postId: post.id, text })));
  await db.insert(pollResults).values({
    bankId: poll.id,
    kind: poll.kind,
    platform: "app",
    hourIst: istHourOf(new Date()),
    postId: post.id,
    optionCounts: poll.options.map((text) => ({ text, votes: 0 })),
  });
  return true;
}

/** Live counts for an app poll post, in bank order. */
export async function appPollCounts(postId: string): Promise<{ counts: Array<{ text: string; votes: number }>; total: number }> {
  const rows = await getDb()
    .select({ text: pollOptions.text, votes: sql<number>`count(${pollVotes.id})::int` })
    .from(pollOptions)
    .leftJoin(pollVotes, eq(pollVotes.optionId, pollOptions.id))
    .where(eq(pollOptions.postId, postId))
    .groupBy(pollOptions.id, pollOptions.text, pollOptions.createdAt)
    .orderBy(pollOptions.createdAt);
  const counts = rows.map((r) => ({ text: r.text, votes: Number(r.votes) }));
  return { counts, total: counts.reduce((a, c) => a + c.votes, 0) };
}

/** "Maggi at 2am 54% · Chai at 6am 31% · …" */
export function resultLine(counts: Array<{ text: string; votes: number }>, total: number): string {
  if (total === 0) return "No votes";
  return [...counts]
    .sort((a, b) => b.votes - a.votes)
    .map((c) => `${c.text} ${Math.round((c.votes / total) * 100)}%`)
    .join(" · ");
}

async function closeDue(api: TelegramApi | null, now: Date): Promise<number> {
  const db = getDb();
  const due = await db
    .select()
    .from(pollResults)
    .where(and(isNull(pollResults.closedAt), lt(pollResults.postedAt, new Date(now.getTime() - DAY_MS))));
  for (const run of due) {
    const poll = bankPoll(run.bankId);
    let counts = run.optionCounts;
    let total = run.totalVoters;
    if (run.platform === "telegram" && api && run.telegramChatId && run.telegramMessageId) {
      const stopped = await api.call<{ options: Array<{ text: string; voter_count: number }>; total_voter_count: number }>(
        "stopPoll",
        { chat_id: run.telegramChatId, message_id: run.telegramMessageId }
      );
      if (stopped) {
        counts = stopped.options.map((o) => ({ text: o.text, votes: o.voter_count }));
        total = stopped.total_voter_count;
      }
    } else if (run.platform === "app" && run.postId) {
      const live = await appPollCounts(run.postId);
      counts = live.counts.length ? live.counts : counts;
      total = live.total;
    }
    await db.update(pollResults).set({ optionCounts: counts, totalVoters: total, closedAt: now }).where(eq(pollResults.id, run.id));

    if (run.platform === "telegram" && api && run.telegramChatId && poll) {
      const appRun = await db.query.pollResults.findFirst({
        where: and(eq(pollResults.bankId, run.bankId), eq(pollResults.platform, "app")),
        columns: { postId: true },
      });
      const link = appRun?.postId
        ? telegramAppUrl(`/post/${appRun.postId}`, "group", "poll_result")
        : telegramAppUrl("/feeds", "group", "poll_result");
      await api.sendMessage(
        run.telegramChatId,
        {
          text: `📊 <b>${escapeHtml(poll.question)}</b> ${escapeHtml(resultLine(counts, total))} (${total} votes). <a href="${escapeHtml(link)}">Full results on CampusLoop</a>`,
        },
        { message_thread_id: run.telegramThreadId ?? undefined, reply_to_message_id: run.telegramMessageId ?? undefined }
      );
      await db.update(pollResults).set({ resultPostedAt: now }).where(eq(pollResults.id, run.id));
    }

    if (poll?.kind === "research") {
      await sendAdminLog(
        [
          `🗳 <b>Poll closed · ${run.platform}</b>`,
          `❓ ${escapeHtml(poll.question)}`,
          ...counts.map((c) => `• ${escapeHtml(c.text)}: ${c.votes}`),
          `👥 ${total} voters`,
          `🛡 <a href="https://campusloop.space/admin/polls">all poll results</a>`,
          "#poll",
        ].join("\n")
      );
    }
  }
  return due.length;
}

export interface TickResult {
  planned: string[];
  posted: string[];
  closed: number;
}

export async function runPollsTick(options: { now?: Date; rng?: Rng; groupChatId?: number } = {}): Promise<TickResult> {
  const now = options.now ?? new Date();
  const rng = options.rng ?? Math.random;
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const api = token ? createTelegramApi(token) : null;
  const istDate = istDateOf(now);
  const result: TickResult = { planned: [], posted: [], closed: 0 };
  const stats = await loadSlotStats();

  for (const platform of PLATFORMS) {
    if (platform === "telegram" && !api) continue;
    const key = planKey(platform, istDate);
    let plan = await readPlan(key);
    if (!plan) {
      const choice = chooseSlot(stats, platform, rng);
      const poll = pickPoll(platform, choice.kind, await recentBankIds(platform, now), rng);
      if (!poll) continue;
      plan = {
        at: scheduledAt(istDate, choice.hour, rng).toISOString(),
        bankId: poll.id,
        kind: poll.kind,
        explored: choice.explored,
        posted: false,
      };
      await writePlan(key, plan);
      result.planned.push(`${platform}:${poll.id}@${plan.at}`);
    }
    if (plan.posted || now.getTime() < Date.parse(plan.at)) continue;
    const poll = bankPoll(plan.bankId);
    if (!poll) continue;
    // Mark first so an overlapping tick cannot post twice.
    await writePlan(key, { ...plan, posted: true });
    const ok =
      platform === "telegram" && api
        ? await postTelegram(api, poll, options.groupChatId ?? TELEGRAM_GROUP_CHAT_ID)
        : await postApp(poll);
    if (ok) result.posted.push(`${platform}:${poll.id}`);
  }

  result.closed = await closeDue(api, now);
  return result;
}

/** Telegram `poll` update: keep live counts for our polls. */
export async function recordTelegramPoll(poll: {
  id: string;
  options: Array<{ text: string; voter_count: number }>;
  total_voter_count: number;
}): Promise<void> {
  await getDb()
    .update(pollResults)
    .set({
      optionCounts: poll.options.map((o) => ({ text: o.text, votes: o.voter_count })),
      totalVoters: poll.total_voter_count,
    })
    .where(eq(pollResults.telegramPollId, poll.id));
}

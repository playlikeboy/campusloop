import "server-only";

import { and, eq, gte, inArray, isNotNull, like, or } from "drizzle-orm";
import { getDb } from "@/server/db";
import { aiBuddyActions, events, posts } from "@/server/db/schema";
import { askLoopy, describeAttempts } from "./ask";
import { stableFraction } from "./pacing";
import {
  CAMPUS_EVENT_TYPES,
  OPPORTUNITY_EVENT_TYPES,
  type Persona,
  PERSONAS,
  systemPromptFor,
} from "./personas";
import { type BuddyContext, buildFeatures, SITE } from "./request";
import { isBehaviourOn, isPersonaOn, istDayKey } from "./settings";
import { getAiProfiles, getBuddySettings, hasAnyAction, logAction } from "./store";

/** IST posting window. */
const WINDOW_START_MIN = 10 * 60;
const WINDOW_END_MIN = 22 * 60;
/** A slot missed by more than this is dropped, not posted late. */
const LATE_LIMIT_MS = 2 * 60 * 60 * 1000;

export type Slot = { key: string; at: Date };

/**
 * A persona's posting times for one IST day: 1-3 random times between 10:00
 * and 22:00 IST, fixed per persona and day (so every cron run agrees).
 */
export function personaSlots(persona: Pick<Persona, "id" | "postsPerDay">, day: string): Slot[] {
  const [min, max] = persona.postsPerDay;
  if (max <= 0) return [];
  const count = min + Math.floor(stableFraction(`${persona.id}:${day}:n`) * (max - min + 1));
  const span = WINDOW_END_MIN - WINDOW_START_MIN;
  const minutes: number[] = [];
  for (let i = 0; i < count; i++) {
    // Spread slots over equal parts of the window so two never land together.
    const part = span / count;
    minutes.push(Math.round(WINDOW_START_MIN + part * i + stableFraction(`${persona.id}:${day}:${i}`) * part));
  }
  return minutes.map((m, i) => {
    const hh = String(Math.floor(m / 60)).padStart(2, "0");
    const mm = String(m % 60).padStart(2, "0");
    return { key: `${persona.id}:${day}:${i}`, at: new Date(`${day}T${hh}:${mm}:00+05:30`) };
  });
}

const fmt = (d: Date | null | undefined) =>
  d
    ? d.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })
    : null;

/** A listed event this persona hasn't posted about yet. Scout: opportunities; Dot: campus events. */
async function nextRealListing(persona: Persona, now: Date) {
  const types = persona.postSource === "opportunities" ? OPPORTUNITY_EVENT_TYPES : CAMPUS_EVENT_TYPES;
  const db = getDb();
  const posted = await db
    .select({ detail: aiBuddyActions.detail })
    .from(aiBuddyActions)
    .where(and(eq(aiBuddyActions.persona, persona.id), eq(aiBuddyActions.kind, "PERSONA_POST"), like(aiBuddyActions.detail, "event:%")));
  const seen = new Set(posted.map((p) => p.detail?.split(" ")[0]?.slice(6)).filter(Boolean) as string[]);
  const rows = await db
    .select({
      id: events.id,
      slug: events.slug,
      title: events.title,
      eventType: events.eventType,
      startDate: events.startDate,
      registrationDeadline: events.registrationDeadline,
      venue: events.venue,
      clubName: events.clubName,
    })
    .from(events)
    .where(
      and(
        eq(events.status, "PUBLISHED"),
        eq(events.visibility, "PUBLIC"),
        inArray(events.eventType, types),
        or(gte(events.startDate, now), and(isNotNull(events.registrationDeadline), gte(events.registrationDeadline, now)))
      )
    )
    .orderBy(events.startDate)
    .limit(30);
  return rows.find((r) => !seen.has(r.id)) ?? null;
}

export async function sweepPersonaPosts({ now = new Date(), dryRun = false } = {}) {
  const planned: { persona: string; slot: string; at: string; action: string }[] = [];
  const settings = await getBuddySettings({ fresh: true });
  if (!isBehaviourOn(settings, "personaPosts")) return { posted: 0, planned };
  const profiles = await getAiProfiles();
  const day = istDayKey(now);
  let posted = 0;

  for (const persona of PERSONAS) {
    if (persona.postSource === "none" || !isPersonaOn(settings, persona.id)) continue;
    const profile = profiles.get(persona.id);
    if (!profile) continue;

    for (const slot of personaSlots(persona, day)) {
      if (slot.at > now) continue;
      if (await hasAnyAction({ kind: "PERSONA_POST", refId: slot.key })) continue;
      if (now.getTime() - slot.at.getTime() > LATE_LIMIT_MS) {
        planned.push({ persona: persona.id, slot: slot.key, at: slot.at.toISOString(), action: "missed" });
        if (!dryRun) await logAction({ kind: "PERSONA_POST", status: "SKIPPED", persona: persona.id, refId: slot.key, detail: "slot missed" });
        continue;
      }

      const context: BuddyContext = {
        features: buildFeatures().slice(0, 12),
        today: now.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", weekday: "long", day: "numeric", month: "long" }),
      };
      let detail: string | null = null;
      if (persona.postSource === "opportunities" || persona.postSource === "events") {
        const listing = await nextRealListing(persona, now);
        if (!listing) {
          planned.push({ persona: persona.id, slot: slot.key, at: slot.at.toISOString(), action: "skip: nothing real to post" });
          if (!dryRun) await logAction({ kind: "PERSONA_POST", status: "SKIPPED", persona: persona.id, refId: slot.key, detail: "no listing" });
          continue;
        }
        const item = {
          title: listing.title,
          type: listing.eventType,
          when: fmt(listing.startDate) ?? "",
          url: `${SITE}/events/${listing.slug || listing.id}`,
          organiser: listing.clubName,
        };
        if (persona.postSource === "opportunities") {
          context.opportunity = { ...item, deadline: fmt(listing.registrationDeadline) };
        } else {
          context.event = { ...item, venue: listing.venue };
        }
        detail = `event:${listing.id}`;
      }

      planned.push({ persona: persona.id, slot: slot.key, at: slot.at.toISOString(), action: "post" });
      if (dryRun) continue;

      const outcome = await askLoopy({
        mode: "persona_post",
        system: systemPromptFor(persona),
        context,
        text: "Write your post for today.",
      });
      if (!outcome.ok || outcome.skip) {
        await logAction({
          kind: "PERSONA_POST",
          status: outcome.ok ? "SKIPPED" : "FAILED",
          persona: persona.id,
          refId: slot.key,
          detail: outcome.ok ? "model chose to skip" : describeAttempts(outcome),
          usage: outcome.usage,
          costUsd: outcome.costUsd,
        });
        continue;
      }

      const [post] = await getDb()
        .insert(posts)
        .values({
          authorId: profile.id,
          institutionId: profile.institutionId,
          type: "NORMAL",
          scope: "GLOBAL",
          body: outcome.reply,
          status: "PUBLISHED",
          isSeeded: false,
        })
        .returning({ id: posts.id });
      await logAction({
        kind: "PERSONA_POST",
        persona: persona.id,
        threadId: post.id,
        chainId: `p:${post.id}`,
        depth: 0,
        refId: slot.key,
        refUrl: `/post/${post.id}`,
        outputPreview: outcome.reply,
        detail: [detail, describeAttempts(outcome)].filter(Boolean).join(" "),
        usage: outcome.usage,
        costUsd: outcome.costUsd,
        provider: outcome.provider,
        model: outcome.model,
      });
      posted += 1;
    }
  }
  return { posted, planned };
}

/** Exposed for the admin page: today's slots per persona. */
export function todaysSchedule(now = new Date()) {
  const day = istDayKey(now);
  return PERSONAS.filter((p) => p.postSource !== "none").map((p) => ({ id: p.id, slots: personaSlots(p, day) }));
}


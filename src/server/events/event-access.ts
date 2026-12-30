import { and, eq, or, type SQL } from "drizzle-orm";
import { type Event, events } from "@/server/db/schema";

/**
 * Who may see an event and whose campus it is for. The website, the phone API,
 * search and both MCP servers ask here, so no door shows more than another.
 */

/** The profile that asks. Nothing means a visitor who is not signed in. */
export type EventViewer = { id: string; institutionId: string | null; role?: string | null } | null | undefined;

export type EventAccess = { ok: true } | { ok: false; status: 403 | 404; error: string };

export const PRIVATE_EVENT_ERROR = "This event is private to the host campus community.";

const ALL_CAMPUSES = "ALL";

function runsEvent(event: Pick<Event, "organizerProfileId">, viewer: EventViewer): boolean {
  return Boolean(viewer && (viewer.id === event.organizerProfileId || viewer.role === "ADMIN"));
}

/** A private event belongs to its host campus, its organizer and the site admins. */
export function isPrivateFor(
  event: Pick<Event, "visibility" | "organizerProfileId" | "institutionId">,
  viewer: EventViewer
): boolean {
  if (event.visibility !== "PRIVATE" || runsEvent(event, viewer)) return false;
  return viewer?.institutionId !== event.institutionId;
}

/**
 * May this person open the event by its id or link? An unlisted event opens for
 * everyone who has the link. A draft does not exist for anyone but its organizer.
 */
export function eventAccess(
  event: Pick<Event, "status" | "visibility" | "organizerProfileId" | "institutionId">,
  viewer: EventViewer
): EventAccess {
  if (event.status !== "PUBLISHED" && !runsEvent(event, viewer)) {
    return { ok: false, status: 404, error: "Event not found" };
  }
  if (isPrivateFor(event, viewer)) {
    return { ok: false, status: 403, error: PRIVATE_EVENT_ERROR };
  }
  return { ok: true };
}

/** The events a person finds in a list or in search. Never a draft, not even their own. */
export function listedEventsWhere(viewer: EventViewer): SQL | undefined {
  const published = eq(events.status, "PUBLISHED");
  if (viewer?.role === "ADMIN") return published;
  if (!viewer?.institutionId) return and(published, eq(events.visibility, "PUBLIC"));
  return and(
    published,
    or(
      eq(events.visibility, "PUBLIC"),
      and(eq(events.visibility, "PRIVATE"), eq(events.institutionId, viewer.institutionId)),
      eq(events.organizerProfileId, viewer.id)
    )
  );
}

/**
 * Is the event open to students of this campus? An empty list means the host
 * campus: the event form stored "my college only" that way.
 */
export function isOpenToCampus(
  event: Pick<Event, "eligibleInstitutionIds" | "institutionId">,
  institutionId: string | null
): boolean {
  const listed = [event.eligibleInstitutionIds ?? ALL_CAMPUSES].flat();
  const allowed = listed.length > 0 ? listed : [event.institutionId];
  return allowed.includes(ALL_CAMPUSES) || (institutionId !== null && allowed.includes(institutionId));
}

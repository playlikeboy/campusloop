import { randomUUID } from "node:crypto";
import { and, eq, ne, or, sql } from "drizzle-orm";
import { getDb } from "@/server/db";
import {
  type Event,
  type EventRegistration,
  eventRegistrations,
  events,
  type NewEventRegistration,
} from "@/server/db/schema";
import { type EventViewer, isOpenToCampus, isPrivateFor, PRIVATE_EVENT_ERROR } from "./event-access";

/** What the person sends with a registration. It comes from outside, so every field is checked here. */
export type RegistrationInput = Partial<
  Record<"registrationType" | "teamName" | "teamMembers" | "contactPhone" | "notes", unknown>
>;

type Refusal = {
  ok: false;
  status: 400 | 403 | 404 | 409;
  body: {
    error: string;
    code?: "CAPACITY_EXCEEDED";
    currentParticipants?: number;
    maxParticipants?: number;
    spotsRemaining?: number;
  };
};

export type RegistrationResult =
  | { ok: true; isNew: boolean; event: Event; registration: NewEventRegistration }
  | Refusal;

type Entry = { isTeam: boolean; teamName: string | null; teamMembers: unknown[]; people: number };

const refuse = (
  status: Refusal["status"],
  error: string,
  details: Omit<Refusal["body"], "error"> = {}
): Refusal => ({ ok: false, status, body: { error, ...details } });

const text = (value: unknown): string | null => (typeof value === "string" ? value.trim() || null : null);

/** The reason nobody can register now, or null while registration is open. */
function whyClosed(event: Event): string | null {
  if (event.status === "CANCELLED") return "This event has been cancelled.";
  if (event.status === "COMPLETED") return "This event has already ended.";
  if (event.status !== "PUBLISHED") return "Registration is not open for this event.";
  const now = new Date();
  if (event.registrationDeadline && now > new Date(event.registrationDeadline)) {
    return "Registration deadline for this event has passed";
  }
  if (event.startDate && now > new Date(event.startDate)) return "This event has already started";
  return null;
}

function readEntry(input: RegistrationInput): Entry {
  const isTeam = input.registrationType === "TEAM";
  const teamMembers = Array.isArray(input.teamMembers) ? input.teamMembers : [];
  return {
    isTeam,
    teamName: isTeam ? text(input.teamName) : null,
    teamMembers,
    // A team is its leader, who registers, and the members on the list.
    people: isTeam ? 1 + teamMembers.length : 1,
  };
}

/** The reason this entry does not fit the event, or null when it does. */
function whyUnfit(event: Event, entry: Entry): string | null {
  if (event.participationType === "SOLO" && entry.isTeam) return "This event only permits Solo registrations.";
  if (event.participationType === "TEAM" && !entry.isTeam) {
    return `This event requires a team registration (${event.minTeamSize || 2} to ${event.maxTeamSize || 4} members).`;
  }
  if (!entry.isTeam) return null;
  if (!entry.teamName) return "Please provide a team name.";
  const min = event.minTeamSize || 1;
  const max = event.maxTeamSize || 4;
  if (entry.people < min) {
    return `Team must have at least ${min} members (including leader). Current: ${entry.people}`;
  }
  if (entry.people > max) return `Team cannot exceed ${max} members. Current: ${entry.people}`;
  return null;
}

/** Everyone who is going: one person for a solo entry, the leader and each member for a team. */
const peopleGoing = sql<number>`COALESCE(SUM(
          CASE
            WHEN registration_type = 'TEAM'
            THEN 1 + COALESCE(jsonb_array_length(
              CASE WHEN jsonb_typeof(team_members) = 'array'
                   THEN team_members
                   ELSE '[]'::jsonb
              END
            ), 0)
            ELSE 1
          END
        ), 0)`;

async function countPeopleGoing(eventId: string): Promise<number> {
  const [row] = await getDb()
    .select({ currentParticipants: peopleGoing })
    .from(eventRegistrations)
    .where(and(eq(eventRegistrations.eventId, eventId), ne(eventRegistrations.status, "CANCELLED")));
  return Number(row?.currentParticipants ?? 0);
}

/** Checks the limit again inside the INSERT, so two requests at once cannot both take the last spot. */
async function insertWhileThereIsRoom(row: NewEventRegistration, people: number, limit: number): Promise<boolean> {
  const inserted = (await getDb().execute(sql`
        INSERT INTO event_registrations (
          id, event_id, profile_id, registration_type, team_name, team_members, contact_phone, notes, status, reminder_set, created_at
        )
        SELECT
          ${row.id},
          ${row.eventId},
          ${row.profileId},
          ${row.registrationType},
          ${row.teamName},
          ${JSON.stringify(row.teamMembers)}::jsonb,
          ${row.contactPhone},
          ${row.notes},
          'CONFIRMED',
          true,
          NOW()
        WHERE (
          SELECT ${peopleGoing}
          FROM event_registrations
          WHERE event_id = ${row.eventId} AND status != 'CANCELLED'
        ) + ${people} <= ${limit}
        ON CONFLICT (event_id, profile_id) DO NOTHING
        RETURNING id;
      `)) as { rows?: unknown[] };
  return (inserted.rows?.length ?? 0) > 0;
}

const findRegistration = (eventId: string, profileId: string): Promise<EventRegistration | undefined> =>
  getDb().query.eventRegistrations.findFirst({
    where: and(eq(eventRegistrations.eventId, eventId), eq(eventRegistrations.profileId, profileId)),
  });

/** The answer for a person who already has a row. Only an organizer or an admin sets one to CANCELLED. */
const answerFor = (event: Event, registration: EventRegistration): RegistrationResult =>
  registration.status === "CANCELLED"
    ? refuse(403, "The organizer removed you from this event.")
    : { ok: true, isNew: false, event, registration };

/**
 * Registers a person for an event. Every door (website, phone app, MCP) calls
 * this, so a rule added here holds everywhere. The caller has already checked
 * the `events_register` capability; points and notices are the caller's too.
 */
export async function registerForEvent(
  profile: NonNullable<EventViewer>,
  eventIdOrSlug: string,
  input: RegistrationInput
): Promise<RegistrationResult> {
  const db = getDb();
  const event = await db.query.events.findFirst({
    where: or(eq(events.id, eventIdOrSlug), eq(events.slug, eventIdOrSlug)),
  });
  if (!event) return refuse(404, "Event not found");
  if (isPrivateFor(event, profile)) return refuse(403, PRIVATE_EVENT_ERROR);

  const closed = whyClosed(event);
  if (closed) return refuse(400, closed);
  if (!isOpenToCampus(event, profile.institutionId)) {
    return refuse(
      403,
      "This event is restricted to specific college students. Your campus is not in the eligible list."
    );
  }

  const existing = await findRegistration(event.id, profile.id);
  if (existing) return answerFor(event, existing);

  const entry = readEntry(input);
  const unfit = whyUnfit(event, entry);
  if (unfit) return refuse(400, unfit);

  const limit = event.maxParticipants && event.maxParticipants > 0 ? event.maxParticipants : null;
  if (limit) {
    const going = await countPeopleGoing(event.id);
    if (going + entry.people > limit) {
      const spotsRemaining = Math.max(0, limit - going);
      return refuse(
        409,
        spotsRemaining === 0
          ? "This event has reached full capacity."
          : `Not enough spots remaining. Only ${spotsRemaining} spot(s) left, but your registration requested ${entry.people}.`,
        { code: "CAPACITY_EXCEEDED", currentParticipants: going, maxParticipants: limit, spotsRemaining }
      );
    }
  }

  const registration = {
    id: `ereg_${randomUUID().replace(/-/g, "").slice(0, 12)}`,
    eventId: event.id,
    profileId: profile.id,
    registrationType: entry.isTeam ? "TEAM" : "SOLO",
    teamName: entry.teamName,
    teamMembers: entry.teamMembers,
    contactPhone: text(input.contactPhone),
    notes: text(input.notes),
    status: "CONFIRMED",
    reminderSet: true,
  };
  const stored = limit
    ? await insertWhileThereIsRoom(registration, entry.people, limit)
    : (await db.insert(eventRegistrations).values(registration).onConflictDoNothing().returning()).length > 0;
  if (stored) return { ok: true, isNew: true, event, registration };

  // Nothing was written: a second tap was faster, or someone took the last spot.
  const mine = await findRegistration(event.id, profile.id);
  if (mine) return answerFor(event, mine);
  return limit
    ? refuse(409, "This event has reached full capacity.", { code: "CAPACITY_EXCEEDED" })
    : refuse(409, "Could not register. Please try again.");
}

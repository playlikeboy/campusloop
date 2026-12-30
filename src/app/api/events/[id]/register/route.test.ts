import { PgDialect } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { eventRegistrations } from "@/server/db/schema";
import { createFakeDb, type FakeDb, fakeProfile } from "@/test/fake-db";

let db: FakeDb;
let authUser: { id: string } | null = null;
const requireCapability = vi.fn(async (): Promise<Response | null> => null);

vi.mock("@/server/db", () => ({ getDb: () => db }));
vi.mock("@/server/platform/server-cache", () => ({ getCachedAuthUser: vi.fn(async () => authUser) }));
vi.mock("@/server/auth/trust-server", () => ({ requireCapability }));
vi.mock("@/server/notifications/notifications", () => ({ createNotification: vi.fn(async () => true) }));
vi.mock("@/server/platform/background", () => ({ runInBackground: vi.fn() }));
vi.mock("@/server/streaks/streak-service", () => ({ recordStreakActivity: vi.fn(async () => {}) }));

const { DELETE, POST } = await import("./route");

const HOUR_MS = 3_600_000;
const inHours = (hours: number) => new Date(Date.now() + hours * HOUR_MS);

const event = (overrides: Record<string, unknown> = {}) => ({
  id: "ev1",
  slug: "hackathon",
  title: "Hackathon",
  clubName: "Coding Club",
  organizerProfileId: "organizer",
  institutionId: "inst-1",
  eligibleInstitutionIds: ["ALL"],
  status: "PUBLISHED",
  visibility: "PUBLIC",
  participationType: "BOTH",
  maxParticipants: 10,
  minTeamSize: 2,
  maxTeamSize: 4,
  startDate: inHours(24),
  registrationDeadline: inHours(12),
  ...overrides,
});

const SOLO = { registrationType: "SOLO" };
/** A team entry: the leader who registers plus `others` more people. */
const team = (others: number, overrides: Record<string, unknown> = {}) => ({
  registrationType: "TEAM",
  teamName: "Beta Hackers",
  teamMembers: Array.from({ length: others }, (_, i) => ({ name: `Member ${i + 1}` })),
  ...overrides,
});

const register = (body: unknown = SOLO) =>
  POST(new Request("http://x/api/events/ev1/register", { method: "POST", body: JSON.stringify(body) }), {
    params: Promise.resolve({ id: "ev1" }),
  });

/** Answers the head count query with the number of people already registered. */
const alreadyGoing = (people: number) => db.selectResults.push([{ currentParticipants: people }]);
/** Lets the guarded INSERT write its row. By default it writes nothing, as when the last spot is gone. */
const guardedInsertSucceeds = () => db.execute.mockResolvedValueOnce({ rows: [{ id: "reg1" }] } as never);

const guardedInsert = () => {
  const [statement] = db.execute.mock.calls[0] as unknown as [never];
  const { sql, params } = new PgDialect().sqlToQuery(statement);
  return { text: sql.replace(/\s+/g, " "), params };
};

/** No registration was stored, by either insert path. */
function expectNothingStored() {
  expect(db.execute).not.toHaveBeenCalled();
  expect(db.writes).toHaveLength(0);
}

beforeEach(() => {
  db = createFakeDb();
  db.rows.userProfiles = [fakeProfile()];
  db.rows.events = [event()];
  authUser = { id: "user-me" };
  requireCapability.mockReset().mockResolvedValue(null);
});

describe("who may register for an event", () => {
  it("asks a signed-out visitor to sign in", async () => {
    authUser = null;
    expect((await register()).status).toBe(401);
    expectNothingStored();
  });

  it("stops a member who lacks the events_register capability", async () => {
    requireCapability.mockResolvedValue(Response.json({ code: "VERIFY_TO_UNLOCK" }, { status: 403 }));
    expect((await register()).status).toBe(403);
    expect(requireCapability).toHaveBeenCalledWith(expect.objectContaining({ id: "me" }), "events_register");
    expectNothingStored();
  });

  it("rejects a student whose campus is not on the event's list", async () => {
    db.rows.events = [event({ eligibleInstitutionIds: ["inst-other"] })];
    const res = await register();
    expect(res.status).toBe(403);
    expect(((await res.json()) as { error: string }).error).toContain(
      "restricted to specific college students"
    );
    expectNothingStored();
  });

  it("accepts a student whose campus is on the event's list", async () => {
    db.rows.events = [event({ eligibleInstitutionIds: ["inst-other", "inst-1"] })];
    guardedInsertSucceeds();
    expect((await register()).status).toBe(200);
  });

  // The form stored "my college only" as an empty list, and those events are still there.
  it("reads an empty campus list as the host campus", async () => {
    db.rows.events = [event({ eligibleInstitutionIds: [] })];
    guardedInsertSucceeds();
    expect((await register()).status).toBe(200);
  });

  it("rejects a student of another campus when the campus list is empty", async () => {
    db.rows.events = [event({ eligibleInstitutionIds: [], institutionId: "inst-other" })];
    const res = await register();
    expect(res.status).toBe(403);
    expect(((await res.json()) as { error: string }).error).toContain(
      "restricted to specific college students"
    );
    expectNothingStored();
  });

  it("rejects a student of another campus from a private event, whatever its campus list says", async () => {
    db.rows.events = [event({ visibility: "PRIVATE", institutionId: "inst-other" })];
    const res = await register();
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "This event is private to the host campus community." });
    expectNothingStored();
  });

  it.each([
    ["of the host campus", { visibility: "PRIVATE" }],
    ["who organizes it", { visibility: "PRIVATE", institutionId: "inst-other", organizerProfileId: "me" }],
  ])("accepts a student %s at a private event", async (_case, overrides) => {
    db.rows.events = [event(overrides)];
    guardedInsertSucceeds();
    expect((await register()).status).toBe(200);
  });
});

describe("registration closes with the event", () => {
  it.each([
    ["is cancelled", { status: "CANCELLED" }, "cancelled"],
    ["has ended", { status: "COMPLETED" }, "already ended"],
    ["is still a draft", { status: "DRAFT" }, "not open"],
    ["is past its registration deadline", { registrationDeadline: inHours(-1) }, "deadline"],
    ["has started", { registrationDeadline: null, startDate: inHours(-1) }, "already started"],
  ])("rejects a registration when the event %s", async (_case, overrides, message) => {
    db.rows.events = [event(overrides)];
    const res = await register();
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toContain(message);
    expectNothingStored();
  });
});

describe("event capacity", () => {
  it("rejects a registration when the event is full", async () => {
    alreadyGoing(10);
    const res = await register();
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ code: "CAPACITY_EXCEEDED", spotsRemaining: 0 });
    expectNothingStored();
  });

  it("counts the leader and every team member against the spots left", async () => {
    db.rows.events = [event({ maxParticipants: 5 })];
    alreadyGoing(3);
    const res = await register(team(2));
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({
      code: "CAPACITY_EXCEEDED",
      currentParticipants: 3,
      maxParticipants: 5,
      spotsRemaining: 2,
    });
    expectNothingStored();
  });

  it("registers a team that exactly fills the last spots", async () => {
    db.rows.events = [event({ maxParticipants: 5 })];
    alreadyGoing(3);
    guardedInsertSucceeds();
    const res = await register(team(1, { teamName: "  Pair Coders " }));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      success: true,
      registration: {
        registrationType: "TEAM",
        teamName: "Pair Coders",
        teamMembers: [{ name: "Member 1" }],
      },
    });
  });

  it("checks the capacity again inside the insert, with the size of the team", async () => {
    alreadyGoing(1);
    guardedInsertSucceeds();
    await register(team(2));
    const { text, params } = guardedInsert();
    expect(text).toContain("INSERT INTO event_registrations");
    expect(text).toMatch(
      /status != 'CANCELLED' \) \+ \$\d+ <= \$\d+ ON CONFLICT \(event_id, profile_id\) DO NOTHING/
    );
    // Three people (leader and two members) must fit into ten spots.
    expect(params.slice(-2)).toEqual([3, 10]);
  });

  it("answers 409 when someone else takes the last spot during the request", async () => {
    alreadyGoing(9);
    const res = await register();
    expect(db.execute).toHaveBeenCalledTimes(1);
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ code: "CAPACITY_EXCEEDED" });
    expect(db.writes).toHaveLength(0);
  });

  it("takes any number of people when the event has no limit", async () => {
    db.rows.events = [event({ maxParticipants: null })];
    alreadyGoing(5000);
    const res = await register();
    expect(res.status).toBe(200);
    expect(db.writes[0]).toMatchObject({
      op: "insert",
      table: eventRegistrations,
      data: { eventId: "ev1", profileId: "me", registrationType: "SOLO", status: "CONFIRMED" },
    });
  });
});

describe("team rules", () => {
  it.each([
    ["a team at a solo event", { participationType: "SOLO" }, team(1), "only permits Solo"],
    ["a solo entry at a team event", { participationType: "TEAM" }, SOLO, "requires a team registration"],
    ["a team without a name", {}, team(1, { teamName: "   " }), "team name"],
    ["a team below the minimum size", { minTeamSize: 3 }, team(1), "at least 3 members"],
    ["a team above the maximum size", { maxTeamSize: 4 }, team(4), "cannot exceed 4 members"],
  ])("rejects %s", async (_case, overrides, body, message) => {
    db.rows.events = [event(overrides)];
    const res = await register(body);
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toContain(message);
    expectNothingStored();
  });
});

describe("duplicate registrations", () => {
  const mine = { id: "reg-mine", eventId: "ev1", profileId: "me", status: "CONFIRMED" };

  it("returns the registration the student already has, also when the event is full", async () => {
    db.rows.eventRegistrations = [mine];
    alreadyGoing(10);
    const res = await register();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      message: "Already registered",
      registration: { id: "reg-mine" },
    });
    expectNothingStored();
  });

  // Only an organizer or a site admin can set a registration to CANCELLED.
  it.each([
    ["with a limit", 10],
    ["without a limit", null],
  ])("tells a student whom the organizer removed from an event %s", async (_case, limit) => {
    db.rows.events = [event({ maxParticipants: limit })];
    db.rows.eventRegistrations = [{ ...mine, status: "CANCELLED" }];
    const res = await register();
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "The organizer removed you from this event." });
    expectNothingStored();
  });

  it.each([
    ["with a limit", 10],
    ["without a limit", null],
  ])("stores one registration and pays points once for a double tap on an event %s", async (_case, limit) => {
    db.rows.events = [event({ maxParticipants: limit })];
    // The first look finds nothing; the insert then hits the row the other request just wrote.
    db.query.eventRegistrations.findFirst.mockResolvedValueOnce(undefined).mockResolvedValueOnce(mine);
    db.insertResults.push([]);
    const res = await register();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      message: "Already registered",
      registration: { id: "reg-mine" },
    });
    expect(db.writes.filter((w) => w.op === "update")).toHaveLength(0);
  });
});

describe("cancelling a registration", () => {
  // Without the row nothing stops the person from registering again.
  it("keeps the row of a person whom the organizer removed", async () => {
    const where = vi.fn(async () => {});
    db.delete.mockReturnValueOnce({ where });
    const res = await DELETE(new Request("http://x", { method: "DELETE" }), { params: Promise.resolve({ id: "ev1" }) });
    expect(await res.json()).toEqual({ success: true, message: "Registration cancelled" });

    const [condition] = where.mock.calls[0] as unknown as [never];
    const { sql, params } = new PgDialect().sqlToQuery(condition);
    expect(sql).toContain('"event_registrations"."status" <> $3');
    expect(params).toEqual(["ev1", "me", "CANCELLED"]);
  });
});

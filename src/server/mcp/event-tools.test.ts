import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { McpContext } from "@/lib/mcp/types";
import { createFakeDb, type FakeDb, fakeProfile } from "@/test/fake-db";

let db: FakeDb;
vi.mock("@/server/db", () => ({ getDb: () => db }));

const { MCP_TOOL_EXECUTORS } = await import("./tool-executors");

const contextFor = (profile: Record<string, unknown> = {}) => {
  const user = fakeProfile(profile);
  return {
    userId: user.id,
    institutionId: user.institutionId,
    institutionName: "BIT",
    user,
  } as unknown as McpContext;
};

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
  maxParticipants: null,
  meetingUrl: "https://meet.example/room",
  startDate: inHours(24),
  registrationDeadline: inHours(12),
  ...overrides,
});

beforeEach(() => {
  db = createFakeDb();
  db.rows.events = [event()];
});

describe("campusloop_register_event follows the rules of the website", () => {
  const register = (profile?: Record<string, unknown>) =>
    MCP_TOOL_EXECUTORS.campusloop_register_event(contextFor(profile), { eventId: "ev1" });

  it.each([
    ["is cancelled", { status: "CANCELLED" }, "cancelled"],
    ["has ended", { status: "COMPLETED" }, "already ended"],
    ["is still a draft", { status: "DRAFT" }, "not open"],
    ["is past its registration deadline", { registrationDeadline: inHours(-1) }, "deadline"],
    ["has started", { registrationDeadline: null, startDate: inHours(-1) }, "already started"],
    ["is private to another campus", { visibility: "PRIVATE", institutionId: "inst-other" }, "private"],
    ["is for other campuses", { eligibleInstitutionIds: ["inst-other"] }, "restricted to specific college"],
    ["is for teams only", { participationType: "TEAM" }, "requires a team registration"],
  ])("refuses an event that %s", async (_case, overrides, message) => {
    db.rows.events = [event(overrides)];
    await expect(register()).rejects.toThrow(message);
    expect(db.writes).toHaveLength(0);
    expect(db.execute).not.toHaveBeenCalled();
  });

  it("refuses an event that is full", async () => {
    db.rows.events = [event({ maxParticipants: 10 })];
    db.selectResults.push([{ currentParticipants: 10 }]);
    await expect(register()).rejects.toThrow("full capacity");
    expect(db.writes).toHaveLength(0);
    expect(db.execute).not.toHaveBeenCalled();
  });

  it("checks the capacity again inside the insert", async () => {
    db.rows.events = [event({ maxParticipants: 10 })];
    db.selectResults.push([{ currentParticipants: 9 }]);
    db.execute.mockResolvedValueOnce({ rows: [{ id: "reg1" }] } as never);
    await register();
    const [statement] = db.execute.mock.calls[0] as unknown as [SQL];
    const { sql, params } = new PgDialect().sqlToQuery(statement);
    expect(sql).toContain("INSERT INTO event_registrations");
    expect(params.slice(-2)).toEqual([1, 10]);
    expect(db.writes).toHaveLength(0);
  });

  it("registers a student for an open event", async () => {
    const out = await register();
    expect(out).toMatchObject({
      success: true,
      alreadyRegistered: false,
      status: "CONFIRMED",
      eventTitle: "Hackathon",
      message: "Registered successfully for Hackathon!",
    });
    expect(db.writes).toHaveLength(1);
    expect(db.writes[0]).toMatchObject({
      op: "insert",
      data: { id: out.registrationId, eventId: "ev1", profileId: "me", registrationType: "SOLO" },
    });
  });

  it("returns the registration the student already has", async () => {
    db.rows.eventRegistrations = [{ id: "reg-mine", eventId: "ev1", profileId: "me", status: "ATTENDED" }];
    expect(await register()).toEqual({
      success: true,
      alreadyRegistered: true,
      registrationId: "reg-mine",
      status: "ATTENDED",
      eventTitle: "Hackathon",
    });
    expect(db.writes).toHaveLength(0);
  });

  it("refuses a student whom the organizer removed", async () => {
    db.rows.eventRegistrations = [{ id: "reg-mine", eventId: "ev1", profileId: "me", status: "CANCELLED" }];
    await expect(register()).rejects.toThrow("The organizer removed you from this event.");
    expect(db.writes).toHaveLength(0);
  });
});

describe("campusloop_get_event_details shows what the event page shows", () => {
  const details = (profile?: Record<string, unknown>) =>
    MCP_TOOL_EXECUTORS.campusloop_get_event_details(contextFor(profile), { eventIdOrSlug: "ev1" });

  it.each([
    ["a draft", { status: "DRAFT" }, "Event not found"],
    ["a private draft of another campus", { status: "DRAFT", visibility: "PRIVATE", institutionId: "inst-other" }, "Event not found"],
    ["a cancelled event", { status: "CANCELLED" }, "Event not found"],
    ["a private event of another campus", { visibility: "PRIVATE", institutionId: "inst-other" }, "private to the host campus"],
  ])("does not open %s", async (_case, overrides, message) => {
    db.rows.events = [event(overrides)];
    await expect(details()).rejects.toThrow(message);
  });

  it.each([
    ["a private event of the student's own campus", { visibility: "PRIVATE" }, {}],
    ["an unlisted event of another campus", { visibility: "UNLISTED", institutionId: "inst-other" }, {}],
    ["the organizer's own private draft", { status: "DRAFT", visibility: "PRIVATE", institutionId: "inst-other", organizerProfileId: "me" }, {}],
    ["any draft for a site admin", { status: "DRAFT", visibility: "PRIVATE", institutionId: "inst-other" }, { role: "ADMIN" }],
  ])("opens %s", async (_case, overrides, profile) => {
    db.rows.events = [event(overrides)];
    expect(await details(profile)).toMatchObject({ id: "ev1", meetingUrl: "https://meet.example/room" });
  });
});

describe("campusloop_get_events lists what the event list shows", () => {
  const listedFor = async (args: Record<string, unknown>, profile?: Record<string, unknown>) => {
    await MCP_TOOL_EXECUTORS.campusloop_get_events(contextFor(profile), args);
    const [{ where }] = db.query.events.findMany.mock.calls[0] as unknown as [{ where: SQL }];
    return new PgDialect().sqlToQuery(where);
  };

  it.each(["GLOBAL", "CAMPUS"])("keeps private and unlisted events out of the %s list", async (scope) => {
    const { sql, params } = await listedFor({ scope });
    expect(sql).toContain(
      '("events"."visibility" = $2 or ("events"."visibility" = $3 and "events"."institution_id" = $4) or "events"."organizer_profile_id" = $5)'
    );
    expect(params.slice(0, 5)).toEqual(["PUBLISHED", "PUBLIC", "PRIVATE", "inst-1", "me"]);
  });

  it("shows public events only to a member without a campus", async () => {
    const { sql, params } = await listedFor({ scope: "GLOBAL" }, { institutionId: null });
    expect(sql).toBe('("events"."status" = $1 and "events"."visibility" = $2)');
    expect(params).toEqual(["PUBLISHED", "PUBLIC"]);
  });

  it("shows every published event to a site admin", async () => {
    const { params } = await listedFor({ scope: "GLOBAL" }, { role: "ADMIN" });
    expect(params).toEqual(["PUBLISHED"]);
  });
});

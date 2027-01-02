import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeDb, type FakeDb, fakeProfile } from "@/test/fake-db";

let db: FakeDb;
let authUser: { id: string } | null = null;

vi.mock("@/server/db", () => ({ getDb: () => db }));
vi.mock("@/server/platform/server-cache", () => ({ getCachedAuthUser: vi.fn(async () => authUser) }));
vi.mock("@/server/auth/require-profile", () => ({ requireProfile: vi.fn() }));
vi.mock("@/server/moderation/member-spam", () => ({ refuseMemberLink: vi.fn(() => null) }));

const { GET, PATCH } = await import("./route");
const { requireProfile } = await import("@/server/auth/require-profile");

const event = (overrides: Record<string, unknown> = {}) => ({
  id: "ev1",
  slug: "hackathon",
  title: "Hackathon",
  organizerProfileId: "organizer",
  institutionId: "inst-1",
  status: "PUBLISHED",
  visibility: "PUBLIC",
  organizer: { id: "organizer", username: "lead", displayName: "Lead", avatarUrl: null },
  institution: { id: "inst-1", name: "BIT Mesra", slug: "bit-mesra", logoUrl: null },
  ...overrides,
});

/** Another student's registration, with the details they gave the organizer only. */
const othersRegistration = {
  id: "reg-other",
  eventId: "ev1",
  profileId: "other",
  contactPhone: "+91-9999999999",
  notes: "medical alert",
  registrationType: "TEAM",
  teamName: "Secret Project",
  teamMembers: [{ name: "Bob", email: "bob@example.com" }],
  status: "CONFIRMED",
};

type EventBody = {
  event: {
    attendeeCount: number;
    isRegistered: boolean;
    userRegistration: { id: string } | null;
    registrations?: { id: string }[];
  };
};

const open = (query = "", headers: Record<string, string> = {}) =>
  GET(new Request(`http://x/api/events/ev1${query}`, { headers }), {
    params: Promise.resolve({ id: "ev1" }),
  });

/** Signs in with this profile; without a call the viewer is a guest. */
function signInAs(overrides: Record<string, unknown> = {}) {
  authUser = { id: "user-me" };
  db.rows.userProfiles = [fakeProfile(overrides)];
}

beforeEach(() => {
  db = createFakeDb();
  authUser = null;
  db.rows.events = [event()];
});

describe("attendee details on an event", () => {
  const ways = [
    ["the plain page", "", {}],
    ["?manage=true", "?manage=true", {}],
    ["?includeRegistrations=true", "?includeRegistrations=true", {}],
    ["a manage page as referer", "", { referer: "http://x/events/manage/ev1" }],
  ] as const;

  it.each(ways)("shows a student the head count only (%s)", async (_case, query, headers) => {
    signInAs();
    db.selectResults.push([{ attendeeCount: 3 }]);
    db.query.eventRegistrations.findMany.mockResolvedValue([othersRegistration]);
    const res = await open(query, headers);
    expect(res.status).toBe(200);
    const body = (await res.json()) as EventBody;
    expect(body.event.attendeeCount).toBe(3);
    expect(body.event.isRegistered).toBe(false);
    expect(body.event).not.toHaveProperty("registrations");
    expect(JSON.stringify(body)).not.toMatch(/9999999999|medical alert|Secret Project|bob@example/);
    // The rows are not even loaded.
    expect(db.query.eventRegistrations.findMany).not.toHaveBeenCalled();
  });

  it("gives a student their own registration and nobody else's", async () => {
    signInAs();
    db.query.eventRegistrations.findFirst.mockResolvedValue({
      id: "reg-me",
      profileId: "me",
      status: "CONFIRMED",
    });
    db.query.eventRegistrations.findMany.mockResolvedValue([othersRegistration]);
    const body = (await (await open()).json()) as EventBody;
    expect(body.event.isRegistered).toBe(true);
    expect(body.event.userRegistration?.id).toBe("reg-me");
    expect(body.event).not.toHaveProperty("registrations");
  });

  it("looks up no registration for a guest", async () => {
    db.rows.eventRegistrations = [othersRegistration];
    const body = (await (await open("?manage=true")).json()) as EventBody;
    expect(body.event).toMatchObject({ isRegistered: false, userRegistration: null });
    expect(JSON.stringify(body)).not.toContain("reg-other");
  });

  it.each([
    ["the organizer", { id: "organizer" }],
    ["an admin", { role: "ADMIN" }],
  ])("gives %s the attendee list on the manage page only", async (_case, viewer) => {
    signInAs(viewer);
    db.query.eventRegistrations.findMany.mockResolvedValue([othersRegistration]);
    const managed = (await (await open("?manage=true")).json()) as EventBody;
    expect(managed.event.registrations?.map((r) => r.id)).toEqual(["reg-other"]);
    const plain = (await (await open()).json()) as EventBody;
    expect(plain.event).not.toHaveProperty("registrations");
  });

  it("never loads the email address of an attendee, not even for the organizer", async () => {
    signInAs({ id: "organizer" });
    await open("?manage=true");
    const [[query]] = db.query.eventRegistrations.findMany.mock.calls as [
      [{ with: { profile: { columns: Record<string, boolean> } } }],
    ];
    expect(query.with.profile.columns).toMatchObject({ username: true, displayName: true });
    expect(query.with.profile.columns).not.toHaveProperty("email");
  });
});

describe("who can open an event", () => {
  const otherCampus = { institutionId: "inst-2" };

  it.each([
    ["a guest", null],
    ["a student of another campus", otherCampus],
  ])("keeps a private event from %s", async (_case, viewer) => {
    db.rows.events = [event({ visibility: "PRIVATE" })];
    if (viewer) signInAs(viewer);
    const res = await open();
    expect(res.status).toBe(403);
    expect(JSON.stringify(await res.json())).not.toContain("Hackathon");
  });

  it.each([
    ["a student of the host campus", {}],
    ["the organizer", { id: "organizer", ...otherCampus }],
    ["an admin", { role: "ADMIN", ...otherCampus }],
  ])("shows a private event to %s", async (_case, viewer) => {
    db.rows.events = [event({ visibility: "PRIVATE" })];
    signInAs(viewer);
    expect((await open()).status).toBe(200);
  });

  it("hides a draft from everyone but the organizer and admins", async () => {
    db.rows.events = [event({ status: "DRAFT" })];
    expect((await open()).status).toBe(404);
    signInAs();
    expect((await open()).status).toBe(404);
    signInAs({ id: "organizer" });
    expect((await open()).status).toBe(200);
    signInAs({ role: "ADMIN" });
    expect((await open()).status).toBe(200);
  });
});

describe("editing the sign-up deadline", () => {
  const deadline = new Date("2027-02-01T10:00:00.000Z");
  const save = async (body: Record<string, unknown>) => {
    db.rows.events = [event({ registrationDeadline: deadline })];
    vi.mocked(requireProfile).mockResolvedValue({ ok: true, profile: fakeProfile({ id: "organizer" }) } as never);
    const res = await PATCH(new Request("http://x/api/events/ev1", { method: "PATCH", body: JSON.stringify(body) }), {
      params: Promise.resolve({ id: "ev1" }),
    });
    expect(res.status).toBe(200);
    return (db.writes[0].data as { registrationDeadline: Date | null }).registrationDeadline;
  };

  it("removes the deadline when the organizer clears it", async () => {
    expect(await save({ registrationDeadline: null })).toBeNull();
  });

  it("keeps the deadline when the edit does not mention it", async () => {
    expect(await save({ title: "New title" })).toEqual(deadline);
  });
});

import { describe, expect, it } from "vitest";
import { type EventViewer, eventAccess, isOpenToCampus } from "./event-access";

const HOST = "inst-host";
const event = (overrides: Record<string, unknown> = {}) => ({
  status: "PUBLISHED",
  visibility: "PUBLIC",
  organizerProfileId: "organizer",
  institutionId: HOST,
  ...overrides,
});

const guest: EventViewer = null;
const hostStudent: EventViewer = { id: "a", institutionId: HOST, role: "STUDENT" };
const otherStudent: EventViewer = { id: "b", institutionId: "inst-other", role: "STUDENT" };
const withoutCampus: EventViewer = { id: "c", institutionId: null };
const organizer: EventViewer = { id: "organizer", institutionId: "inst-other", role: "STUDENT" };
const admin: EventViewer = { id: "d", institutionId: "inst-other", role: "ADMIN" };

describe("who may open an event", () => {
  it.each([
    ["a guest", guest],
    ["a student of another campus", otherStudent],
  ])("opens a public and an unlisted event for %s", (_who, viewer) => {
    expect(eventAccess(event(), viewer)).toEqual({ ok: true });
    expect(eventAccess(event({ visibility: "UNLISTED" }), viewer)).toEqual({ ok: true });
  });

  it.each([
    ["a guest", guest],
    ["a student of another campus", otherStudent],
    ["a member without a campus", withoutCampus],
  ])("refuses a private event to %s", (_who, viewer) => {
    expect(eventAccess(event({ visibility: "PRIVATE" }), viewer)).toMatchObject({ ok: false, status: 403 });
  });

  it.each([
    ["a student of the host campus", hostStudent],
    ["the organizer", organizer],
    ["a site admin", admin],
  ])("opens a private event for %s", (_who, viewer) => {
    expect(eventAccess(event({ visibility: "PRIVATE" }), viewer)).toEqual({ ok: true });
  });

  it.each(["DRAFT", "CANCELLED", "COMPLETED"])("shows a %s event to its organizer and site admins only", (status) => {
    for (const viewer of [guest, hostStudent, otherStudent]) {
      expect(eventAccess(event({ status }), viewer)).toMatchObject({ ok: false, status: 404 });
    }
    for (const viewer of [organizer, admin]) {
      expect(eventAccess(event({ status, visibility: "PRIVATE" }), viewer)).toEqual({ ok: true });
    }
  });
});

describe("which campuses an event is for", () => {
  it.each([
    ["every campus", ["ALL"], [true, true, true]],
    // The column cannot be NULL, but the API stored whatever list it was sent.
    ["every campus when no list was sent", null, [true, true, true]],
    ["the host campus when the list is empty", [], [true, false, false]],
    ["the campuses on the list", ["inst-other"], [false, true, false]],
    ["nobody when the list is not readable", {}, [false, false, false]],
  ])("is for %s", (_case, eligibleInstitutionIds, expected) => {
    const open = [HOST, "inst-other", null].map((id) =>
      isOpenToCampus({ eligibleInstitutionIds, institutionId: HOST }, id)
    );
    expect(open).toEqual(expected);
  });
});

import { describe, expect, it } from "vitest";
import { eligibleCampusIds } from "./event-form-options";

describe("the campus list an event is saved with", () => {
  it("names the organizer's college when the event is for that college only", () => {
    expect(eligibleCampusIds({ isAllColleges: false }, false, "inst-1")).toEqual(["inst-1"]);
  });

  it("is open to every college when the organizer picks all colleges", () => {
    expect(eligibleCampusIds({ isAllColleges: true }, false, "inst-1")).toEqual(["ALL"]);
  });

  it("is open to every college for an event on another website", () => {
    expect(eligibleCampusIds({ isAllColleges: false }, true, "inst-1")).toEqual(["ALL"]);
  });

  // The server reads an empty list as the host campus, so the event is never opened to everyone by accident.
  it("stays empty while the profile is not loaded", () => {
    expect(eligibleCampusIds({ isAllColleges: false }, false, undefined)).toEqual([]);
  });
});

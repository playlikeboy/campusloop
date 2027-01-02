import { describe, expect, it } from "vitest";
import { eligibleCampusIds, restoreDraft } from "./event-form-options";

describe("restoring an unsaved event draft", () => {
  it("drops a poster that was still uploading, because its blob: link is dead after a reload", () => {
    const raw = JSON.stringify({ title: "Hack night", bannerUrl: "blob:https://campusloop.space/1" });
    expect(restoreDraft(raw)).toEqual({ title: "Hack night", bannerUrl: "" });
  });

  it("keeps a poster that finished uploading", () => {
    const raw = JSON.stringify({ bannerUrl: "https://i.ibb.co/a.png" });
    expect(restoreDraft(raw)).toEqual({ bannerUrl: "https://i.ibb.co/a.png" });
  });
});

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

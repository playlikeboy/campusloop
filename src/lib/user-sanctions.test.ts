import { describe, expect, it } from "vitest";
import { decideAccess, hasPublicPage } from "./user-sanctions";

describe("decideAccess", () => {
  const now = new Date("2026-12-05T12:00:00Z");
  it("lets active members in", () => {
    expect(decideAccess("ACTIVE", null, now).ok).toBe(true);
  });
  it("blocks banned members whatever the date", () => {
    const d = decideAccess("BANNED", new Date("2020-01-01"), now);
    expect(d.ok).toBe(false);
    if (!d.ok) expect(d.status).toBe("BANNED");
  });
  it("blocks a running suspension and says until when", () => {
    const d = decideAccess("SUSPENDED", new Date("2026-12-06T12:00:00Z"), now);
    expect(d.ok).toBe(false);
    if (!d.ok) expect(d.message).toContain("2026-12-06 12:00");
  });
  it("lifts an expired suspension", () => {
    expect(decideAccess("SUSPENDED", new Date("2026-12-05T11:59:59Z"), now)).toEqual({ ok: true, liftSuspension: true });
  });
  it("keeps an open-ended suspension", () => {
    const d = decideAccess("SUSPENDED", null, now);
    expect(d.ok).toBe(false);
  });
});

describe("hasPublicPage", () => {
  it("takes the page of a banned member down and keeps everyone else's", () => {
    expect(hasPublicPage({ username: "spammer", status: "BANNED" })).toBe(false);
    expect(hasPublicPage({ username: "asha", status: "ACTIVE" })).toBe(true);
    expect(hasPublicPage({ username: "asha", status: "SUSPENDED" })).toBe(true);
  });
  it("keeps the official account's page", () => {
    expect(hasPublicPage({ username: "campusloop", status: "BANNED" })).toBe(true);
  });
});

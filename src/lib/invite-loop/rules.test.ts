import { describe, expect, it } from "vitest";
import { ACHIEVEMENTS_BY_KEY } from "@/constants/play";
import {
  buildApplausePost,
  buildInviteMessage,
  buildMilestonePost,
  buildWeeklyShoutout,
  canShowInviteNudge,
  CONNECTOR_TAG,
  CONNECTOR_TIERS,
  connectorTier,
  connectorTiersFor,
  isInviteLoopEnabled,
  isWeeklyShoutoutTime,
  joinHandles,
  joinNoticeText,
  nextConnectorTier,
  pickMilestone,
  planApplause,
  shortCollegeName,
  whatsappShareUrl,
} from "./rules";

describe("connector badges", () => {
  it("unlock at 1, 3 and 10 invites", () => {
    expect(connectorTier(0)).toBeNull();
    expect(connectorTier(null)).toBeNull();
    expect(connectorTier(1)?.title).toBe("Connector");
    expect(connectorTier(2)?.title).toBe("Connector");
    expect(connectorTier(3)?.title).toBe("Campus Ambassador");
    expect(connectorTier(9)?.title).toBe("Campus Ambassador");
    expect(connectorTier(10)?.title).toBe("Founding Legend");
    expect(connectorTiersFor(4).map((t) => t.key)).toEqual(["connector_1", "connector_3"]);
  });
  it("say how many more invites the next tier needs", () => {
    expect(nextConnectorTier(0)).toEqual({ tier: CONNECTOR_TIERS[0], needed: 1 });
    expect(nextConnectorTier(4)).toEqual({ tier: CONNECTOR_TIERS[2], needed: 6 });
    expect(nextConnectorTier(10)).toBeNull();
  });
  it("every tier is a real badge with Loop Points", () => {
    for (const t of CONNECTOR_TIERS) expect(ACHIEVEMENTS_BY_KEY[t.key]?.lp).toBeGreaterThan(0);
  });
});

describe("applause", () => {
  it("posts once per inviter per day and combines their joins", () => {
    const pending = [
      { inviterId: "a", invitedId: "n1" },
      { inviterId: "b", invitedId: "n2" },
      { inviterId: "a", invitedId: "n3" },
      { inviterId: "c", invitedId: "n4" },
    ];
    expect(planApplause(pending, new Set())).toEqual([
      { inviterId: "a", invitedIds: ["n1", "n3"] },
      { inviterId: "b", invitedIds: ["n2"] },
      { inviterId: "c", invitedIds: ["n4"] },
    ]);
    // Already applauded today: their joins wait for tomorrow.
    expect(planApplause(pending, new Set(["a"])).map((g) => g.inviterId)).toEqual(["b", "c"]);
    expect(planApplause(pending, new Set(), 1)).toHaveLength(1);
  });

  it("tags the inviter and the new member with the real count", () => {
    const body = buildApplausePost({ inviter: "riya", newcomers: ["aman"], total: 4, seed: "x" });
    expect(body).toContain("@riya");
    expect(body).toContain("@aman");
    expect(body).toContain("4 friends");
    expect(body.endsWith(CONNECTOR_TAG)).toBe(true);
  });

  it("calls a first invite a first invite", () => {
    const body = buildApplausePost({ inviter: "riya", newcomers: ["aman"], total: 1, seed: "y" });
    expect(body.toLowerCase()).toContain("first");
    expect(body).not.toContain("1 friends");
  });

  it("names a badge reached and varies wording by seed", () => {
    expect(buildApplausePost({ inviter: "r", newcomers: ["a"], total: 3, newTier: "Campus Ambassador", seed: "s" })).toContain(
      "@r is now a Campus Ambassador"
    );
    const bodies = new Set(
      Array.from({ length: 20 }, (_, i) => buildApplausePost({ inviter: "r", newcomers: ["a"], total: 2, seed: `s${i}` }))
    );
    expect(bodies.size).toBeGreaterThan(1);
  });

  it("lists several newcomers and counts the rest", () => {
    expect(joinHandles(["a"])).toBe("@a");
    expect(joinHandles(["a", "b"])).toBe("@a and @b");
    expect(joinHandles(["a", "b", "c"])).toBe("@a, @b and @c");
    expect(joinHandles(["a", "b", "c", "d", "e", "f"])).toBe("@a, @b, @c and 3 more");
  });

  it("notice text matches the brief", () => {
    expect(joinNoticeText("Riya", 50)).toBe("Riya joined from your link 🎉 +50 LP");
    expect(joinNoticeText("Riya", 50, "Connector")).toContain("You're now a Connector");
  });

  it("has a kill switch", () => {
    expect(isInviteLoopEnabled({})).toBe(true);
    expect(isInviteLoopEnabled({ INVITE_APPLAUSE_ENABLED: "false" })).toBe(false);
  });
});

describe("college milestones", () => {
  it("celebrates the highest milestone crossed this week, once", () => {
    expect(pickMilestone(4, 2)).toBeNull();
    expect(pickMilestone(5, 4)).toBe(5);
    expect(pickMilestone(12, 4)).toBe(10);
    expect(pickMilestone(12, 4, new Set([10]))).toBe(5);
    expect(pickMilestone(12, 4, new Set([5, 10]))).toBeNull();
    expect(pickMilestone(260, 240)).toBe(250);
  });
  it("never celebrates an old crossing late", () => {
    expect(pickMilestone(38, 30)).toBeNull();
    expect(pickMilestone(38, 20)).toBe(25);
  });
  it("thanks up to 3 top inviters and ends with a share line", () => {
    const body = buildMilestonePost({
      collegeName: "Birla Institute of Technology, Mesra",
      milestone: 50,
      members: 52,
      topInviters: ["a", "b", "c", "d"],
      seed: "x",
    });
    expect(body).toContain("50");
    expect(body).toContain("52");
    expect(body).toContain("@a @b and @c");
    expect(body).not.toContain("@d");
    expect(body).toContain("campusloop.space/invites");
  });
  it("skips the thanks line when nobody invited", () => {
    expect(buildMilestonePost({ collegeName: "X", milestone: 5, members: 5, topInviters: [], seed: "x" })).not.toContain("Thanks to");
  });
});

describe("weekly shoutout", () => {
  it("runs on Sunday evening IST only", () => {
    // Sunday 6 Dec 2026, 18:30 IST = 13:00 UTC.
    expect(isWeeklyShoutoutTime(new Date("2026-12-06T13:00:00Z"))).toBe(true);
    // Sunday 17:00 IST.
    expect(isWeeklyShoutoutTime(new Date("2026-12-06T11:30:00Z"))).toBe(false);
    // Monday 00:30 IST is still Sunday in UTC.
    expect(isWeeklyShoutoutTime(new Date("2026-12-06T19:00:00Z"))).toBe(false);
  });
  it("tags the top 3 and is skipped when nobody invited", () => {
    expect(buildWeeklyShoutout([], "w")).toBeNull();
    expect(buildWeeklyShoutout([{ username: "a", invites: 0 }], "w")).toBeNull();
    const body = buildWeeklyShoutout(
      [
        { username: "a", invites: 4 },
        { username: "b", invites: 1 },
        { username: "c", invites: 1 },
        { username: "d", invites: 1 },
      ],
      "w"
    );
    expect(body).toContain("@a brought 4 friends");
    expect(body).toContain("@b brought 1 friend");
    expect(body).not.toContain("@d");
    expect(body).toContain(CONNECTOR_TAG);
  });
});

describe("share text", () => {
  const link = "https://campusloop.space/join?invite=riya";
  it("quotes the real college count", () => {
    expect(buildInviteMessage({ collegeName: "BIT Mesra", members: 38, link })).toBe(
      "38 people from BIT Mesra are already on CampusLoop: confessions, events, free courses. Get in with my link: https://campusloop.space/join?invite=riya"
    );
  });
  it("leaves out tiny or missing counts", () => {
    expect(buildInviteMessage({ collegeName: "BIT Mesra", members: 2, link })).not.toMatch(/\d+ people/);
    expect(buildInviteMessage({ collegeName: null, members: null, link })).toContain(link);
  });
  it("keeps short college names whole", () => {
    expect(shortCollegeName("Birla Institute of Technology, Mesra")).toBe("Birla Institute of Technology, Mesra");
    expect(shortCollegeName("Indian Institute of Information Technology, Design and Manufacturing, Jabalpur")).toBe(
      "Indian Institute of Information Technology"
    );
    expect(shortCollegeName("  ")).toBeNull();
  });
  it("builds a WhatsApp link", () => {
    expect(whatsappShareUrl("hi & bye")).toBe("https://wa.me/?text=hi%20%26%20bye");
  });
});

describe("invite nudge", () => {
  it("shows at most once per IST day", () => {
    const now = new Date("2026-12-06T10:00:00Z");
    expect(canShowInviteNudge(null, now)).toBe(true);
    expect(canShowInviteNudge("2026-12-06", now)).toBe(false);
    expect(canShowInviteNudge("2026-12-05", now)).toBe(true);
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeDb, type FakeDb } from "@/test/fake-db";

let db: FakeDb;
let firstPostHeld = false;
vi.mock("@/server/db", () => ({ getDb: () => db }));
vi.mock("@/server/auth/trust-server", () => ({ shouldHoldMemberPost: async () => firstPostHeld }));

const { checkMemberSpam, refuseMemberLink, refuseSpamComment } = await import("./member-spam");
const { decideEditedPost, decidePostStatus } = await import("./post-status");

const member = { id: "p_member", role: "STUDENT", isCollegeVerified: false };
const verified = { id: "p_verified", role: "STUDENT", isCollegeVerified: true };
const moderator = { id: "p_mod", role: "MODERATOR", isCollegeVerified: false };

const ADVERT = "Compare HR software plans here https://telegra.ph/hr-tools";
const NEW_SITE = "My college fest page https://techfest-example.org";
const clean = { status: "PUBLISHED" as const, riskScore: 0 };

const linkPost = (status = "PUBLISHED") => ({
  title: null,
  body: "See https://some-shop.example/page",
  status,
  createdAt: new Date(),
});

/** checkMemberSpam reads the member's posts first, then their comments. */
function history(posts: unknown[], comments: unknown[] = []) {
  db.selectResults.push(posts, comments);
}

beforeEach(() => {
  db = createFakeDb();
  firstPostHeld = false;
});

describe("checkMemberSpam", () => {
  it.each([verified, moderator])("never checks $id", async (profile) => {
    expect(await checkMemberSpam(profile, ADVERT, "post")).toEqual({ action: "allow" });
    expect(db.select).not.toHaveBeenCalled();
  });

  it("skips the queries for a comment without a link", async () => {
    expect(await checkMemberSpam(member, "Good luck for the exam", "comment")).toEqual({ action: "allow" });
    expect(db.select).not.toHaveBeenCalled();
  });

  it("holds the third post with an unknown link in a week", async () => {
    history([linkPost(), linkPost()]);
    expect((await checkMemberSpam(member, NEW_SITE, "post")).action).toBe("hold");
  });

  it("counts only a member's own words in a repost", async () => {
    const repost = (repostComment: string | null) => ({ ...linkPost(), repostOfId: "p1", repostComment });
    history([repost(null), repost(null)]);
    expect((await checkMemberSpam(member, NEW_SITE, "post")).action).toBe("allow");
    history([repost("https://a.example.net"), repost("https://b.example.net")]);
    expect((await checkMemberSpam(member, NEW_SITE, "post")).action).toBe("hold");
  });

  it("still judges the text itself when the database can't be read", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    db.select.mockImplementation(() => {
      throw new Error("down");
    });
    expect((await checkMemberSpam(member, ADVERT, "post")).action).toBe("hold");
    expect((await checkMemberSpam(member, "When is the mid-sem?", "post")).action).toBe("allow");
  });
});

describe("decidePostStatus", () => {
  it("publishes an ordinary post", async () => {
    history([]);
    const decision = await decidePostStatus(member, { text: "Anyone up for badminton?", safety: clean, anonymous: false });
    expect(decision).toEqual({ ok: true, status: "PUBLISHED", riskScore: 0, heldFor: null });
  });

  it("holds an advert and says why", async () => {
    history([]);
    const decision = await decidePostStatus(member, { text: ADVERT, safety: clean, anonymous: false });
    expect(decision).toMatchObject({ ok: true, status: "PENDING_REVIEW", heldFor: expect.any(String) });
    expect(decision.ok && decision.riskScore).toBeGreaterThan(0);
  });

  it("refuses more posts while five already wait", async () => {
    history(Array.from({ length: 5 }, () => linkPost("PENDING_REVIEW")));
    expect((await decidePostStatus(member, { text: ADVERT, safety: clean, anonymous: false })).ok).toBe(false);
  });

  it("holds one outside link in an anonymous post, because nothing counts them", async () => {
    const decision = await decidePostStatus(member, { text: ADVERT, safety: clean, anonymous: true });
    expect(decision).toMatchObject({ ok: true, status: "PENDING_REVIEW" });
  });

  it("holds a first post, and never releases one the safety filter held", async () => {
    history([]);
    firstPostHeld = true;
    expect(await decidePostStatus(member, { text: "Hi all", safety: clean, anonymous: false })).toMatchObject({
      status: "PENDING_REVIEW",
      heldFor: null,
    });
    history([]);
    firstPostHeld = false;
    const flagged = { status: "PENDING_REVIEW" as const, riskScore: 40 };
    expect(await decidePostStatus(member, { text: "Hi all", safety: flagged, anonymous: false })).toMatchObject({
      status: "PENDING_REVIEW",
      riskScore: 40,
    });
  });

  it("lets a verified student post any link", async () => {
    expect(await decidePostStatus(verified, { text: ADVERT, safety: clean, anonymous: false })).toMatchObject({
      status: "PUBLISHED",
    });
  });
});

describe("decideEditedPost", () => {
  it("sends an edit that adds an advert to review", async () => {
    history([]);
    const edit = { text: ADVERT, safety: clean, anonymous: false, postId: "p1" };
    expect(await decideEditedPost(member, edit)).toMatchObject({ status: "PENDING_REVIEW" });
    expect(await decideEditedPost(verified, edit)).toMatchObject({ status: "PUBLISHED" });
  });

  it("holds one unknown link added to an anonymous post", async () => {
    const edit = { text: NEW_SITE, safety: clean, anonymous: true, postId: "p1" };
    expect(await decideEditedPost(member, edit)).toMatchObject({ status: "PENDING_REVIEW" });
  });
});

describe("places without a review queue", () => {
  it("refuses an unverified member's advert with a reason", async () => {
    const res = refuseMemberLink(member, "Great read", null, ADVERT);
    expect(res?.status).toBe(403);
    expect(await res?.json()).toMatchObject({ code: "LOOKS_LIKE_ADVERT" });
    expect(refuseMemberLink(member, "Great read", undefined)).toBeNull();
    expect(refuseMemberLink(verified, ADVERT)).toBeNull();
  });

  it("refuses a comment that would need review", async () => {
    history([]);
    expect((await refuseSpamComment(member, ADVERT))?.status).toBe(403);
    expect(await refuseSpamComment(member, "Thanks, this helped")).toBeNull();
  });

  it("refuses the first unknown link in an anonymous comment, because nothing counts them", async () => {
    history([]);
    expect(await refuseSpamComment(member, NEW_SITE)).toBeNull();
    expect((await refuseSpamComment(member, NEW_SITE, true))?.status).toBe(403);
  });
});

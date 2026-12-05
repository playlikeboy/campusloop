import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { GET } from "@/app/join/route";
import {
  buildJoinTarget,
  checkInviteCredit,
  cleanInviteCode,
  inviteUrl,
  normalizeEmail,
  pickInviter,
  REFERRAL_DAILY_CREDIT_CAP,
} from "./invite";

describe("cleanInviteCode", () => {
  it("normalises a username", () => {
    expect(cleanInviteCode(" @Riya_01 ")).toBe("riya_01");
  });
  it("rejects anything that cannot be a username", () => {
    for (const bad of ["", "ab", "a b c", "../etc", "x".repeat(31), "<script>", null, undefined]) {
      expect(cleanInviteCode(bad)).toBeNull();
    }
  });
});

describe("pickInviter", () => {
  it("prefers the invite cookie over the generic ref cookie", () => {
    expect(pickInviter("riya", "campaign_x")).toBe("riya");
    expect(pickInviter(undefined, "arjun")).toBe("arjun");
    expect(pickInviter("!!", undefined)).toBeNull();
  });
});

describe("buildJoinTarget", () => {
  it("defaults to sign-up and keeps the college hint and UTM tags", () => {
    const target = buildJoinTarget(
      new URLSearchParams("invite=riya&college=bit-mesra&utm_source=instagram&utm_campaign=reel12&x=1")
    );
    expect(target).toBe("/sign-up?college=bit-mesra&utm_source=instagram&utm_campaign=reel12");
  });
  it("honours sign-in mode and a local return path only", () => {
    const signIn = buildJoinTarget(new URLSearchParams("mode=signin&returnUrl=/events"));
    expect(signIn).toBe("/sign-in?returnTo=%2Fevents");
    expect(buildJoinTarget(new URLSearchParams("returnUrl=//evil.example"))).toBe("/sign-up");
    expect(buildJoinTarget(new URLSearchParams("returnTo=https://evil.example"))).toBe("/sign-up");
  });
});

describe("normalizeEmail", () => {
  it("drops +tags, case and Gmail dots", () => {
    expect(normalizeEmail(" Riya.K+campus@GoogleMail.com ")).toEqual({ local: "riyak", domain: "gmail.com" });
    expect(normalizeEmail("a.b+x@bitmesra.ac.in")).toEqual({ local: "a.b", domain: "bitmesra.ac.in" });
  });
  it("rejects non-addresses", () => {
    for (const bad of ["", "nope", "@x.com", "a@", null, undefined]) expect(normalizeEmail(bad)).toBeNull();
  });
});

describe("checkInviteCredit", () => {
  const inviter = { id: "p1", userId: "u1", email: "riya@gmail.com", status: "ACTIVE", isAi: false };
  const invited = { id: "p2", userId: "u2", email: "arjun@yahoo.com", status: "ACTIVE", isAi: false };

  it("credits a different, active member with any email", () => {
    expect(checkInviteCredit({ inviter, invited })).toEqual({ ok: true });
  });
  it("refuses a self-invite by profile or auth user", () => {
    expect(checkInviteCredit({ inviter, invited: { ...invited, id: "p1" } })).toEqual({ ok: false, reason: "self" });
    expect(checkInviteCredit({ inviter, invited: { ...invited, userId: "u1" } })).toEqual({ ok: false, reason: "self" });
  });
  it("refuses a second account on the same mailbox or the same handle elsewhere", () => {
    const alias = { ...invited, email: "r.i.y.a+alt@googlemail.com" };
    expect(checkInviteCredit({ inviter, invited: alias })).toEqual({ ok: false, reason: "same_email" });
    const otherProvider = { ...invited, email: "riya@outlook.com" };
    expect(checkInviteCredit({ inviter, invited: otherProvider })).toEqual({ ok: false, reason: "same_email" });
  });
  it("refuses banned or suspended accounts and AI inviters", () => {
    expect(checkInviteCredit({ inviter: { ...inviter, status: "BANNED" }, invited }).ok).toBe(false);
    expect(checkInviteCredit({ inviter, invited: { ...invited, status: "SUSPENDED" } }).ok).toBe(false);
    expect(checkInviteCredit({ inviter: { ...inviter, isAi: true }, invited }).ok).toBe(false);
    expect(checkInviteCredit({ inviter: null, invited }).ok).toBe(false);
  });
  it("caps credited invites at 20 a day", () => {
    expect(REFERRAL_DAILY_CREDIT_CAP).toBe(20);
  });
});

describe("inviteUrl", () => {
  it("builds the public link", () => {
    expect(inviteUrl("Riya")).toBe("https://campusloop.space/join?invite=riya");
  });
});

describe("GET /join", () => {
  it("sets the invite cookie and redirects to sign-up", () => {
    const res = GET(new NextRequest("https://campusloop.space/join?invite=Riya&utm_source=instagram"));
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("https://campusloop.space/sign-up?utm_source=instagram");
    expect(res.cookies.get("cl_referred_by")?.value).toBe("riya");
  });
  it("accepts ?ref= and sets no cookie for a bad code", () => {
    const viaRef = GET(new NextRequest("https://campusloop.space/join?ref=arjun"));
    expect(viaRef.cookies.get("cl_referred_by")?.value).toBe("arjun");
    const bad = GET(new NextRequest("https://campusloop.space/join?invite=a%20b"));
    expect(bad.cookies.get("cl_referred_by")).toBeUndefined();
    expect(bad.headers.get("location")).toBe("https://campusloop.space/sign-up");
  });
});

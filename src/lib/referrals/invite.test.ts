import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const clicks = vi.hoisted(() => ({ logged: [] as string[] }));
vi.mock("@/server/referrals/clicks", () => ({
  logInviteClick: vi.fn(async (username: string) => {
    clicks.logged.push(username);
  }),
}));

import { GET } from "@/app/join/route";
import {
  ATTRIBUTION_COOKIES,
  buildJoinTarget,
  checkInviteCredit,
  cleanInviteCode,
  inviteUrl,
  normalizeEmail,
  inviteCookieOptions,
  pickInviter,
  REFERRAL_DAILY_CREDIT_CAP,
  resolveInviterUsername,
} from "./invite";

beforeEach(() => {
  clicks.logged = [];
});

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
    expect(target).toBe("/sign-up?invite=riya&college=bit-mesra&utm_source=instagram&utm_campaign=reel12");
    expect(buildJoinTarget(new URLSearchParams("invite=@Riya_K"))).toBe("/sign-up?invite=riya_k");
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
    // The invite rides along in the URL too, in case the cookie stays behind in an in-app browser.
    expect(res.headers.get("location")).toBe("https://campusloop.space/sign-up?invite=riya&utm_source=instagram");
    expect(res.cookies.get("cl_referred_by")?.value).toBe("riya");
  });
  it("sets a host-only, path=/, SameSite=Lax cookie for 7 days that survives the OAuth round trip", () => {
    const res = GET(new NextRequest("https://campusloop.space/join?invite=%40Riya"));
    const header = res.headers.getSetCookie().find((c) => c.startsWith("cl_referred_by="));
    expect(header).toMatch(/^cl_referred_by=riya;/);
    expect(header).toMatch(/Path=\//);
    expect(header).toMatch(/Max-Age=604800/);
    expect(header).toMatch(/SameSite=lax/i);
    expect(header).not.toMatch(/Domain=|HttpOnly/i);
  });
  it("logs each invite click for the admin table, but not link-preview bots", () => {
    GET(new NextRequest("https://campusloop.space/join?invite=riya", { headers: { "user-agent": "Mozilla/5.0 (Linux; Android 14)" } }));
    GET(new NextRequest("https://campusloop.space/join?invite=riya", { headers: { "user-agent": "WhatsApp/2.23.20.0 A" } }));
    GET(new NextRequest("https://campusloop.space/join"));
    expect(clicks.logged).toEqual(["riya"]);
  });
  it("accepts ?ref= and sets no cookie for a bad code", () => {
    const viaRef = GET(new NextRequest("https://campusloop.space/join?ref=arjun"));
    expect(viaRef.cookies.get("cl_referred_by")?.value).toBe("arjun");
    const bad = GET(new NextRequest("https://campusloop.space/join?invite=a%20b"));
    expect(bad.cookies.get("cl_referred_by")).toBeUndefined();
    expect(bad.headers.get("location")).toBe("https://campusloop.space/sign-up");
  });
});

describe("resolveInviterUsername", () => {
  it("prefers the typed answer, then the invite cookie, then the ref cookie", () => {
    expect(resolveInviterUsername({ typed: "@Arjun", inviteCookie: "riya" })).toBe("arjun");
    expect(resolveInviterUsername({ typed: "", inviteCookie: "riya", refCookie: "kabir" })).toBe("riya");
    expect(resolveInviterUsername({ typed: "a b", refCookie: "kabir" })).toBe("kabir");
    expect(resolveInviterUsername({})).toBeNull();
  });
});

describe("attribution cookies", () => {
  it("names both invite cookies, which sign-out must keep", () => {
    expect(ATTRIBUTION_COOKIES).toEqual(["cl_referred_by", "campusloop_ref"]);
  });
  it("uses Lax, path / and 7 days", () => {
    expect(inviteCookieOptions(true)).toEqual({ path: "/", maxAge: 604800, sameSite: "lax", secure: true });
  });
});

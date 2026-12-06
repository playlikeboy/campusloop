import { NextRequest, NextResponse } from "next/server";
import { describe, expect, it } from "vitest";
import { rememberInvite } from "./remember-invite";

const run = (url: string, init?: ConstructorParameters<typeof NextRequest>[1]) => {
  const res = NextResponse.next();
  rememberInvite(new NextRequest(url, init), res);
  return res.cookies.get("cl_referred_by")?.value;
};

describe("rememberInvite (middleware)", () => {
  it("restores the invite cookie from ?invite= on sign-up, e.g. after copying the link out of an in-app browser", () => {
    expect(run("https://campusloop.space/sign-up?invite=@Riya")).toBe("riya");
  });
  it("ignores bad codes, API calls, POSTs and an unchanged cookie", () => {
    expect(run("https://campusloop.space/sign-up?invite=a%20b")).toBeUndefined();
    expect(run("https://campusloop.space/api/feed?invite=riya")).toBeUndefined();
    expect(run("https://campusloop.space/sign-up?invite=riya", { method: "POST" })).toBeUndefined();
    expect(run("https://campusloop.space/sign-up?invite=riya", { headers: { cookie: "cl_referred_by=riya" } })).toBeUndefined();
  });
});

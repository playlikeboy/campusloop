import { describe, expect, it } from "vitest";
import { hasSignedInSessionCookie, isAnonymousAccessCookie } from "./auth-cookie";

function jwt(payload: Record<string, unknown>): string {
  const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
  return `${b64({ alg: "ES256" })}.${b64(payload)}.sig`;
}
const access = (payload: Record<string, unknown>) =>
  `hexclave-access=${encodeURIComponent(JSON.stringify(["rt", jwt(payload)]))}`;

describe("hasSignedInSessionCookie", () => {
  it("is false with no refresh cookie", () => {
    expect(hasSignedInSessionCookie("theme=dark")).toBe(false);
  });
  it("is true for a real member's refresh cookie", () => {
    expect(hasSignedInSessionCookie("hexclave-refresh-abc=x")).toBe(true);
    expect(hasSignedInSessionCookie(`hexclave-refresh-abc=x; ${access({ sub: "u1", is_anonymous: false })}`)).toBe(true);
    expect(hasSignedInSessionCookie("__Host-stack-refresh-abc=x")).toBe(true);
  });
  it("ignores an anonymous session, so public pages skip /api/profile/me", () => {
    const cookie = `hexclave-refresh-abc=x; ${access({ sub: "anon", is_anonymous: true })}`;
    expect(isAnonymousAccessCookie(cookie)).toBe(true);
    expect(hasSignedInSessionCookie(cookie)).toBe(false);
  });
  it("treats an unreadable access cookie as not anonymous", () => {
    expect(isAnonymousAccessCookie("hexclave-access=garbage")).toBe(false);
    expect(hasSignedInSessionCookie("hexclave-refresh-abc=x; hexclave-access=%5B%22a%22%5D")).toBe(true);
  });
});

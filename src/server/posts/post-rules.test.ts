import { describe, expect, it } from "vitest";
import {
  canDeleteOwnContent,
  canSeePostThread,
  editedPostStatus,
  isAllowedUploadUrl,
  isPostScope,
  postEditRefusal,
  replyToUserIdIsValid,
  toggledArchiveStatus,
} from "./post-rules";

describe("editedPostStatus", () => {
  it("keeps a live post live when the edit is clean", () => {
    expect(editedPostStatus("PUBLISHED", "PUBLISHED")).toBe("PUBLISHED");
  });
  it("sends a live post to review when the edit trips the safety check", () => {
    expect(editedPostStatus("PUBLISHED", "PENDING_REVIEW")).toBe("PENDING_REVIEW");
  });
  it("never republishes a held, hidden or archived post", () => {
    expect(editedPostStatus("PENDING_REVIEW", "PUBLISHED")).toBe("PENDING_REVIEW");
    expect(editedPostStatus("HIDDEN", "PUBLISHED")).toBe("HIDDEN");
    expect(editedPostStatus("ARCHIVED", "PUBLISHED")).toBe("ARCHIVED");
  });
});

describe("postEditRefusal", () => {
  it("refuses edits to deleted posts with 400", () => {
    expect(postEditRefusal("DELETED", { id: "a" })?.status).toBe(400);
  });
  it("refuses author edits to hidden posts with 403", () => {
    expect(postEditRefusal("HIDDEN", { id: "a", role: "STUDENT" })?.status).toBe(403);
  });
  it("lets staff edit a hidden post and anyone edit a live one", () => {
    expect(postEditRefusal("HIDDEN", { id: "a", role: "MODERATOR" })).toBeNull();
    expect(postEditRefusal("PUBLISHED", { id: "a" })).toBeNull();
  });
});

describe("isPostScope", () => {
  it("accepts the four scopes only", () => {
    for (const s of ["CAMPUS", "STATE", "INDIA", "GLOBAL"]) expect(isPostScope(s)).toBe(true);
    expect(isPostScope("WORLD")).toBe(false);
    expect(isPostScope(5)).toBe(false);
  });
});

describe("canSeePostThread", () => {
  const post = (status: string) => ({ status, authorId: "author" });
  it("shows live threads to everyone, signed in or not", () => {
    expect(canSeePostThread(post("PUBLISHED"), null)).toBe(true);
  });
  it("hides deleted threads from everyone, even staff", () => {
    expect(canSeePostThread(post("DELETED"), { id: "x", role: "ADMIN" })).toBe(false);
  });
  it("shows hidden or held threads only to the author and staff", () => {
    expect(canSeePostThread(post("HIDDEN"), null)).toBe(false);
    expect(canSeePostThread(post("HIDDEN"), { id: "someone" })).toBe(false);
    expect(canSeePostThread(post("PENDING_REVIEW"), { id: "author" })).toBe(true);
    expect(canSeePostThread(post("HIDDEN"), { id: "mod", role: "MODERATOR" })).toBe(true);
  });
});

describe("canDeleteOwnContent", () => {
  it("allows the owner and staff, nobody else", () => {
    expect(canDeleteOwnContent("me", { id: "me" })).toBe(true);
    expect(canDeleteOwnContent("other", { id: "me", role: "ADMIN" })).toBe(true);
    expect(canDeleteOwnContent("other", { id: "me" })).toBe(false);
    expect(canDeleteOwnContent(null, { id: "me" })).toBe(false);
    expect(canDeleteOwnContent("me", null)).toBe(false);
  });
});

describe("isAllowedUploadUrl", () => {
  it("accepts ImgBB and our R2 file route", () => {
    expect(isAllowedUploadUrl("https://i.ibb.co/abc/photo.png")).toBe(true);
    expect(isAllowedUploadUrl("/api/files/r2/uploads/2026/a.webp")).toBe(true);
    expect(isAllowedUploadUrl("https://campusloop.space/api/files/r2/uploads/a.webp")).toBe(true);
  });
  it("rejects other hosts, http, credentials, ports and path tricks", () => {
    expect(isAllowedUploadUrl("https://evil.example/a.png")).toBe(false);
    expect(isAllowedUploadUrl("http://i.ibb.co/a.png")).toBe(false);
    expect(isAllowedUploadUrl("https://user:pw@i.ibb.co/a.png")).toBe(false);
    expect(isAllowedUploadUrl("https://i.ibb.co:8443/a.png")).toBe(false);
    expect(isAllowedUploadUrl("https://i.ibb.co.evil.example/a.png")).toBe(false);
    expect(isAllowedUploadUrl("/api/files/r2/../../etc/passwd")).toBe(false);
    expect(isAllowedUploadUrl("https://campusloop.space/somewhere/else.png")).toBe(false);
    expect(isAllowedUploadUrl("javascript:alert(1)")).toBe(false);
    expect(isAllowedUploadUrl(42)).toBe(false);
  });
});

describe("replyToUserIdIsValid", () => {
  it("allows no reply target", () => {
    expect(replyToUserIdIsValid(undefined, null)).toBe(true);
    expect(replyToUserIdIsValid("", null)).toBe(true);
  });
  it("allows only the parent comment's named author", () => {
    expect(replyToUserIdIsValid("bob", { authorId: "bob" })).toBe(true);
    expect(replyToUserIdIsValid("eve", { authorId: "bob" })).toBe(false);
    expect(replyToUserIdIsValid("bob", null)).toBe(false);
    expect(replyToUserIdIsValid("bob", { authorId: null, isAnonymous: true })).toBe(false);
  });
});

describe("toggledArchiveStatus", () => {
  it("moves a live post in and out of the archive", () => {
    expect(toggledArchiveStatus("PUBLISHED")).toBe("ARCHIVED");
    expect(toggledArchiveStatus("ARCHIVED")).toBe("PUBLISHED");
  });
  it.each(["PENDING_REVIEW", "HIDDEN", "DELETED"])("never lets a %s post be published through the archive", (status) => {
    expect(toggledArchiveStatus(status)).toBeNull();
  });
});

import { NextRequest } from "next/server";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { hexclaveServerApp } from "@/server/auth/hexclave";
import { putR2Object } from "@/server/platform/r2";
import { createFakeDb, type FakeDb } from "@/test/fake-db";

let db: FakeDb;
vi.mock("@/server/db", () => ({ getDb: () => db }));

const { GET } = await import("./route");

const PRIVATE_KEY = "private/student_1/id-card.pdf";
const PASSKEY = "admin-passkey-for-tests";
const PDF = new Uint8Array([1, 2, 3]);

const openParts = (parts: string[], headers: Record<string, string> = {}) =>
  GET(new NextRequest("https://campusloop.space/api/files/r2/file", { headers }), {
    params: Promise.resolve({ key: parts }),
  });
const open = (key: string, headers?: Record<string, string>) => openParts(key.split("/"), headers);

/** Signs in with this account id; `profile` is the matching row in user_profiles. */
function signInAs(id: string, profile?: { id: string; role: string }) {
  vi.mocked(hexclaveServerApp.getUser).mockResolvedValue({ id } as never);
  if (profile) db.rows.userProfiles = [profile];
}

function expectNeverCached(res: Response) {
  expect(res.headers.get("Cache-Control")).toBe("private, no-cache, no-store, must-revalidate");
  expect(res.headers.get("Pragma")).toBe("no-cache");
}

beforeAll(async () => {
  await putR2Object(PRIVATE_KEY, PDF, "application/pdf", { isPrivate: "true", uploadedBy: "student_1" });
});

beforeEach(() => {
  db = createFakeDb();
  vi.mocked(hexclaveServerApp.getUser)
    .mockReset()
    .mockResolvedValue(null as never);
  vi.stubEnv("UPLOAD_API_KEY", "");
  vi.stubEnv("ADMIN_PASSKEY", PASSKEY);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("private student documents", () => {
  it("ask a signed-out visitor to sign in, and are never cached", async () => {
    const res = await open(PRIVATE_KEY);
    expect(res.status).toBe(401);
    expectNeverCached(res);
  });

  it("are refused to another student", async () => {
    signInAs("student_2", { id: "profile_2", role: "STUDENT" });
    const res = await open(PRIVATE_KEY);
    expect(res.status).toBe(403);
    expectNeverCached(res);
    expect(await res.text()).not.toContain("student_1");
  });

  it.each([
    ["their owner, known by account id", "student_1", { id: "profile_1", role: "STUDENT" }],
    ["their owner, known by profile id", "account_1", { id: "student_1", role: "STUDENT" }],
    ["an admin", "account_9", { id: "profile_9", role: "ADMIN" }],
  ])("open for %s, and are still never cached", async (_case, accountId, profile) => {
    signInAs(accountId, profile);
    const res = await open(PRIVATE_KEY);
    expect(res.status).toBe(200);
    expectNeverCached(res);
    expect(res.headers.get("Content-Type")).toBe("application/pdf");
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(PDF);
  });

  it.each([
    ["authorization", `Bearer ${PASSKEY}`],
    ["x-api-key", PASSKEY],
    ["x-admin-passkey", PASSKEY],
  ])("open with the admin passkey in %s", async (header, value) => {
    const res = await open(PRIVATE_KEY, { [header]: value });
    expect(res.status).toBe(200);
    expectNeverCached(res);
  });

  it("stay closed with a wrong passkey, and with an empty one when none is configured", async () => {
    expect((await open(PRIVATE_KEY, { authorization: "Bearer wrong" })).status).toBe(401);
    vi.stubEnv("ADMIN_PASSKEY", "");
    expect((await open(PRIVATE_KEY, { authorization: "Bearer " })).status).toBe(401);
    expect((await open(PRIVATE_KEY, { "x-api-key": "" })).status).toBe(401);
  });

  it.each([
    ["the private/ folder without any metadata", "private/student_1/notes.pdf", {}],
    [
      "isPrivate metadata outside that folder",
      "documents/student_1/a.pdf",
      { isPrivate: "true", uploadedBy: "student_1" },
    ],
    [
      "privacy metadata outside that folder",
      "documents/student_1/b.pdf",
      { privacy: "private", uploadedBy: "student_1" },
    ],
  ])("are recognised by %s", async (_case, key, metadata) => {
    await putR2Object(key, PDF, "application/pdf", metadata as Record<string, string>);
    expect((await open(key)).status).toBe(401);
    signInAs("student_2", { id: "profile_2", role: "STUDENT" });
    expect((await open(key)).status).toBe(403);
    signInAs("student_1", { id: "profile_1", role: "STUDENT" });
    expect((await open(key)).status).toBe(200);
  });
});

describe("what a file may do in the browser", () => {
  const stored = async (key: string, type: string) => {
    await putR2Object(key, PDF, type, { uploadedBy: "student_1" });
    return open(key);
  };

  it.each(["text/xsl", "text/xml", "image/svg+xml", "multipart/x-mixed-replace; boundary=x", "text/html"])(
    "a file that was stored as %s only downloads, and could run nothing",
    async (type) => {
      const res = await stored("files/old.txt", type);
      expect(res.status).toBe(200);
      expect(res.headers.get("Content-Disposition")).toBe("attachment");
      expect(res.headers.get("Content-Security-Policy")).toBe("default-src 'none'; sandbox");
      expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
    }
  );

  it.each(["image/png", "video/mp4", "audio/webm;codecs=opus", "application/pdf"])(
    "a file of type %s opens in the page",
    async (type) => {
      const res = await stored("images/new.png", type);
      expect(res.headers.get("Content-Disposition")).toBeNull();
      expect(res.headers.get("Content-Security-Policy")).toBeNull();
    }
  );
});

// `..` as a whole path part is covered in src/server/platform/r2-pipeline.test.ts.
describe("path traversal", () => {
  it.each([
    ["`..` inside a longer part", ["images", "..student_1", "id-card.pdf"]],
    // A decoded %2F would hide the private/ folder: the first part is then not "private".
    ["a slash inside a part", ["private/student_1", "id-card.pdf"]],
    ["a backslash inside a part", ["private\\student_1", "id-card.pdf"]],
    ["a null byte", ["images", "avatar.png\0.pdf"]],
  ])("rejects %s", async (_case, parts) => {
    const res = await openParts(parts);
    expect(res.status).toBe(400);
    expect(await res.text()).toBe("Invalid file path");
  });
});

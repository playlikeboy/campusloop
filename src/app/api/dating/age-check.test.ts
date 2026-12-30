import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { secretCrushAttempts, secretCrushes, swipes } from "@/server/db/schema";
import { hexclaveServerApp } from "@/server/auth/hexclave";
import { createFakeDb, type FakeDb, fakeProfile } from "@/test/fake-db";

const ADULT = "2001-06-05";
const MINOR = `${new Date().getUTCFullYear() - 15}-01-01`;

let db: FakeDb;
let profile = fakeProfile({ dob: ADULT });

vi.mock("@/server/db", () => ({ getDb: () => db }));
vi.mock("@/server/auth/require-profile", () => ({
  requireProfile: vi.fn(async () => ({ ok: true, user: { id: "user-me" }, profile })),
}));
vi.mock("@/server/auth/trust-server", () => ({ requireCapability: vi.fn(async () => null) }));
vi.mock("@/server/notifications/notifications", () => ({ createNotification: vi.fn(async () => undefined) }));
vi.mock("@/server/telegram/admin-log", () => ({ logAdminEvent: vi.fn() }));
vi.mock("@/server/chat/direct-conversation", () => ({
  findOrCreateDirectConversation: vi.fn(async () => ({ id: "conv-1", created: true })),
}));
vi.mock("@/server/growth/engagement-prefs", () => ({
  getGrowthPrefs: vi.fn(async () => ({ crushHintsUnlocked: true })),
  isMissingTable: () => false,
  markCrushHintsUnlocked: vi.fn(),
  refundPoints: vi.fn(),
  spendPoints: vi.fn(async () => ({ ok: true })),
}));

const crush = await import("./crush/route");
const search = await import("./crush/search/route");
const hints = await import("./crush/hints/route");
const likes = await import("./likes/route");
const matches = await import("./matches/route");
const preferences = await import("./preferences/route");
const profiles = await import("./profiles/route");
const swipe = await import("./swipe/route");

const url = "http://x/api/dating?q=asha&targetId=them";
const send = (method: string, body: unknown = { targetId: "them", direction: "LIKE" }) =>
  new Request(url, { method, body: JSON.stringify(body) }) as never;
const get = () => new Request(url) as never;

/** Every handler under /api/dating, by name, so a new one has to be added here (see the last test). */
const HANDLERS: Record<string, () => Promise<Response>> = {
  "crush GET": () => crush.GET(),
  "crush POST": () => crush.POST(send("POST")),
  "crush DELETE": () => crush.DELETE(send("DELETE")),
  "crush/search GET": () => search.GET(get()),
  "crush/hints GET": () => hints.GET(),
  "crush/hints POST": () => hints.POST(),
  "likes GET": () => likes.GET(),
  "matches GET": () => matches.GET(),
  "preferences GET": () => preferences.GET(),
  "preferences PATCH": () => preferences.PATCH(send("PATCH", { scope: "CAMPUS" })),
  "profiles GET": () => profiles.GET(get()),
  "swipe POST": () => swipe.POST(send("POST")),
  "swipe DELETE": () => swipe.DELETE(send("DELETE")),
};

function signInAs(dob: string | null) {
  profile = fakeProfile({ dob, gender: "OTHER" });
  db.rows.userProfiles = [profile];
}

beforeEach(() => {
  db = createFakeDb();
  vi.mocked(hexclaveServerApp.getUser).mockResolvedValue({ id: "user-me" } as never);
  signInAs(ADULT);
});

describe("the 18+ check on /api/dating", () => {
  it.each(Object.keys(HANDLERS))("%s refuses a member under 18 and writes nothing", async (name) => {
    signInAs(MINOR);
    const res = await HANDLERS[name]();
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ code: "AGE_UNDER_18" });
    expect(db.writes).toHaveLength(0);
  });

  it.each(Object.keys(HANDLERS))("%s asks a member without a birth date for one", async (name) => {
    signInAs(null);
    const res = await HANDLERS[name]();
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ code: "AGE_REQUIRED" });
    expect(db.writes).toHaveLength(0);
  });

  it("covers every handler in the folder", () => {
    const root = join(process.cwd(), "src/app/api/dating");
    const found = readdirSync(root, { recursive: true, encoding: "utf8" })
      .filter((file) => file.endsWith("route.ts"))
      .flatMap((file) =>
        [...readFileSync(join(root, file), "utf8").matchAll(/export async function (GET|POST|PUT|PATCH|DELETE)\(/g)].map(
          (match) => `${file.replace(/\/route\.ts$/, "")} ${match[1]}`
        )
      );
    expect(found.sort()).toEqual(Object.keys(HANDLERS).sort());
  });
});

describe("members under 18 stay out of what adults see", () => {
  const target = (dob: string | null) => ({ id: "them", displayName: "Them", status: "ACTIVE", isAi: false, dob });

  it.each([
    ["crush POST", secretCrushAttempts],
    ["swipe POST", swipes],
  ])("%s answers 404 for a target under 18, as for a missing one", async (name, table) => {
    db.rows.userProfiles = [target(MINOR)];
    const res = await HANDLERS[name]();
    expect(res.status).toBe(404);
    expect(db.writes.some((w) => w.table === table)).toBe(false);
  });

  it("takes no crush on someone whose age is unknown", async () => {
    db.rows.userProfiles = [target(null)];
    const res = await HANDLERS["crush POST"]();
    expect(res.status).toBe(404);
    expect(db.writes).toHaveLength(0);
  });

  it("takes a crush on an adult", async () => {
    db.rows.userProfiles = [target(ADULT)];
    const res = await HANDLERS["crush POST"]();
    expect(res.status).toBe(200);
    expect(db.writes.map((w) => w.table)).toEqual([secretCrushAttempts, secretCrushes]);
  });

  it("drops a crush on a minor from the list and its slot, and never sends a birth date", async () => {
    const row = (id: string, dob: string | null) => ({ id, targetId: id, isMutual: false, target: { id, dob } });
    db.rows.secretCrushes = [row("adult", ADULT), row("minor", MINOR), row("unknown", null)];
    const res = await HANDLERS["crush GET"]();
    const body = (await res.json()) as { crushes: { targetId: string }[]; usedSlots: number };
    expect(body.crushes.map((c) => c.targetId)).toEqual(["adult", "unknown"]);
    expect(body.usedSlots).toBe(2);
    expect(JSON.stringify(body)).not.toContain("dob");
  });
});

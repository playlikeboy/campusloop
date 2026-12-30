import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { requireProfile } from "@/server/auth/require-profile";
import { GET as accessRoute } from "@/app/api/originals/[show]/[episode]/access/route";
import { GET as videoRoute } from "@/app/originals/[show]/[episode]/video/route";
import { forgetManifest, isAllowedFile, readShows } from "./catalog";
import { openSealed } from "./sealed";

vi.mock("@/server/auth/require-profile", () => ({ requireProfile: vi.fn() }));

const KEY = "test-key";
const FILE = "https://github.com/campusloop-space/social-media-reels-posts/releases/download/originals/dk-101-7f3a.mp4";
/** Made by the Python function in docs/ORIGINALS.md from FILE and KEY. */
const SEALED =
  "JW_sRkvWqZkFyDkI4GpIWyYpcwF56hh5XfmVfDEu_KFbpBAeha-pQxAWSO8-r23MLUaS5wP_u5lvvgQuHtwFm0uo8Wl_m6Mv8q1hI6XQjMSOtfPMEvUam0OVhjnfoLRlzwIGqSpoiBoR6jgXjIrfBQdKAPoV9LpL6Bd7kN6brsQRDohs";

const DAY_BEFORE = "2027-01-01T21:05:00+05:30";
const OUT = "2027-01-02T21:05:00+05:30";

const plan = (episode: object) => ({
  version: 1,
  updated: "2026-12-31T00:00:00+05:30",
  shows: [
    {
      slug: "daksha",
      title: "Daksha",
      genre: "Love story",
      promise: "Promise",
      about: "About",
      season: 1,
      total: 12,
      episodes: [
        { id: "dk-102", episode: 2, title: "Do Not Laugh", hook: "Do not laugh", text: "Text", at: OUT, ...episode },
        { id: "dk-103", episode: 3, title: "Later", hook: "Later hook", text: "Later text", at: "2027-01-03T21:05:00+05:30", cover: "https://github.com/campusloop-space/c.jpg" },
      ],
    },
  ],
});

let published: object | null;
let videoRequest: Headers | undefined;

const params = { params: Promise.resolve({ show: "daksha", episode: "2" }) };
const ask = (headers: Record<string, string> = {}) => videoRoute(new Request("https://campusloop.space/v", { headers }), params);
const member = (username: string) =>
  vi.mocked(requireProfile).mockResolvedValue({ ok: true, profile: { username } } as Awaited<ReturnType<typeof requireProfile>>);

beforeEach(() => {
  vi.useFakeTimers({ now: Date.parse(DAY_BEFORE), toFake: ["Date"] });
  vi.stubEnv("ORIGINALS_KEY", KEY);
  vi.stubEnv("ORIGINALS_MANIFEST_URL", "");
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.mocked(requireProfile).mockReset();
  vi.mocked(requireProfile).mockResolvedValue({ ok: false } as Awaited<ReturnType<typeof requireProfile>>);
  forgetManifest();
  published = plan({ early: SEALED });
  videoRequest = undefined;
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    if (url.endsWith("originals.json")) {
      return published ? Response.json(published) : new Response("gone", { status: 404 });
    }
    expect(url).toBe(FILE);
    videoRequest = new Headers(init?.headers);
    const headers = {
      "content-type": "application/octet-stream",
      "content-disposition": "attachment; filename=dk-101.mp4",
      "content-range": "bytes 0-1/9",
      "content-length": "2",
    };
    return new Response("ab", { status: videoRequest.has("range") ? 206 : 200, headers });
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("sealed addresses", () => {
  it("opens what the Python function sealed", async () => {
    expect(await openSealed(SEALED, KEY)).toBe(FILE);
  });

  it("gives nothing for a wrong key, a changed text or rubbish", async () => {
    expect(await openSealed(SEALED, "other")).toBeNull();
    expect(await openSealed(`A${SEALED.slice(1)}`, KEY)).toBeNull();
    expect(await openSealed("no", KEY)).toBeNull();
  });
});

describe("what pages get", () => {
  it("never holds an address of a video, sealed or open", async () => {
    published = plan({ early: SEALED, video: FILE });
    const text = JSON.stringify(await readShows());
    expect(text).not.toContain("github");
    expect(text).not.toContain(SEALED);
    expect(text).toContain('"ready":true');
  });

  it("does not give the story of later episodes away", async () => {
    const [, later] = (await readShows())[0].episodes;
    expect(later).toMatchObject({ title: "Later", text: "", hook: "", cover: null });
  });

  it("falls back to the bundled plan when nothing can be read", async () => {
    published = null;
    expect((await readShows()).map((show) => show.slug)).toEqual(["daksha", "seventy-five"]);
  });

  it("keeps the last good plan when a later one is broken", async () => {
    await readShows();
    published = { version: 9 };
    vi.setSystemTime(Date.now() + 120_000);
    expect((await readShows())[0].episodes).toHaveLength(2);
  });

  it("promises nothing without the key", async () => {
    vi.stubEnv("ORIGINALS_KEY", "");
    expect((await readShows())[0].episodes[0].ready).toBe(false);
  });
});

describe("the video route", () => {
  it("refuses a guest before the release and says nothing about the file", async () => {
    const res = await ask();
    expect(res.status).toBe(401);
    expect(await res.text()).not.toContain("github");
    expect(videoRequest).toBeUndefined();
  });

  it("streams to a member a day before, and keeps that out of shared caches", async () => {
    member("riya");
    const res = await ask({ range: "bytes=0-1" });
    expect(res.status).toBe(206);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
  });

  it("refuses a member more than a day before", async () => {
    member("riya");
    vi.setSystemTime(Date.parse(DAY_BEFORE) - 1000);
    expect((await ask()).status).toBe(404);
  });

  it("treats the demo account, whose password is public, as a guest", async () => {
    member("demo_tester");
    expect((await ask()).status).toBe(401);
  });

  it("stays closed when the account cannot be checked", async () => {
    vi.mocked(requireProfile).mockRejectedValue(new Error("auth is down"));
    expect((await ask()).status).toBe(401);
  });

  it("does not open a plan that shows the address too soon", async () => {
    published = plan({ video: FILE });
    member("riya");
    expect((await ask()).status).toBe(404);
  });

  it("streams to everybody at the release without asking who it is", async () => {
    vi.setSystemTime(Date.parse(OUT));
    const res = await ask({ range: "bytes=0-1", cookie: "secret=1" });
    expect(res.status).toBe(206);
    expect(requireProfile).not.toHaveBeenCalled();
    expect(videoRequest?.get("range")).toBe("bytes=0-1");
    expect(videoRequest?.has("cookie")).toBe(false);
    expect(Object.fromEntries(res.headers)).toMatchObject({
      "content-type": "video/mp4",
      "content-disposition": "inline",
      "content-range": "bytes 0-1/9",
      "accept-ranges": "bytes",
      "cache-control": "public, max-age=86400",
    });
  });

  it("uses the open address after the release when there is no sealed one", async () => {
    published = plan({ video: FILE });
    vi.setSystemTime(Date.parse(OUT));
    expect((await ask()).status).toBe(200);
  });

  it("answers 404 for an episode that does not exist", async () => {
    const res = await videoRoute(new Request("https://campusloop.space/v"), { params: Promise.resolve({ show: "daksha", episode: "02" }) });
    expect(res.status).toBe(404);
  });
});

describe("the access route", () => {
  const access = async () => (await accessRoute(new Request("https://campusloop.space/a"), params)).json();

  it("answers join for a guest, early for a member and open after the release", async () => {
    expect(await access()).toEqual({ access: "join" });
    member("riya");
    expect(await access()).toEqual({ access: "early" });
    vi.setSystemTime(Date.parse(OUT));
    expect(await access()).toEqual({ access: "open" });
  });
});

describe("isAllowedFile", () => {
  it("accepts only our own repositories", () => {
    expect(isAllowedFile(FILE)).toBe(true);
    expect(isAllowedFile("https://github.com/someone/else.mp4")).toBe(false);
    expect(isAllowedFile("https://github.com/campusloop-space/../someone/else.mp4")).toBe(false);
    expect(isAllowedFile("http://169.254.169.254/latest")).toBe(false);
  });
});

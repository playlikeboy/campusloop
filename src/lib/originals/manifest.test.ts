import { describe, expect, it } from "vitest";
import snapshot from "@/server/originals/snapshot.json";
import { parseManifest } from "./manifest";

const episode = {
  id: "dk-101",
  episode: 1,
  title: "The Parrot Who Knew My Name",
  hook: "It knew my name",
  text: "A first-year finds a hurt parrot.",
  at: "2027-01-01T21:05:00+05:30",
};
const show = {
  slug: "daksha",
  title: "Daksha",
  genre: "Love story",
  promise: "A parrot knows his name.",
  about: "About the show.",
  season: 1,
  total: 12,
  episodes: [episode],
};
const manifest = { version: 1, updated: "2026-12-31T04:00:00+05:30", shows: [show] };
const withEpisode = (change: object) => ({ ...manifest, shows: [{ ...show, episodes: [{ ...episode, ...change }] }] });

describe("originals manifest", () => {
  it("reads the smallest valid manifest and fills what is optional with null", () => {
    const [read] = parseManifest(manifest).shows;
    expect(read.episodes[0]).toMatchObject({ number: 1, seconds: null, cover: null, video: null, early: null, instagram: null });
    expect(read.poster).toBeNull();
  });

  it("reads every optional field", () => {
    const full = { seconds: 58, cover: "https://x.test/a.jpg", early: "sealed", instagram: "https://www.instagram.com/reel/a/" };
    expect(parseManifest(withEpisode(full)).shows[0].episodes[0]).toMatchObject(full);
  });

  it("drops fields it does not know", () => {
    expect(parseManifest(withEpisode({ secretUrl: "https://x.test/early.mp4" })).shows[0].episodes[0]).not.toHaveProperty("secretUrl");
  });

  it("sorts the episodes", () => {
    const two = { ...show, episodes: [{ ...episode, id: "dk-102", episode: 2 }, episode] };
    expect(parseManifest({ ...manifest, shows: [two] }).shows[0].episodes.map((e) => e.number)).toEqual([1, 2]);
  });

  it.each([
    ["another version", { ...manifest, version: 2 }, "version"],
    ["no shows", { ...manifest, shows: [] }, "shows"],
    ["a show twice", { ...manifest, shows: [show, show] }, "same slug twice"],
    ["an episode twice", { ...manifest, shows: [{ ...show, episodes: [episode, episode] }] }, "episode 1 twice"],
    ["more episodes than the total", { ...manifest, shows: [{ ...show, total: 1, episodes: [episode, { ...episode, episode: 2 }] }] }, "more episodes"],
    ["a time without an offset", withEpisode({ at: "2027-01-01T21:05:00" }), "shows[0].episodes[0].at"],
    ["a day that does not exist", withEpisode({ at: "2027-13-01T21:05:00+05:30" }), "episodes[0].at"],
    ["an address that is not on the web", withEpisode({ cover: "file:///etc/passwd" }), "episodes[0].cover"],
    ["an empty title", withEpisode({ title: " " }), "episodes[0].title"],
    ["a slug that a route uses", { ...manifest, shows: [{ ...show, slug: "poster" }] }, "shows[0].slug"],
    ["text instead of JSON", "Not found", "root"],
  ])("refuses %s and says where", (_name, value, where) => {
    expect(() => parseManifest(value)).toThrow(where);
  });

  it("accepts the copy that is bundled with the site, and that copy holds no video address", () => {
    const { shows } = parseManifest(snapshot);
    expect(shows.map((s) => [s.slug, s.episodes.length])).toEqual([["daksha", 12], ["seventy-five", 12]]);
    expect(shows.flatMap((s) => s.episodes).every((e) => e.video === null && e.early === null)).toBe(true);
  });
});

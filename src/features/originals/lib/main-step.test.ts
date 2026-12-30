import { describe, expect, it } from "vitest";
import type { EpisodeView, ShowView } from "@/lib/originals/view";
import { mainStep } from "./main-step";

const episode = (number: number): EpisodeView => ({
  number,
  title: `Title ${number}`,
  hook: "",
  text: "",
  seconds: null,
  cover: `/cover-${number}`,
  instagram: null,
  ready: true,
  at: `2027-01-0${number}T21:05:00+05:30`,
});
const show: ShowView = {
  slug: "daksha",
  title: "Daksha",
  genre: "",
  promise: "",
  about: "",
  season: 1,
  total: 3,
  poster: null,
  episodes: [1, 2, 3].map(episode),
};
const at = (time: string) => mainStep(show, Date.parse(`${time}+05:30`));

describe("mainStep", () => {
  it("has nothing to watch before the first episode, only its day", () => {
    expect(at("2027-01-01T10:00:00")).toEqual({ watch: null, line: "Episode 1 comes out today at 9:05 pm.", cover: "/cover-1", latest: 0 });
  });

  it("sends a new visitor to the first episode, also when later ones are out", () => {
    const step = at("2027-01-02T22:00:00");
    expect(step.watch).toEqual({ href: "/originals/daksha/1", label: "Watch episode 1" });
    expect(step).toMatchObject({ line: "Episodes 1 and 2 are out. Episode 3 comes out tomorrow at 9:05 pm.", cover: "/cover-2", latest: 2 });
  });

  it("names no next episode after the last one", () => {
    expect(at("2027-01-04T00:00:00")).toMatchObject({ line: "Episodes 1 to 3 are out.", latest: 3 });
  });
});

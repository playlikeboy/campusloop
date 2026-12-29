import { describe, expect, it } from "vitest";
import { EMPTY_WATCH, type WatchEvent, watchTick } from "./watch-events";

function play(ticks: [lecture: string, sec: number][]) {
  let state = EMPTY_WATCH;
  const events: WatchEvent[] = [];
  for (const [lecture, sec] of ticks) {
    const r = watchTick(state, lecture, sec);
    state = r.state;
    events.push(...r.events);
  }
  return { state, events };
}

const steady = (lecture: string, from: number, to: number): [string, number][] =>
  Array.from({ length: Math.floor((to - from) / 5) + 1 }, (_, i) => [lecture, from + i * 5]);

describe("watchTick", () => {
  it("reports a start once, and only after the video moved", () => {
    expect(play([["a", 0]]).events).toEqual([]);
    expect(play([["a", 0], ["a", 5], ["a", 10]]).events).toEqual(["start"]);
  });

  it("does not count a seek as watching", () => {
    const { state, events } = play([["a", 0], ["a", 900], ["a", 100]]);
    expect(events).toEqual([]);
    expect(state.watchedSec).toBe(0);
  });

  it("reports five minutes once, added up over lectures", () => {
    const { events } = play([...steady("a", 0, 200), ...steady("b", 0, 200)]);
    expect(events).toEqual(["start", "start", "five_minutes"]);
  });

  it("starts counting from a resumed position", () => {
    const { state } = play(steady("a", 1000, 1020));
    expect(state.watchedSec).toBe(20);
  });
});

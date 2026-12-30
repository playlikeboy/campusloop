import { episodeStates, whenLabel } from "@/lib/originals/schedule";
import { episodePath, type ShowView } from "@/lib/originals/view";

export interface MainStep {
  /** The first episode that is out, or null while there is none. */
  watch: { href: string; label: string } | null;
  /** What is out and what comes next, in one or two sentences. */
  line: string;
  cover: string | null;
  /** The number of the last episode that is out. 0 while there is none. */
  latest: number;
}

/** The best next step for somebody who opens a show now. A new visitor starts at the first episode. */
export function mainStep(show: ShowView, now: number): MainStep {
  const states = episodeStates(show.episodes, now);
  const first = show.episodes[states.indexOf("out")];
  const latest = show.episodes[states.lastIndexOf("out")];
  const next = show.episodes[states.indexOf("next")];
  const nextLine = next ? `Episode ${next.number} comes out ${whenLabel(next.at, now)}.` : "";
  if (!first || !latest) return { watch: null, line: nextLine, cover: next?.cover ?? null, latest: 0 };
  const join = latest.number - first.number === 1 ? "and" : "to";
  const outLine = first === latest ? `Episode ${first.number} is out.` : `Episodes ${first.number} ${join} ${latest.number} are out.`;
  return {
    watch: { href: episodePath(show.slug, first.number), label: `Watch episode ${first.number}` },
    line: `${outLine} ${nextLine}`.trim(),
    cover: latest.cover,
    latest: latest.number,
  };
}

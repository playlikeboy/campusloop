"use client";

import { joinHref } from "@/lib/courses/door";
import { type Access, joinLabel, whenLabel } from "@/lib/originals/schedule";
import { episodePath, type EpisodeView, type ShowView } from "@/lib/originals/view";
import { useEpisodeAccess } from "./use-episode-access";

export interface NextEpisode {
  episode: EpisodeView;
  access: Access;
  checking: boolean;
  /** One sentence: when it comes out and who can watch it now. */
  line: string;
  action: { href: string; label: string; isJoin: boolean } | null;
}

function lineFor(access: Access, episode: EpisodeView, now: number): string {
  const when = whenLabel(episode.at, now);
  if (access === "open") return "It is out. Watch it now.";
  if (access === "early") return `Everybody else gets it ${when}. You can watch it now.`;
  if (access === "join") return `It comes out ${when}. Members can watch it now, and joining is free.`;
  if (access === "late") return "It is running late. It appears here as soon as it is ready.";
  return `It comes out ${when}.`;
}

/** What comes after this episode, and what this visitor can do about it. Null after the last planned one. */
export function useNextEpisode(show: ShowView, number: number, now: number): NextEpisode | null {
  const episode = show.episodes.find((entry) => entry.number === number + 1) ?? null;
  const { access, checking } = useEpisodeAccess(show.slug, episode, now);
  if (!episode) return null;
  const href = episodePath(show.slug, episode.number);
  const canWatch = access === "open" || access === "early";
  const action = canWatch
    ? { href, label: `Watch episode ${episode.number}`, isJoin: false }
    : access === "join"
      ? { href: joinHref(href), label: joinLabel(now), isJoin: true }
      : null;
  return { episode, access, checking, line: lineFor(access, episode, now), action };
}

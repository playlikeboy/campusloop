import type { Timed } from "./schedule";

/**
 * What a page and the browser may know about an episode. It never holds the address of a
 * video: `ready` only says that one exists.
 */
export interface EpisodeView extends Timed {
  number: number;
  title: string;
  hook: string;
  text: string;
  seconds: number | null;
  cover: string | null;
  instagram: string | null;
}

export interface ShowView {
  slug: string;
  title: string;
  genre: string;
  promise: string;
  about: string;
  season: number;
  total: number;
  poster: string | null;
  episodes: EpisodeView[];
}

export function showPath(show: string): string {
  return `/originals/${show}`;
}

export function episodePath(show: string, number: number): string {
  return `/originals/${show}/${number}`;
}

export function posterPath(show: string): string {
  return `${showPath(show)}/poster`;
}

export function coverPath(show: string, number: number): string {
  return `${episodePath(show, number)}/cover`;
}

/** Not under /api/, because robots.txt closes that and search engines may show episodes that are out. */
export function videoPath(show: string, number: number): string {
  return `${episodePath(show, number)}/video`;
}

export function accessPath(show: string, number: number): string {
  return `/api/originals/${show}/${number}/access`;
}

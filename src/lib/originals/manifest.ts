/**
 * The episode plan of CampusLoop Originals, as the reels repository publishes it.
 * The format is described in docs/ORIGINALS.md. A new episode needs no deploy here.
 */

export interface Episode {
  /** Stable name of the reel, such as "dk-101". */
  id: string;
  number: number;
  title: string;
  /** Three to six words for the poster while there is no cover. */
  hook: string;
  /** One or two sentences about the episode. */
  text: string;
  /** When it comes out on Instagram, with its UTC offset. */
  at: string;
  seconds: number | null;
  cover: string | null;
  /** Public address of the video. Only for episodes that are out. */
  video: string | null;
  /** Sealed address of the video, for episodes that are not out (src/server/originals/sealed.ts). */
  early: string | null;
  instagram: string | null;
}

export interface Show {
  slug: string;
  title: string;
  genre: string;
  promise: string;
  about: string;
  season: number;
  /** Episodes in the season, also the ones that are not planned yet. */
  total: number;
  poster: string | null;
  episodes: Episode[];
}

export interface Manifest {
  updated: string;
  shows: Show[];
}

const VERSION = 1;
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MOMENT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?(?:Z|[+-]\d{2}:\d{2})$/;
/** Path segments that routes under /originals/<show> already use. */
const RESERVED = new Set(["poster"]);

type Fields = Record<string, unknown>;

function fail(where: string, why: string): never {
  throw new Error(`Originals manifest, ${where}: ${why}`);
}

function fields(value: unknown, where: string): Fields {
  if (typeof value !== "object" || value === null || Array.isArray(value)) fail(where, "is not an object");
  return value as Fields;
}

function list(value: unknown, where: string): unknown[] {
  return Array.isArray(value) ? value : fail(where, "is not a list");
}

function text(value: unknown, where: string): string {
  return typeof value === "string" && value.trim() ? value.trim() : fail(where, "has no text");
}

function count(value: unknown, where: string): number {
  return Number.isInteger(value) && (value as number) > 0 ? (value as number) : fail(where, "is not a whole number above 0");
}

function slug(value: unknown, where: string): string {
  const name = text(value, where);
  return SLUG.test(name) && !RESERVED.has(name) ? name : fail(where, `"${name}" cannot be part of an address`);
}

function moment(value: unknown, where: string): string {
  const at = text(value, where);
  return MOMENT.test(at) && !Number.isNaN(Date.parse(at)) ? at : fail(where, `"${at}" is not a time with an offset`);
}

function link(value: unknown, where: string): string | null {
  if (value === undefined || value === null) return null;
  const url = text(value, where);
  return URL.canParse(url) && /^https?:/.test(url) ? url : fail(where, "is not a web address");
}

function parseEpisode(value: unknown, where: string): Episode {
  const row = fields(value, where);
  return {
    id: slug(row.id, `${where}.id`),
    number: count(row.episode, `${where}.episode`),
    title: text(row.title, `${where}.title`),
    hook: text(row.hook, `${where}.hook`),
    text: text(row.text, `${where}.text`),
    at: moment(row.at, `${where}.at`),
    seconds: row.seconds === undefined || row.seconds === null ? null : count(row.seconds, `${where}.seconds`),
    cover: link(row.cover, `${where}.cover`),
    video: link(row.video, `${where}.video`),
    early: row.early === undefined || row.early === null ? null : text(row.early, `${where}.early`),
    instagram: link(row.instagram, `${where}.instagram`),
  };
}

function parseShow(value: unknown, where: string): Show {
  const row = fields(value, where);
  const episodes = list(row.episodes, `${where}.episodes`)
    .map((episode, i) => parseEpisode(episode, `${where}.episodes[${i}]`))
    .sort((a, b) => a.number - b.number);
  const twice = episodes.find((episode, i) => episode.number === episodes[i + 1]?.number);
  if (twice) fail(where, `has episode ${twice.number} twice`);
  const total = count(row.total, `${where}.total`);
  if (episodes.length > total) fail(where, "has more episodes than its total");
  return {
    slug: slug(row.slug, `${where}.slug`),
    title: text(row.title, `${where}.title`),
    genre: text(row.genre, `${where}.genre`),
    promise: text(row.promise, `${where}.promise`),
    about: text(row.about, `${where}.about`),
    season: count(row.season, `${where}.season`),
    total,
    poster: link(row.poster, `${where}.poster`),
    episodes,
  };
}

/** Reads the published JSON. Throws with the exact place when something is wrong; unknown fields are dropped. */
export function parseManifest(value: unknown): Manifest {
  const root = fields(value, "root");
  if (root.version !== VERSION) fail("version", `is not ${VERSION}`);
  const shows = list(root.shows, "shows").map((show, i) => parseShow(show, `shows[${i}]`));
  if (shows.length === 0) fail("shows", "is empty");
  if (new Set(shows.map((show) => show.slug)).size !== shows.length) fail("shows", "has the same slug twice");
  return { updated: moment(root.updated, "updated"), shows };
}

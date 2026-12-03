#!/usr/bin/env bun
/**
 * Cross-posts the Instagram reels of @campusloop.space to Bluesky, a few at a time.
 *
 *   bun src/crosspost-reels.ts --count=1     post the next reel (oldest first)
 *   bun src/crosspost-reels.ts --dry-run     show the next caption only
 *
 * Input: .reels/reels.json (Instagram media list) and .reels/videos/<id>.mp4.
 * State: .reels/posted.json maps Instagram id -> Bluesky post URL, so a reel is never posted twice.
 */
import { existsSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { RichText } from "@atproto/api";
import { postVideo } from "./bsky";

const DIR = join(dirname(fileURLToPath(import.meta.url)), "..", ".reels");
const POSTED = join(DIR, "posted.json");

interface Reel {
  id: string;
  caption?: string;
  permalink: string;
  timestamp: string;
  media_url?: string;
}

const count = Number(process.argv.find((a) => a.startsWith("--count="))?.slice(8) ?? 1);
const dryRun = process.argv.includes("--dry-run");

function graphemes(s: string): number {
  return new RichText({ text: s }).graphemeLength;
}

/**
 * Instagram captions run long; Bluesky allows 300 characters. Keep the story
 * lines, the question and the music credit (CC BY requires attribution), and
 * at most three hashtags.
 */
export function bskyCaption(caption: string): string {
  // Instagram @handles rarely exist on Bluesky; an unresolved mention makes the post invalid.
  const lines = caption.replace(/@(?=[\w.])/g, "").split("\n").map((l) => l.trim());
  const music = lines.find((l) => /^music:/i.test(l));
  const tagLine = lines.filter((l) => /^#/.test(l)).join(" ");
  const tags = (tagLine.match(/#[\p{L}\p{N}_]+/gu) ?? []).slice(0, 3).join(" ");
  const body = lines.filter((l) => l && !/^music:/i.test(l) && !/^#/.test(l));
  const credit = music
    ? music.replace(/\s*\(incompetech\.com\)/i, "").replace(/,?\s*CC BY 4\.0/i, " (CC BY 4.0)").replace(/\s+/g, " ")
    : "";
  const tail = [credit, tags].filter(Boolean).join("\n");
  let text = body.join("\n");
  const fits = (t: string) => graphemes(tail ? `${t}\n\n${tail}` : t) <= 300;
  while (!fits(text) && text.includes("\n")) text = text.slice(0, text.lastIndexOf("\n"));
  if (!fits(text)) {
    const room = 300 - graphemes(tail) - 4;
    text = `${[...text].slice(0, Math.max(0, room - 1)).join("").replace(/\s+\S*$/, "")}…`;
  }
  return tail ? `${text}\n\n${tail}` : text;
}

function probe(path: string): { width?: number; height?: number } {
  const r = spawnSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", path], { encoding: "utf8" });
  const [w, h] = (r.stdout ?? "").trim().split(",").map(Number);
  return w && h ? { width: w, height: h } : {};
}

// One run at a time: the hourly cron and a manual bulk run must never post the same reel twice.
const LOCK = join(DIR, "lock");
if (existsSync(LOCK)) {
  const pid = Number(readFileSync(LOCK, "utf8"));
  let alive = false;
  try {
    process.kill(pid, 0);
    alive = true;
  } catch {}
  if (alive) {
    console.log(`Another run (pid ${pid}) is posting; skipping.`);
    process.exit(0);
  }
}
writeFileSync(LOCK, String(process.pid));
process.on("exit", () => {
  try {
    if (readFileSync(LOCK, "utf8") === String(process.pid)) unlinkSync(LOCK);
  } catch {}
});

const reels: Reel[] = JSON.parse(readFileSync(join(DIR, "reels.json"), "utf8"));
const posted: Record<string, string> = existsSync(POSTED) ? JSON.parse(readFileSync(POSTED, "utf8")) : {};
const queue = reels
  .filter((r) => !posted[r.id] && existsSync(join(DIR, "videos", `${r.id}.mp4`)))
  .sort((a, b) => a.timestamp.localeCompare(b.timestamp));

console.log(`${queue.length} reels left to post.`);
for (const reel of queue.slice(0, count)) {
  // Some reels have only hashtags or no caption at all; never post an empty-looking video.
  const caption = bskyCaption(reel.caption ?? "");
  const text = caption.replace(/#[\p{L}\p{N}_]+/gu, "").trim() ? caption : `New from CampusLoop. More on campusloop.space\n\n${caption || "#CampusLoop #CollegeLife"}`.trim();
  const alt = (reel.caption ?? "").split("\n").filter((l) => l.trim() && !l.startsWith("#") && !/^music:/i.test(l)).slice(0, 2).join(" ");
  if (dryRun) {
    console.log(`--- ${reel.permalink}\n${text}\n(alt: ${alt})`);
    continue;
  }
  const path = join(DIR, "videos", `${reel.id}.mp4`);
  try {
    const res = await postVideo({ text, alt: alt ? `CampusLoop video: ${alt}` : "CampusLoop video", bytes: new Uint8Array(readFileSync(path)), ...probe(path) });
    posted[reel.id] = res.url;
    writeFileSync(POSTED, JSON.stringify(posted, null, 1));
    console.log(`posted ${reel.permalink} -> ${res.url}`);
  } catch (error) {
    console.error(`failed ${reel.permalink}: ${error instanceof Error ? error.message : error}`);
  }
}

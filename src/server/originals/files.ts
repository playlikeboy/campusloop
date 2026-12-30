import "server-only";

/**
 * Hands a file of a GitHub release or repository to the browser from our own address.
 * GitHub sends release files as `application/octet-stream` with `Content-Disposition:
 * attachment`, and an iPhone does not play that. Here the same bytes get the right type.
 * Ranges go through unchanged, because an iPhone plays no video without them.
 */

const PASS_ON = ["content-length", "content-range", "etag", "last-modified"];
const PUBLIC = "public, max-age=86400";
const PRIVATE = "private, no-store";
const COVER_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/avif"]);

function unavailable(): Response {
  return new Response("This file is not available right now.", {
    status: 502,
    headers: { "Cache-Control": "no-store", "Content-Type": "text/plain; charset=utf-8" },
  });
}

export async function streamVideo(request: Request, url: string, isPublic: boolean): Promise<Response> {
  const ask = new Headers();
  for (const name of ["range", "if-range"]) {
    const value = request.headers.get(name);
    if (value) ask.set(name, value);
  }
  let upstream: Response;
  try {
    upstream = await fetch(url, { headers: ask, cache: "no-store", signal: request.signal });
  } catch (error) {
    if (!request.signal.aborted) console.error("[originals] video could not be fetched:", error);
    return unavailable();
  }
  if (![200, 206, 416].includes(upstream.status)) {
    console.error(`[originals] video answered ${upstream.status}`);
    await upstream.body?.cancel();
    return unavailable();
  }
  const headers = new Headers({
    "Accept-Ranges": "bytes",
    "Cache-Control": isPublic ? PUBLIC : PRIVATE,
    "Content-Disposition": "inline",
    "Content-Type": "video/mp4",
    "X-Content-Type-Options": "nosniff",
    "X-Robots-Tag": "noarchive",
  });
  for (const name of PASS_ON) {
    const value = upstream.headers.get(name);
    if (value) headers.set(name, value);
  }
  return new Response(upstream.body, { status: upstream.status, headers });
}

/** Cloudflare's edge cache. Undefined in Node (local runs and tests). */
function edgeCache(): Cache | undefined {
  return (globalThis as { caches?: CacheStorage & { default?: Cache } }).caches?.default;
}

export async function sendCover(request: Request, url: string): Promise<Response> {
  const cache = edgeCache();
  // The address of the file is part of the key, so a new cover never waits for the old one.
  const key = new Request(`${new URL(request.url).origin}/originals/cover?file=${encodeURIComponent(url)}`);
  const hit = await cache?.match(key).catch(() => undefined);
  if (hit) return hit;
  let upstream: Response;
  try {
    upstream = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(8000) });
  } catch (error) {
    console.error("[originals] cover could not be fetched:", error);
    return unavailable();
  }
  const type = upstream.headers.get("content-type")?.split(";")[0] ?? "";
  if (!upstream.ok || !COVER_TYPES.has(type)) {
    console.error(`[originals] cover answered ${upstream.status} ${type}`);
    await upstream.body?.cancel();
    return unavailable();
  }
  const response = new Response(await upstream.arrayBuffer(), {
    headers: { "Cache-Control": PUBLIC, "Content-Type": type, "X-Content-Type-Options": "nosniff" },
  });
  await cache?.put(key, response.clone()).catch(() => undefined);
  return response;
}

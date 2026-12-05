import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Runs public/sw.js against a fake ServiceWorkerGlobalScope and checks what it
 * would store: never signed-in HTML or /api responses, and /offline as the
 * navigation fallback.
 */
type Handler = (event: Record<string, unknown>) => void;

function loadWorker() {
  const handlers: Record<string, Handler> = {};
  const store = new Map<string, Map<string, Response>>();
  const keyOf = (r: Request | string) => (typeof r === "string" ? new URL(r, "https://campusloop.space").href : r.url);
  const caches = {
    open: vi.fn(async (name: string) => {
      if (!store.has(name)) store.set(name, new Map());
      const c = store.get(name)!;
      return {
        put: vi.fn(async (r: Request | string, res: Response) => void c.set(keyOf(r), res)),
        addAll: vi.fn(async (urls: string[]) => {
          for (const u of urls) c.set(keyOf(u), new Response(`cached ${u}`));
        }),
      };
    }),
    match: vi.fn(async (r: Request | string) => {
      for (const c of store.values()) if (c.has(keyOf(r))) return c.get(keyOf(r));
      return undefined;
    }),
    keys: vi.fn(async () => [...store.keys()]),
    delete: vi.fn(async (name: string) => store.delete(name)),
  };
  const self = {
    location: { origin: "https://campusloop.space" },
    addEventListener: (type: string, fn: Handler) => {
      handlers[type] = fn;
    },
    skipWaiting: vi.fn(),
    clients: { claim: vi.fn(), matchAll: vi.fn(async () => []) },
    registration: {},
    navigator: {},
  };
  const source = readFileSync(join(process.cwd(), "public/sw.js"), "utf8");
  new Function("self", "caches", "fetch", "Response", "URL", source)(self, caches, globalThis.fetch, Response, URL);
  return { handlers, store, caches };
}

async function dispatchFetch(
  w: ReturnType<typeof loadWorker>,
  url: string,
  mode: RequestMode | "navigate" = "cors"
): Promise<Response | undefined> {
  let responded: Promise<Response> | undefined;
  const waits: Promise<unknown>[] = [];
  const request = { url, method: "GET", mode } as unknown as Request;
  w.handlers.fetch({
    request,
    respondWith: (p: Promise<Response>) => {
      responded = p;
    },
    waitUntil: (p: Promise<unknown>) => waits.push(p),
  });
  await Promise.all(waits);
  const res = responded ? await responded : undefined;
  await new Promise((r) => setTimeout(r, 0));
  return res;
}

const cachedUrls = (w: ReturnType<typeof loadWorker>) => [...w.store.values()].flatMap((c) => [...c.keys()]);

describe("public/sw.js cache policy", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("<html>signed-in feed</html>", { status: 200 })));
  });

  it("precaches /offline and no signed-in pages", async () => {
    const w = loadWorker();
    const waits: Promise<unknown>[] = [];
    w.handlers.install({ waitUntil: (p: Promise<unknown>) => waits.push(p) });
    await Promise.all(waits);
    const urls = cachedUrls(w).map((u) => new URL(u).pathname);
    expect(urls).toContain("/offline");
    for (const authed of ["/feeds", "/chat", "/notifications", "/"]) expect(urls).not.toContain(authed);
  });

  it("never stores navigations or /api responses", async () => {
    const w = loadWorker();
    expect(await dispatchFetch(w, "https://campusloop.space/api/profile/me")).toBeUndefined();
    await dispatchFetch(w, "https://campusloop.space/feeds", "navigate");
    expect(cachedUrls(w)).toEqual([]);
  });

  it("falls back to /offline when a navigation fails", async () => {
    const w = loadWorker();
    const waits: Promise<unknown>[] = [];
    w.handlers.install({ waitUntil: (p: Promise<unknown>) => waits.push(p) });
    await Promise.all(waits);
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("offline"))));
    const w2 = { ...w };
    // Re-load so the worker picks up the failing fetch.
    const fresh = loadWorker();
    fresh.store.clear();
    for (const [k, v] of w2.store) fresh.store.set(k, v);
    const res = await dispatchFetch(fresh, "https://campusloop.space/chat", "navigate");
    expect(await res?.text()).toBe("cached /offline");
  });

  it("wipes caches when the student signs out", async () => {
    const w = loadWorker();
    w.store.set("campusloop-shell-v10", new Map([["https://campusloop.space/feeds", new Response("old")]]));
    await dispatchFetch(w, "https://campusloop.space/logout", "navigate");
    expect(w.store.has("campusloop-shell-v10")).toBe(false);
  });
});

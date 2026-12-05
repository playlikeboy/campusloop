// Bumping the version deletes every older cache on activate. v10 and earlier
// cached signed-in HTML and /api responses; v11 drops them all.
const CACHE_NAME = "campusloop-shell-v11";
const OFFLINE_URL = "/offline";
// Only public, session-free files. Never a signed-in page or an API response:
// on a shared phone those would show one student's feed, chats or profile to
// the next person.
const STATIC_SHELL = [
  OFFLINE_URL,
  "/manifest.json",
  "/favicon.svg",
  "/logo.png",
  "/icons/icon-192x192.png",
  "/icons/icon-512x512.png",
];

async function precacheShell() {
  const cache = await caches.open(CACHE_NAME);
  await cache.addAll(STATIC_SHELL).catch((err) => {
    console.warn("PWA: Pre-caching some assets failed:", err);
  });
}

/** Drops every cache, then restores the public shell. Used on sign-out. */
async function clearAllCaches() {
  const keys = await caches.keys();
  await Promise.all(keys.map((key) => caches.delete(key)));
  await precacheShell();
}

// Install: Pre-cache the public shell and the offline page
self.addEventListener("install", (event) => {
  event.waitUntil(precacheShell());
  self.skipWaiting();
});

// Activate: Clean up older cache versions and claim immediate control
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

// A page can ask for an explicit wipe, e.g. after signing out in-app.
self.addEventListener("message", (event) => {
  if (event.data?.type === "campusloop:clear-cache") event.waitUntil(clearAllCaches());
});

// Fetch: cache public static files only
self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Skip non-GET requests and Hexclave auth handlers
  if (request.method !== "GET" || url.pathname.startsWith("/handler/")) {
    return;
  }

  // Signing out: wipe the caches (the /logout response also sends
  // Clear-Site-Data: "cache" for the HTTP cache).
  if (url.origin === self.location.origin && url.pathname === "/logout") {
    event.waitUntil(clearAllCaches());
    return;
  }

  // API responses are per-session data: never cached here, always the network.
  if (url.origin === self.location.origin && url.pathname.startsWith("/api/")) {
    return;
  }

  // 1. Static Assets, Web Fonts & Next.js Bundles: Cache-first with Background Network Update
  if (
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/icons/") ||
    url.hostname === "fonts.googleapis.com" ||
    url.hostname === "fonts.gstatic.com" ||
    url.pathname.endsWith(".png") ||
    url.pathname.endsWith(".svg") ||
    url.pathname.endsWith(".ico") ||
    url.pathname.endsWith(".woff2") ||
    url.pathname.endsWith(".webp") ||
    url.pathname.endsWith(".avif") ||
    url.hostname.includes("giphy.com") ||
    url.hostname.includes("images.unsplash.com")
  ) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          if (response.status === 200) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
          }
          return response;
        });
      })
    );
    return;
  }

  // 2. Navigation / HTML pages: network only, never stored. When the network
  // fails, show the precached offline page.
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(async () => {
        const offline = await caches.match(OFFLINE_URL);
        return (
          offline ||
          new Response("You're offline. Check your connection and try again.", {
            status: 503,
            headers: { "Content-Type": "text/plain; charset=utf-8" },
          })
        );
      })
    );
  }
});

// ─── Web Push: decrypt (done by the browser), notify, badge ───
//
// The server encrypts the notification into the push (RFC 8291), so
// `event.data` normally holds { title, body, url, type, tag, icon, unreadCount, id }.
// A payload-less push (tickle) falls back to fetching the newest unread
// notification over the student's own session.

async function setBadge(count) {
  try {
    if (typeof count !== "number") return;
    if (count > 0 && "setAppBadge" in self.navigator) await self.navigator.setAppBadge(count);
    else if (count <= 0 && "clearAppBadge" in self.navigator) await self.navigator.clearAppBadge();
  } catch {}
}

self.addEventListener("push", (event) => {
  event.waitUntil(
    (async () => {
      let payload = null;

      if (event.data) {
        try {
          payload = event.data.json();
        } catch {
          payload = null;
        }
      }

      if (!payload) {
        try {
          const res = await fetch("/api/notifications/latest", { credentials: "include", cache: "no-store" });
          if (res.ok) {
            const data = await res.json();
            payload = data.notification;
            if (payload && typeof payload.unreadCount !== "number") payload.unreadCount = data.unreadCount;
          }
        } catch {
          payload = null;
        }
      }

      await setBadge(payload?.unreadCount);

      // Open tabs refresh their list and badge straight away instead of
      // waiting for the next poll.
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const client of windows) client.postMessage({ type: "campusloop:push", payload });

      const title = payload?.title || "CampusLoop";
      // A browser push must always show a notification (userVisibleOnly).
      await self.registration.showNotification(title, {
        body: payload?.body || "You have a new campus notification",
        icon: payload?.icon || "/icons/icon-192x192.png",
        badge: "/icons/icon-192x192.png",
        tag: payload?.tag || payload?.type || "campusloop",
        renotify: true,
        timestamp: Date.now(),
        data: { url: payload?.url || "/notifications", id: payload?.id || null },
      });
    })()
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const target = new URL(data.url || "/notifications", self.location.origin);
  // Never navigate off-site from a notification.
  const targetUrl = target.origin === self.location.origin ? target.href : `${self.location.origin}/notifications`;

  event.waitUntil(
    (async () => {
      // Tapping counts as reading it, so the badge and the list stay in step.
      if (data.id) {
        fetch("/api/notifications", {
          method: "PATCH",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: data.id }),
        }).catch(() => {});
      }

      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const sameOrigin = windows.filter((c) => c.url.startsWith(self.location.origin));

      // 1. A tab already on that page: just bring it forward.
      const exact = sameOrigin.find((c) => c.url === targetUrl);
      if (exact) {
        await exact.focus();
        return;
      }

      // 2. Any CampusLoop tab: focus it and move it to the page.
      const existing = sameOrigin.find((c) => c.focused) || sameOrigin[0];
      if (existing) {
        try {
          const focused = await existing.focus();
          const navigated = await (focused || existing).navigate(targetUrl);
          if (navigated) return;
        } catch {}
      }

      // 3. No usable tab (or it is not controlled by this worker): open one.
      await self.clients.openWindow(targetUrl);
    })()
  );
});

// The browser rotated the subscription (key change, expiry). Re-subscribe with
// the same server key and tell the server, so pushes keep arriving.
self.addEventListener("pushsubscriptionchange", (event) => {
  event.waitUntil(
    (async () => {
      try {
        const options = event.oldSubscription?.options;
        const subscription =
          event.newSubscription ||
          (options?.applicationServerKey
            ? await self.registration.pushManager.subscribe({
                userVisibleOnly: true,
                applicationServerKey: options.applicationServerKey,
              })
            : null);
        if (!subscription) return;
        await fetch("/api/push/subscribe", {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(subscription.toJSON()),
        });
      } catch {}
    })()
  );
});

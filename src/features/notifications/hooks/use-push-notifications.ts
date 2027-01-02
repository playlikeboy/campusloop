"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { haptics } from "@/lib/browser/haptics";
import { sounds } from "@/lib/browser/sounds";

export type PushPermission = "unsupported" | "default" | "granted" | "denied";

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  return Uint8Array.from(raw, (char) => char.charCodeAt(0));
}

function sameKey(current: ArrayBuffer | null, expected: Uint8Array): boolean {
  // Some browsers do not expose the key; trust the subscription then.
  if (!current) return true;
  const bytes = new Uint8Array(current);
  return bytes.length === expected.length && bytes.every((b, i) => b === expected[i]);
}

/**
 * Whether this browser currently holds a Web Push subscription, i.e. the
 * service worker will surface new notifications on its own.
 */
export async function hasActivePushSubscription(): Promise<boolean> {
  if (typeof window === "undefined" || !("serviceWorker" in navigator) || !("PushManager" in window)) {
    return false;
  }
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    return Boolean(await reg?.pushManager.getSubscription());
  } catch {
    return false;
  }
}

const WORKER_TIMEOUT_MS = 8000;

/** `serviceWorker.ready` never settles when no worker is registered, which left "Turn on" spinning. */
function readyWorker(): Promise<ServiceWorkerRegistration> {
  return Promise.race([
    navigator.serviceWorker.ready,
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error("Service worker not ready")), WORKER_TIMEOUT_MS)
    ),
  ]);
}

/**
 * Create (or reuse) this browser's push subscription and register it with the
 * server. The server upserts on endpoint, so calling this repeatedly is safe.
 */
async function registerPushSubscription(vapidPublicKey: string): Promise<boolean> {
  const registration = await readyWorker();
  const serverKey = urlBase64ToUint8Array(vapidPublicKey.trim());
  let existing = await registration.pushManager.getSubscription();

  // A subscription made under an older VAPID key is rejected (403) by the push
  // service for every send. Replace it rather than re-register a dead one.
  if (existing && !sameKey(existing.options?.applicationServerKey ?? null, serverKey)) {
    await existing.unsubscribe().catch(() => false);
    existing = null;
  }

  const subscription =
    existing ||
    (await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: serverKey as BufferSource,
    }));

  const res = await fetch("/api/push/subscribe", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(subscription.toJSON()),
  });
  return res.ok;
}

// One background sync per page load is enough; every mounted hook shares it.
let pushSyncStarted = false;

/** Set when the student turns push off, so the background re-sync respects it. */
const PUSH_OPT_OUT_KEY = "campusloop_push_opt_out";

function readPushOptOut(): boolean {
  try {
    return localStorage.getItem(PUSH_OPT_OUT_KEY) === "1";
  } catch {
    return false;
  }
}

function writePushOptOut(optedOut: boolean) {
  try {
    if (optedOut) localStorage.setItem(PUSH_OPT_OUT_KEY, "1");
    else localStorage.removeItem(PUSH_OPT_OUT_KEY);
  } catch {}
}

/**
 * Trigger a native browser or PWA system notification.
 * Works across desktop Chrome/Edge/Safari/Firefox, Android Chrome, and iOS PWA.
 */
export async function triggerBrowserNotification(
  title: string,
  options?: {
    body?: string;
    url?: string;
    tag?: string;
  }
) {
  if (typeof window === "undefined" || !("Notification" in window)) return;
  if (Notification.permission !== "granted") return;

  const body = options?.body || "You have a new update on CampusLoop";
  const url = options?.url || "/notifications";
  const tag = options?.tag || "campusloop-alert";

  try {
    if ("serviceWorker" in navigator) {
      const reg = await navigator.serviceWorker.ready;
      if (reg?.showNotification) {
        await reg.showNotification(title, {
          body,
          icon: "/logo.png",
          badge: "/icons/icon-192x192.png",
          tag,
          renotify: true,
          data: { url },
        } as any);
        return;
      }
    }

    // Fallback to standard window Notification constructor
    new Notification(title, {
      body,
      icon: "/logo.png",
      tag,
      data: { url },
    });
  } catch (err) {
    console.warn("Could not dispatch browser notification:", err);
  }
}

/**
 * Comprehensive Browser & PWA Notification lifecycle hook.
 * Deliberately supports both standard browser notifications (zero VAPID setup required)
 * and optional WebPush subscription if NEXT_PUBLIC_VAPID_PUBLIC_KEY is provided.
 */
export function usePushNotifications() {
  const [permission, setPermission] = useState<PushPermission>("default");
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  // Until this is true, "not subscribed" may only mean "not looked up yet".
  const [isChecked, setIsChecked] = useState(false);
  // Known only in the browser; starting false keeps the first render equal to the server HTML (#418).
  const [isSupported, setIsSupported] = useState(false);

  const vapidPublicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

  useEffect(() => {
    if (typeof window === "undefined" || !("Notification" in window)) {
      setPermission("unsupported");
      return;
    }

    setIsSupported(true);
    setPermission(Notification.permission as PushPermission);
    // "On" means a real push subscription exists, not just browser permission:
    // without one the server has nothing to deliver to.

    void hasActivePushSubscription().then((active) => {
      if (active) setIsSubscribed(true);
      setIsChecked(true);
    });

    // Students who granted permission before Web Push was configured — or whose
    // browser rotated its subscription — would otherwise never be re-registered,
    // and the server would have no endpoint to wake. Silently re-sync once.
    if (
      Notification.permission === "granted" &&
      vapidPublicKey &&
      !pushSyncStarted &&
      !readPushOptOut() &&
      "serviceWorker" in navigator &&
      "PushManager" in window
    ) {
      pushSyncStarted = true;
      registerPushSubscription(vapidPublicKey)
        .then((ok) => {
          if (ok) setIsSubscribed(true);
        })
        .catch((err) => {
        pushSyncStarted = false;
        console.warn("Background push subscription sync failed:", err);
      });
    }
  }, [vapidPublicKey]);

  const subscribe = useCallback(async () => {
    if (typeof window === "undefined" || !("Notification" in window)) {
      toast.error("This browser does not support notifications");
      return false;
    }

    setIsBusy(true);

    try {
      const result = await Notification.requestPermission();
      setPermission(result as PushPermission);

      if (result !== "granted") {
        toast.info(
          result === "denied"
            ? "Notifications are blocked. Please enable them in your browser site settings."
            : "Notification permission was not granted."
        );
        setIsSubscribed(false);
        return false;
      }

      writePushOptOut(false);

      // Only report success once the server has this browser's subscription.
      let registered = false;
      if (vapidPublicKey && "serviceWorker" in navigator && "PushManager" in window) {
        try {
          registered = await registerPushSubscription(vapidPublicKey);
        } catch (pushErr) {
          console.warn("Push subscription failed:", pushErr);
        }
      }
      setIsSubscribed(registered);
      if (!registered) {
        toast.error("Couldn't turn on notifications for this device. Try again in a moment.");
        return false;
      }
      sounds.ting();
      haptics.success();
      toast.success("Notifications are on for this device.");

      // Trigger a celebratory welcome notification
      await triggerBrowserNotification("Notifications are on", {
        body: "You'll get alerts for replies, Secret Crush matches and messages.",
        url: "/notifications",
      });

      return true;
    } catch (err) {
      console.error("Push subscribe failed:", err);
      toast.error("Could not enable notifications. Check browser permissions.");
      return false;
    } finally {
      setIsBusy(false);
    }
  }, [vapidPublicKey]);

  const sendTestNotification = useCallback(async () => {
    if (permission !== "granted") {
      await subscribe();
      return;
    }

    sounds.ting();
    haptics.success();
    await triggerBrowserNotification("Test notification", {
      body: "Notifications are working on this device.",
      url: "/notifications",
    });
    toast.success("Test notification sent! Check your system banner.");
  }, [permission, subscribe]);

  const unsubscribe = useCallback(async () => {
    setIsBusy(true);
    try {
      if ("serviceWorker" in navigator && "PushManager" in window) {
        const registration = await readyWorker();
        const subscription = await registration.pushManager.getSubscription();

        if (subscription) {
          await fetch("/api/push/subscribe", {
            method: "DELETE",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ endpoint: subscription.endpoint }),
          }).catch(() => {});
          await subscription.unsubscribe();
        }
      }

      setIsSubscribed(false);
      writePushOptOut(true);
      toast.success("Notifications muted");
      return true;
    } catch (err) {
      console.error("Push unsubscribe failed:", err);
      toast.error("Could not turn off notifications");
      return false;
    } finally {
      setIsBusy(false);
    }
  }, []);

  return {
    permission,
    isSubscribed,
    isChecked,
    isBusy,
    isSupported,
    isConfigured: true,
    subscribe,
    sendTestNotification,
    unsubscribe,
  };
}

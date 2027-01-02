"use client";

import { useState } from "react";
import { toast } from "sonner";
import useSWR from "swr";
import { fetcher } from "@/lib/browser/api";

export interface TelegramLinkStatus {
  linked: boolean;
  username?: string | null;
  firstName?: string | null;
  dmAlerts?: boolean;
  inGroup?: boolean;
}

/** The signed-in member's Telegram link, plus connect / disconnect / DM alert actions. */
export function useTelegramLink(enabled = true) {
  const { data, error, mutate, isLoading } = useSWR<TelegramLinkStatus>(enabled ? "/api/telegram/link" : null, fetcher, {
    revalidateOnFocus: true,
    shouldRetryOnError: false,
  });
  const [busy, setBusy] = useState(false);

  /** Makes a one-time link and opens the bot, which finishes linking. */
  async function connect() {
    if (busy) return;
    setBusy(true);
    // Open the tab inside the click so pop-up blockers allow it, then point it at the bot.
    const tab = window.open("", "_blank");
    try {
      const res = await fetch("/api/telegram/link", { method: "POST" });
      const body = (await res.json().catch(() => null)) as { url?: string; error?: string } | null;
      if (!res.ok || !body?.url) throw new Error(body?.error || "Couldn't start linking. Try again.");
      if (tab) tab.location.href = body.url;
      else window.location.href = body.url;
      toast.message("Tap Start in Telegram to finish linking.");
    } catch (err) {
      tab?.close();
      toast.error(err instanceof Error ? err.message : "Couldn't start linking. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function setDmAlerts(dmAlerts: boolean) {
    await mutate({ ...(data ?? { linked: true }), dmAlerts }, { revalidate: false });
    const res = await fetch("/api/telegram/link", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ dmAlerts }),
    }).catch(() => null);
    if (!res?.ok) {
      toast.error("Couldn't save that. Try again.");
      // Put the switch back now; offline, the refetch below can't.
      await mutate(data, { revalidate: false });
    }
    await mutate();
  }

  async function disconnect() {
    setBusy(true);
    const res = await fetch("/api/telegram/link", { method: "DELETE" }).catch(() => null);
    setBusy(false);
    if (!res?.ok) {
      toast.error("Couldn't disconnect. Try again.");
      return;
    }
    await mutate({ linked: false }, { revalidate: false });
    toast.success("Telegram disconnected.");
  }

  return { status: error ? null : data, isLoading, busy, connect, setDmAlerts, disconnect, refresh: mutate };
}

"use client";

import { RefreshCw, Wifi, WifiOff } from "lucide-react";
import { useEffect, useState } from "react";
import { useSWRConfig } from "swr";

export function OfflineIndicator() {
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [showReconnected, setShowReconnected] = useState<boolean>(false);
  const { mutate } = useSWRConfig();

  useEffect(() => {
    if (typeof window === "undefined") return;

    setIsOnline(navigator.onLine);

    const handleOnline = () => {
      setIsOnline(true);
      setShowReconnected(true);
      // Refetch everything on screen. Passing data here, even undefined, would empty it first.
      void mutate(() => true);

      const timer = setTimeout(() => {
        setShowReconnected(false);
      }, 3500);

      return () => clearTimeout(timer);
    };

    const handleOffline = () => {
      setIsOnline(false);
      setShowReconnected(false);
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, [mutate]);

  const handleManualSync = () => {
    void mutate(() => true);
  };

  return (
    <>
      {!isOnline && (
        <div className="cl-drop-in fixed top-[calc(env(safe-area-inset-top)+0.75rem)] inset-x-0 z-(--z-toast) flex justify-center px-4 pointer-events-none">
          <div className="flex items-center gap-2.5 px-4 py-2 rounded-full bg-surface-raised text-fg shadow-lg pointer-events-auto text-xs font-bold">
            <span className="flex size-2 rounded-full bg-warning animate-pulse" />
            <WifiOff className="size-3.5 text-warning" />
            <span>Offline Mode · Viewing cached campus data</span>
            <button
              type="button"
              onClick={handleManualSync}
              aria-label="Try again"
              className="relative ml-1 p-1 rounded-full after:absolute after:-inset-3 hover:opacity-80 transition-opacity cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-bg"
              title="Try again"
            >
              <RefreshCw className="size-3" />
            </button>
          </div>
        </div>
      )}

      {showReconnected && (
        <div className="cl-drop-in fixed top-[calc(env(safe-area-inset-top)+0.75rem)] inset-x-0 z-(--z-toast) flex justify-center px-4 pointer-events-none">
          <div className="flex items-center gap-2.5 px-4 py-2 rounded-full bg-success-subtle text-success shadow-lg pointer-events-auto text-xs font-bold">
            <Wifi className="size-3.5 text-success" />
            <span>Back online · Campus feed synced</span>
          </div>
        </div>
      )}
    </>
  );
}

"use client";

import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { useCallback } from "react";
import { useSWRConfig } from "swr";
import { PullToRefresh } from "./pull-to-refresh";

export function AppPullToRefresh({ children }: { children: ReactNode }) {
  const router = useRouter();
  const { mutate } = useSWRConfig();

  const refreshApp = useCallback(async () => {
    // Refetch what is on screen, then refresh server components. Passing data here, even
    // undefined, would empty every list first (and drop older chat messages already loaded).
    await mutate(() => true);
    router.refresh();

    // Gives non-SWR client features an opt-in hook for future page-local refreshes.
    window.dispatchEvent(new Event("campusloop:refresh"));
  }, [mutate, router]);

  return <PullToRefresh onRefresh={refreshApp}>{children}</PullToRefresh>;
}

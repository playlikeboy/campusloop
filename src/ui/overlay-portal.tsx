"use client";

import { type ReactNode, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";

const subscribe = () => () => {};

/**
 * Renders a full-screen layer at the end of <body>. Inside the page it would sit
 * under the app bar and the bottom nav (z 300), or be trapped by a transformed
 * card. Pair it with `fixed inset-0 z-(--z-modal)`. A page that is one big layer
 * passes `fallback`, shown in the server HTML so the shell never flashes through.
 */
export function OverlayPortal({ children, fallback = null }: { children: ReactNode; fallback?: ReactNode }) {
  const inBrowser = useSyncExternalStore(
    subscribe,
    () => true,
    () => false
  );
  return inBrowser ? createPortal(children, document.body) : fallback;
}

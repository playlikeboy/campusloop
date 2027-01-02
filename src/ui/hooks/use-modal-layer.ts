"use client";

import { useEffect, useRef } from "react";

// Open modals, oldest first. Only the last one answers Escape.
const layers: symbol[] = [];
let locks = 0;
let overflowBefore = "";

/**
 * Stops the page behind an overlay from scrolling. Everything that can be open at the same time
 * shares one count, because overlays do not always close in the reverse order they opened.
 */
export function lockBodyScroll(): () => void {
  if (locks === 0) {
    overflowBefore = document.body.style.overflow;
    document.body.style.overflow = "hidden";
  }
  locks += 1;
  let isReleased = false;
  return () => {
    if (isReleased) return;
    isReleased = true;
    locks -= 1;
    if (locks === 0) document.body.style.overflow = overflowBefore;
  };
}

/** Escape closes the top modal only, and the page stays locked until the last one closes. */
export function useModalLayer(open: boolean, onClose: () => void) {
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    if (!open) return;
    const layer = Symbol("modal");
    const unlock = lockBodyScroll();
    layers.push(layer);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && layers.at(-1) === layer) onCloseRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      layers.splice(layers.indexOf(layer), 1);
      unlock();
    };
  }, [open]);
}

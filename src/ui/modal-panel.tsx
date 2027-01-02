"use client";

import { type ComponentProps, type KeyboardEvent, useEffect, useRef, useState } from "react";

const FOCUSABLE =
  "a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), audio[controls], video[controls], [tabindex]:not([tabindex='-1'])";

interface ModalPanelProps extends ComponentProps<"div"> {
  open: boolean;
}

/**
 * The box of a modal. Takes focus when it opens (unless a field inside already has it), keeps Tab
 * inside, and gives focus back to whatever opened it.
 */
export function ModalPanel({ open, onKeyDown, ...props }: ModalPanelProps) {
  const ref = useRef<HTMLDivElement>(null);
  // Read while first rendering, before an autoFocus field inside moves it.
  const [opener] = useState(() => (typeof document === "undefined" ? null : document.activeElement));

  useEffect(() => {
    const panel = ref.current;
    if (!open || !panel) return;
    if (!panel.contains(document.activeElement)) panel.focus({ preventScroll: true });
    return () => {
      const active = document.activeElement;
      // Someone else (a reply box) took focus on purpose: leave it there.
      const ours = !active || active === document.body || panel.contains(active);
      if (ours && opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, [open, opener]);

  function keepTabInside(e: KeyboardEvent<HTMLDivElement>) {
    onKeyDown?.(e);
    const panel = ref.current;
    const active = document.activeElement;
    if (e.key !== "Tab" || e.defaultPrevented || !panel?.contains(active)) return;
    const stops = [...panel.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null);
    const edge = e.shiftKey ? stops[0] : stops.at(-1);
    const atEdge = active === edge || (e.shiftKey && active === panel);
    if (stops.length > 0 && !atEdge) return;
    e.preventDefault();
    (e.shiftKey ? stops.at(-1) : stops[0])?.focus();
  }

  return <div aria-modal="true" {...props} ref={ref} tabIndex={-1} onKeyDown={keepTabInside} />;
}

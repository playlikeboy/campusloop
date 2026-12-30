"use client";

import { useSyncExternalStore } from "react";
import { Toaster as SonnerToaster } from "sonner";

/** The theme is the `dark` class on <html>, set by the head script and ThemeToggle. */
function watchTheme(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  return () => observer.disconnect();
}

const isDarkNow = () => document.documentElement.classList.contains("dark");

/**
 * App-wide toast stack. Short, quiet and out of the way: three visible at
 * most, top-center below the notch, swipe up or sideways to dismiss.
 * Sonner animates with transform/opacity only and follows
 * prefers-reduced-motion on its own.
 */
export function AppToaster() {
  const isDark = useSyncExternalStore(watchTheme, isDarkNow, () => false);
  return (
    <SonnerToaster
      theme={isDark ? "dark" : "light"}
      position="top-center"
      richColors
      duration={3200}
      visibleToasts={3}
      gap={8}
      offset={{ top: "max(env(safe-area-inset-top, 0px), 16px)" }}
      mobileOffset={{ top: "max(env(safe-area-inset-top, 0px), 12px)", left: "12px", right: "12px" }}
      swipeDirections={["top", "left", "right"]}
      toastOptions={{ className: "font-sans" }}
    />
  );
}

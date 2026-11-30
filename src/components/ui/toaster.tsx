"use client";

import { MotionConfig } from "motion/react";
import type * as React from "react";
import { Toaster as SonnerToaster } from "sonner";

/**
 * App-wide toast stack. Short, quiet and out of the way: three visible at
 * most, top-center below the notch, swipe up or sideways to dismiss.
 * Sonner animates with transform/opacity only and follows
 * prefers-reduced-motion on its own.
 */
export function AppToaster() {
  return (
    <SonnerToaster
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

/**
 * Makes every `motion` animation in the app honour the OS "reduce motion"
 * setting: transforms are skipped, opacity still fades.
 */
export function MotionProvider({ children }: { children: React.ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}

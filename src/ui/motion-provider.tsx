"use client";

import { MotionConfig } from "motion/react";
import type * as React from "react";

/**
 * Makes every `motion` animation below it honour the OS "reduce motion" setting.
 * Only in the layouts whose pages use `motion` (feed, posts, reels, dating): in
 * the root layout it added the library to every page.
 */
export function MotionProvider({ children }: { children: React.ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}

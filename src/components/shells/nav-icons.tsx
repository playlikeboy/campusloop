"use client";

import type { LucideIcon } from "lucide-react";
import { forwardRef } from "react";
import { AnimatedIcon, type IconHandle, type IconMotionName } from "@/components/ui/motion-icon";
import { ROUTES } from "@/constants/navigation";
import { cn } from "@/lib/utils";

/** How a nav icon moves, keyed by href. The rest pop. */
const NAV_MOTIONS: Record<string, IconMotionName> = {
  [ROUTES.academics]: "lift",
  [ROUTES.articles]: "lift",
  [ROUTES.crush]: "shake",
  [ROUTES.explore]: "spin",
  [ROUTES.match]: "beat",
  [ROUTES.notifications]: "bell",
  [ROUTES.saved]: "dip",
  [ROUTES.settings]: "spin",
  [ROUTES.streaks]: "twinkle",
};

interface NavIconProps {
  href: string;
  icon: LucideIcon;
  size?: number;
  /** Heavier stroke for the active row; CSS wins over the icon's stroke-width attribute. */
  active?: boolean;
  /** One fixed stroke for every state (the bottom bar). Wins over `active`. */
  strokeWidth?: number;
  className?: string;
}

/**
 * One nav icon with an imperative handle (startAnimation / stopAnimation).
 * Hover on the icon itself does nothing, so the row decides when it plays: on
 * row hover, on tap, or when it becomes active.
 */
export const NavIcon = forwardRef<IconHandle, NavIconProps>(function NavIcon(
  { href, icon, size = 20, active, strokeWidth, className },
  ref
) {
  return (
    <AnimatedIcon
      ref={ref}
      icon={icon}
      size={size}
      animation={NAV_MOTIONS[href] ?? "pop"}
      animateOnHover={false}
      strokeWidth={strokeWidth ?? (active ? 2.25 : 1.75)}
      aria-hidden="true"
      className={cn("shrink-0", className)}
    />
  );
});

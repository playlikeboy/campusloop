"use client";

import { BellIcon } from "@animateicons/react/lucide/bell-icon";
import { BookOpenIcon } from "@animateicons/react/lucide/book-open-icon";
import { BookmarkIcon } from "@animateicons/react/lucide/bookmark-icon";
import { CalendarIcon } from "@animateicons/react/lucide/calendar-icon";
import { CircleDashedIcon } from "@animateicons/react/lucide/circle-dashed-icon";
import { CirclePlayIcon } from "@animateicons/react/lucide/circle-play-icon";
import { ClipboardListIcon } from "@animateicons/react/lucide/clipboard-list-icon";
import { CompassIcon } from "@animateicons/react/lucide/compass-icon";
import { FlameIcon } from "@animateicons/react/lucide/flame-icon";
import { GhostIcon } from "@animateicons/react/lucide/ghost-icon";
import { GraduationCapIcon } from "@animateicons/react/lucide/graduation-cap-icon";
import { HeartIcon } from "@animateicons/react/lucide/heart-icon";
import { HouseIcon } from "@animateicons/react/lucide/house-icon";
import { LayoutGridIcon } from "@animateicons/react/lucide/layout-grid-icon";
import { LockIcon } from "@animateicons/react/lucide/lock-icon";
import { MessageCircleIcon } from "@animateicons/react/lucide/message-circle-icon";
import { SettingsIcon } from "@animateicons/react/lucide/settings-icon";
import { ShieldCheckIcon } from "@animateicons/react/lucide/shield-check-icon";
import { UserIcon } from "@animateicons/react/lucide/user-icon";
import { UserPlusIcon } from "@animateicons/react/lucide/user-plus-icon";
import { UsersIcon } from "@animateicons/react/lucide/users-icon";
import type { LucideIcon } from "lucide-react";
import { type ForwardRefExoticComponent, forwardRef, type RefAttributes } from "react";
import { AnimatedIcon, type IconHandle } from "@/components/ui/animated-icon";
import { ROUTES } from "@/constants/navigation";
import { cn } from "@/lib/utils";

/** Props every @animateicons/react icon accepts (see its .d.ts). */
export interface AnimateIconProps {
  size?: number;
  duration?: number;
  isAnimated?: boolean;
  color?: string;
  className?: string;
  "aria-hidden"?: boolean | "true" | "false";
}

export type AnimateIconComponent = ForwardRefExoticComponent<AnimateIconProps & RefAttributes<IconHandle>>;

/**
 * Animated stand-ins for the nav rows, keyed by href. Rows without a match
 * keep their lucide icon (with a small motion pop) through NavIcon.
 * Deep imports keep the dev build from compiling the whole 1,000-icon barrel.
 */
export const NAV_ANIMATED_ICONS: Record<string, AnimateIconComponent> = {
  [ROUTES.home]: HouseIcon,
  [ROUTES.confessions]: GhostIcon,
  [ROUTES.communities]: UsersIcon,
  [ROUTES.stories]: CircleDashedIcon,
  [ROUTES.events]: CalendarIcon,
  [ROUTES.courses]: CirclePlayIcon,
  [ROUTES.academics]: GraduationCapIcon,
  [ROUTES.articles]: BookOpenIcon,
  [ROUTES.chat]: MessageCircleIcon,
  [ROUTES.profile]: UserIcon,
  [ROUTES.notifications]: BellIcon,
  [ROUTES.saved]: BookmarkIcon,
  [ROUTES.streaks]: FlameIcon,
  [ROUTES.invites]: UserPlusIcon,
  [ROUTES.crush]: LockIcon,
  [ROUTES.match]: HeartIcon,
  [ROUTES.board]: ClipboardListIcon,
  [ROUTES.settings]: SettingsIcon,
  [ROUTES.more]: LayoutGridIcon,
  [ROUTES.explore]: CompassIcon,
  "/admin": ShieldCheckIcon,
};

/** The bottom bar's Learn tab opens /courses but reads as "Learn": a cap fits better than a play button. */
export const BOTTOM_NAV_ICON_OVERRIDES: Record<string, AnimateIconComponent> = {
  [ROUTES.courses]: GraduationCapIcon,
};

interface NavIconProps {
  href: string;
  /** lucide fallback when there is no animated match. */
  icon: LucideIcon;
  size?: number;
  /** Heavier stroke for the active row; CSS wins over the icon's stroke-width attribute. */
  active?: boolean;
  /** Use another animated icon for this href. */
  override?: AnimateIconComponent;
  /** One fixed stroke for every state (the bottom bar). Wins over `active`. */
  strokeWidth?: number;
  className?: string;
}

/**
 * One nav icon with an imperative handle (startAnimation / stopAnimation).
 * Hover on the icon itself does nothing once a ref is attached, so the row
 * decides when it plays: on row hover, on tap, or when it becomes active.
 */
export const NavIcon = forwardRef<IconHandle, NavIconProps>(function NavIcon(
  { href, icon, size = 20, active, override, strokeWidth, className },
  ref
) {
  const Animated = override ?? NAV_ANIMATED_ICONS[href];
  const stroke =
    strokeWidth === 2
      ? "[&_svg]:[stroke-width:2]"
      : active
        ? "[&_svg]:[stroke-width:2.25]"
        : "[&_svg]:[stroke-width:1.75]";
  if (Animated) {
    return (
      <Animated
        ref={ref}
        size={size}
        aria-hidden="true"
        className={cn("shrink-0", stroke, className)}
      />
    );
  }
  return (
    <AnimatedIcon
      ref={ref}
      icon={icon}
      size={size}
      animation="pop"
      animateOnHover={false}
      aria-hidden="true"
      className={cn("shrink-0", stroke, className)}
    />
  );
});

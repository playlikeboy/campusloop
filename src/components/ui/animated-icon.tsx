"use client";

import type { LucideIcon } from "lucide-react";
import { motion, useAnimationControls, useReducedMotion, type Variants } from "motion/react";
import {
  type ComponentPropsWithoutRef,
  type ComponentType,
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
} from "react";
import { cn } from "@/lib/utils";

// Animated SVG icons from @animateicons/react (0.13). Deep per-icon imports so a
// page only compiles the icons it uses, not the 1,000-icon barrel.
export { BellIcon as AnimateBell } from "@animateicons/react/lucide/bell-icon";
export { BellRingIcon as AnimateBellRing } from "@animateicons/react/lucide/bell-ring-icon";
export { BookmarkIcon as AnimateBookmark } from "@animateicons/react/lucide/bookmark-icon";
export { BookOpenIcon as AnimateBookOpen } from "@animateicons/react/lucide/book-open-icon";
export { CalendarIcon as AnimateCalendar } from "@animateicons/react/lucide/calendar-icon";
export { CheckIcon as AnimateCheck } from "@animateicons/react/lucide/check-icon";
export { CheckCheckIcon as AnimateCheckCheck } from "@animateicons/react/lucide/check-check-icon";
export { CompassIcon as AnimateCompass } from "@animateicons/react/lucide/compass-icon";
export { DownloadIcon as AnimateDownload } from "@animateicons/react/lucide/download-icon";
export { FileTextIcon as AnimateFileText } from "@animateicons/react/lucide/file-text-icon";
export { FlameIcon as AnimateFlame } from "@animateicons/react/lucide/flame-icon";
export { FolderIcon as AnimateFolder } from "@animateicons/react/lucide/folder-icon";
export { HeartIcon as AnimateHeart } from "@animateicons/react/lucide/heart-icon";
export { HouseIcon as AnimateHouse } from "@animateicons/react/lucide/house-icon";
export { ImageIcon as AnimateImage } from "@animateicons/react/lucide/image-icon";
export { LockIcon as AnimateLock } from "@animateicons/react/lucide/lock-icon";
export { LogOutIcon as AnimateLogOut } from "@animateicons/react/lucide/log-out-icon";
export { MapPinIcon as AnimateMapPin } from "@animateicons/react/lucide/map-pin-icon";
export { MenuIcon as AnimateMenu } from "@animateicons/react/lucide/menu-icon";
export { MessageCircleIcon as AnimateMessageCircle } from "@animateicons/react/lucide/message-circle-icon";
export { MessageSquareIcon as AnimateMessageSquare } from "@animateicons/react/lucide/message-square-icon";
export { MicIcon as AnimateMic } from "@animateicons/react/lucide/mic-icon";
export { MoonIcon as AnimateMoon } from "@animateicons/react/lucide/moon-icon";
export { PackageIcon as AnimatePackage } from "@animateicons/react/lucide/package-icon";
export { PaperclipIcon as AnimatePaperclip } from "@animateicons/react/lucide/paperclip-icon";
export { PauseIcon as AnimatePause } from "@animateicons/react/lucide/pause-icon";
export { PhoneIcon as AnimatePhone } from "@animateicons/react/lucide/phone-icon";
export { PlayIcon as AnimatePlay } from "@animateicons/react/lucide/play-icon";
export { PlusIcon as AnimatePlus } from "@animateicons/react/lucide/plus-icon";
export { RefreshCwIcon as AnimateRefreshCw } from "@animateicons/react/lucide/refresh-cw-icon";
export { RepeatIcon as AnimateRepeat } from "@animateicons/react/lucide/repeat-icon";
export { Repeat2Icon as AnimateRepeat2 } from "@animateicons/react/lucide/repeat-2-icon";
export { SaveIcon as AnimateSave } from "@animateicons/react/lucide/save-icon";
export { SearchIcon as AnimateSearch } from "@animateicons/react/lucide/search-icon";
export { SendIcon as AnimateSend } from "@animateicons/react/lucide/send-icon";
export { SettingsIcon as AnimateSettings } from "@animateicons/react/lucide/settings-icon";
export { ShareIcon as AnimateShare } from "@animateicons/react/lucide/share-icon";
export { ShieldCheckIcon as AnimateShieldCheck } from "@animateicons/react/lucide/shield-check-icon";
export { ShoppingBagIcon as AnimateShoppingBag } from "@animateicons/react/lucide/shopping-bag-icon";
export { ShoppingCartIcon as AnimateShoppingCart } from "@animateicons/react/lucide/shopping-cart-icon";
export { SlidersHorizontalIcon as AnimateSlidersHorizontal } from "@animateicons/react/lucide/sliders-horizontal-icon";
export { SparklesIcon as AnimateSparkles } from "@animateicons/react/lucide/sparkles-icon";
export { StarIcon as AnimateStar } from "@animateicons/react/lucide/star-icon";
export { StoreIcon as AnimateStore } from "@animateicons/react/lucide/store-icon";
export { SunIcon as AnimateSun } from "@animateicons/react/lucide/sun-icon";
export { ThumbsUpIcon as AnimateThumbsUp } from "@animateicons/react/lucide/thumbs-up-icon";
export { TrashIcon as AnimateTrash } from "@animateicons/react/lucide/trash-icon";
export { Trash2Icon as AnimateTrash2 } from "@animateicons/react/lucide/trash-2-icon";
export { TrendingUpIcon as AnimateTrendingUp } from "@animateicons/react/lucide/trending-up-icon";
export { UploadIcon as AnimateUpload } from "@animateicons/react/lucide/upload-icon";
export { UserIcon as AnimateUser } from "@animateicons/react/lucide/user-icon";
export { UsersIcon as AnimateUsers } from "@animateicons/react/lucide/users-icon";
export { UtensilsIcon as AnimateUtensils } from "@animateicons/react/lucide/utensils-icon";
export { VideoIcon as AnimateVideo } from "@animateicons/react/lucide/video-icon";
export { Volume2Icon as AnimateVolume2 } from "@animateicons/react/lucide/volume-2-icon";
export { VolumeXIcon as AnimateVolumeX } from "@animateicons/react/lucide/volume-x-icon";
export { XIcon as AnimateX } from "@animateicons/react/lucide/x-icon";
export { ZapIcon as AnimateZap } from "@animateicons/react/lucide/zap-icon";
export { GraduationCapIcon as AnimateGraduationCap } from "@animateicons/react/lucide/graduation-cap-icon";
export { LockIcon as AnimatedLock } from "@animateicons/react/lucide/lock-icon";
export { SettingsIcon as AnimatedSettings } from "@animateicons/react/lucide/settings-icon";
export { ShieldCheckIcon as AnimatedShieldCheck } from "@animateicons/react/lucide/shield-check-icon";
export { UserIcon as AnimatedUser } from "@animateicons/react/lucide/user-icon";
export { BellIcon as AnimatedBell } from "@animateicons/react/lucide/bell-icon";
export { HeartIcon as AnimatedHeart } from "@animateicons/react/lucide/heart-icon";
export { ImageIcon as AnimatedImage } from "@animateicons/react/lucide/image-icon";
export { ZapIcon as AnimatedZap } from "@animateicons/react/lucide/zap-icon";
// No animated version in @animateicons/react: lucide, animated through AnimatedIcon.
export { Smile as AnimateSmile } from "lucide-react";

/**
 * Matches `IconHandle` from @animateicons/react, so call sites are portable.
 */
export type IconHandle = {
  startAnimation: () => void;
  stopAnimation: () => void;
};

/**
 * Named motions. Each is a physical idea rather than a generic "wiggle" — a
 * bell swings from its crown, a heart beats twice, a page lifts.
 */
export type IconMotionName =
  | "bell"
  | "beat"
  | "pop"
  | "spin"
  | "nudge-right"
  | "nudge-up"
  | "lift"
  | "dip"
  | "twinkle"
  | "shake";

const MOTIONS: Record<IconMotionName, Variants> = {
  bell: {
    normal: { rotate: 0, transformOrigin: "50% 15%" },
    animate: {
      rotate: [0, -14, 11, -7, 4, 0],
      transformOrigin: "50% 15%",
      transition: { duration: 0.7, ease: [0.22, 0.9, 0.32, 1] },
    },
  },
  beat: {
    normal: { scale: 1 },
    animate: { scale: [1, 1.22, 0.97, 1.1, 1], transition: { duration: 0.52, ease: "easeOut" } },
  },
  pop: {
    normal: { scale: 1, y: 0 },
    animate: { scale: [1, 0.88, 1.12, 1], y: [0, 1, -2, 0], transition: { duration: 0.36 } },
  },
  spin: {
    normal: { rotate: 0 },
    animate: { rotate: 360, transition: { duration: 0.6, ease: [0.65, 0, 0.35, 1] } },
  },
  "nudge-right": {
    normal: { x: 0 },
    animate: { x: [0, 3.5, 0], transition: { duration: 0.4, ease: "easeOut" } },
  },
  "nudge-up": {
    normal: { y: 0 },
    animate: { y: [0, -3.5, 0], transition: { duration: 0.4, ease: "easeOut" } },
  },
  lift: {
    normal: { y: 0, scale: 1 },
    animate: { y: [0, -3, 0], scale: [1, 1.08, 1], transition: { duration: 0.45, ease: "easeOut" } },
  },
  dip: {
    normal: { y: 0 },
    animate: { y: [0, 3, -1, 0], transition: { duration: 0.42, ease: "easeOut" } },
  },
  twinkle: {
    normal: { scale: 1, rotate: 0, opacity: 1 },
    animate: {
      scale: [1, 0.85, 1.15, 1],
      rotate: [0, -12, 12, 0],
      transition: { duration: 0.55, ease: "easeInOut" },
    },
  },
  shake: {
    normal: { x: 0 },
    animate: { x: [0, -3, 3, -2, 2, 0], transition: { duration: 0.4 } },
  },
};

export interface AnimatedIconProps
  extends Omit<
    ComponentPropsWithoutRef<"span">,
    "onAnimationStart" | "onDragStart" | "onDragEnd" | "onDrag"
  > {
  /** Any lucide-react icon component or @animateicons/react component. */
  icon: LucideIcon | ComponentType<any>;
  /** Which motion to play. */
  animation?: IconMotionName;
  size?: number;
  /** Scales the motion's duration. 1 is the tuned default. */
  duration?: number;
  /** Set false to render a completely static icon. */
  isAnimated?: boolean;
  /** Play on hover / focus. Turn off to drive it only through the ref. */
  animateOnHover?: boolean;
  /**
   * Replay whenever this value changes — for state a click produces, like a
   * heart filling or notifications ringing.
   */
  playKey?: string | number | boolean;
  strokeWidth?: number;
  iconClassName?: string;
}

export const AnimatedIcon = forwardRef<IconHandle, AnimatedIconProps>(function AnimatedIcon(
  {
    icon: Icon,
    animation = "pop",
    size = 18,
    duration = 1,
    isAnimated = true,
    animateOnHover = true,
    playKey,
    strokeWidth,
    className,
    iconClassName,
    onMouseEnter,
    onMouseLeave,
    onFocus,
    onBlur,
    ...rest
  },
  ref
) {
  const controls = useAnimationControls();
  const prefersReducedMotion = useReducedMotion();
  const enabled = isAnimated && !prefersReducedMotion;
  const firstRender = useRef(true);

  const variants = useMemo(() => {
    const base = MOTIONS[animation] || MOTIONS.pop;
    if (duration === 1) return base;
    const animate = base.animate as Record<string, unknown> & {
      transition?: { duration?: number };
    };
    return {
      ...base,
      animate: {
        ...animate,
        transition: {
          ...animate.transition,
          duration: (animate.transition?.duration ?? 0.4) * duration,
        },
      },
    } as Variants;
  }, [animation, duration]);

  const start = useCallback(() => {
    if (!enabled) return;
    controls.start("animate");
  }, [controls, enabled]);

  const stop = useCallback(() => {
    controls.start("normal");
  }, [controls]);

  useImperativeHandle(ref, () => ({ startAnimation: start, stopAnimation: stop }), [start, stop]);

  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    if (playKey === undefined) return;
    start();
  }, [playKey, start]);

  return (
    <motion.span
      variants={variants}
      initial="normal"
      animate={controls}
      onMouseEnter={(event) => {
        if (animateOnHover) start();
        onMouseEnter?.(event as never);
      }}
      onMouseLeave={(event) => {
        if (animateOnHover) stop();
        onMouseLeave?.(event as never);
      }}
      onFocus={(event) => {
        if (animateOnHover) start();
        onFocus?.(event as never);
      }}
      onBlur={(event) => {
        if (animateOnHover) stop();
        onBlur?.(event as never);
      }}
      className={cn(
        "inline-flex items-center justify-center",
        // CSS beats the stroke-width attribute, so lucide and @animateicons icons
        // (whose stroke is fixed at 2) both honour strokeWidth.
        strokeWidth !== undefined && "[&_svg]:[stroke-width:var(--icon-stroke)]",
        className
      )}
      {...(rest as Record<string, unknown>)}
      style={
        strokeWidth !== undefined
          ? ({ ...(rest.style as object), "--icon-stroke": strokeWidth } as React.CSSProperties)
          : rest.style
      }
    >
      <Icon size={size} className={iconClassName} />
    </motion.span>
  );
});

/**
 * Hover-driven motion handle for a whole button or card.
 */
export function useIconHandle() {
  const ref = useRef<IconHandle>(null);
  const handlers = useMemo(
    () => ({
      onMouseEnter: () => ref.current?.startAnimation(),
      onMouseLeave: () => ref.current?.stopAnimation(),
      onFocus: () => ref.current?.startAnimation(),
      onBlur: () => ref.current?.stopAnimation(),
    }),
    []
  );
  return { ref, handlers };
}

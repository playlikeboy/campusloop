"use client";

import type { LucideIcon } from "lucide-react";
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

/**
 * Icons that move on hover, tap or a state change, with the browser's own
 * animation API. The app shell uses this on every page, so keep it free of the
 * `motion` library (about 70 KB). Matches `IconHandle` from @animateicons/react.
 */
export type IconHandle = {
  startAnimation: () => void;
  stopAnimation: () => void;
};

/** Named motions. Each is a physical idea: a bell swings from its crown, a heart beats twice, a page lifts. */
export type IconMotionName =
  "bell" | "beat" | "pop" | "spin" | "nudge-right" | "nudge-up" | "lift" | "dip" | "twinkle" | "shake";

interface IconMotion {
  /** One CSS transform per keyframe, evenly spaced. */
  transforms: string[];
  ms: number;
  easing?: string;
  origin?: string;
}

const x = (v: number) => `translateX(${v}px)`;
const y = (v: number) => `translateY(${v}px)`;
const turn = (v: number) => `rotate(${v}deg)`;
const scale = (v: number) => `scale(${v})`;

const MOTIONS: Record<IconMotionName, IconMotion> = {
  bell: {
    transforms: [0, -14, 11, -7, 4, 0].map(turn),
    ms: 700,
    easing: "cubic-bezier(0.22, 0.9, 0.32, 1)",
    origin: "50% 15%",
  },
  beat: { transforms: [1, 1.22, 0.97, 1.1, 1].map(scale), ms: 520 },
  pop: {
    transforms: [
      `${y(0)} ${scale(1)}`,
      `${y(1)} ${scale(0.88)}`,
      `${y(-2)} ${scale(1.12)}`,
      `${y(0)} ${scale(1)}`,
    ],
    ms: 360,
  },
  spin: { transforms: [0, 360].map(turn), ms: 600, easing: "cubic-bezier(0.65, 0, 0.35, 1)" },
  "nudge-right": { transforms: [0, 3.5, 0].map(x), ms: 400 },
  "nudge-up": { transforms: [0, -3.5, 0].map(y), ms: 400 },
  lift: { transforms: [`${y(0)} ${scale(1)}`, `${y(-3)} ${scale(1.08)}`, `${y(0)} ${scale(1)}`], ms: 450 },
  dip: { transforms: [0, 3, -1, 0].map(y), ms: 420 },
  twinkle: {
    transforms: [
      `${scale(1)} ${turn(0)}`,
      `${scale(0.85)} ${turn(-12)}`,
      `${scale(1.15)} ${turn(12)}`,
      `${scale(1)} ${turn(0)}`,
    ],
    ms: 550,
    easing: "ease-in-out",
  },
  shake: { transforms: [0, -3, 3, -2, 2, 0].map(x), ms: 400 },
};

export interface AnimatedIconProps extends ComponentPropsWithoutRef<"span"> {
  /** Any lucide-react icon component or @animateicons/react component. */
  icon: LucideIcon | ComponentType<{ size?: number; className?: string }>;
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
   * Replay whenever this value changes, for state a click produces, like a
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
    onFocus,
    style,
    ...rest
  },
  ref
) {
  const element = useRef<HTMLSpanElement>(null);
  const firstRender = useRef(true);

  const start = useCallback(() => {
    const el = element.current;
    if (!el?.animate || !isAnimated || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const motion = MOTIONS[animation];
    el.style.transformOrigin = motion.origin ?? "";
    el.animate(
      motion.transforms.map((transform) => ({ transform })),
      { duration: motion.ms * duration, easing: motion.easing ?? "ease-out" }
    );
  }, [animation, duration, isAnimated]);

  // Every motion ends where it started within 0.7s, so stopping early would only look like a jump.
  useImperativeHandle(ref, () => ({ startAnimation: start, stopAnimation: () => {} }), [start]);

  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    if (playKey === undefined) return;
    start();
  }, [playKey, start]);

  return (
    <span
      ref={element}
      onMouseEnter={(event) => {
        if (animateOnHover) start();
        onMouseEnter?.(event);
      }}
      onFocus={(event) => {
        if (animateOnHover) start();
        onFocus?.(event);
      }}
      className={cn(
        "inline-flex items-center justify-center",
        // CSS beats the stroke-width attribute, so lucide and @animateicons icons
        // (whose stroke is fixed at 2) both honour strokeWidth.
        strokeWidth !== undefined && "[&_svg]:[stroke-width:var(--icon-stroke)]",
        className
      )}
      style={
        strokeWidth !== undefined
          ? ({ ...style, "--icon-stroke": strokeWidth } as React.CSSProperties)
          : style
      }
      {...rest}
    >
      <Icon size={size} className={iconClassName} />
    </span>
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

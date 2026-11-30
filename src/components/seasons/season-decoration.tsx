"use client";

import { usePathname } from "next/navigation";
import type { CSSProperties } from "react";
import type { SeasonDecoration as DecorationKind } from "@/constants/seasons";
import { SEASON_SCOPE_ATTR } from "@/lib/seasons/css";
import { useSeason } from "./season-provider";

/** Pages where moving decoration would get in the way: chat, video, stories, the game player. */
const QUIET_PATHS = [/^\/chat(\/|$)/, /^\/reels(\/|$)/, /^\/stor(y|ies)(\/|$)/, /^\/dating(\/|$)/, /^\/admin(\/|$)/];
const GAME_PLAYER = /^\/play\/games\/(?!category(\/|$))[^/]+/;

export function isQuietPath(pathname: string): boolean {
  return GAME_PLAYER.test(pathname) || QUIET_PATHS.some((re) => re.test(pathname));
}

type Particle = { x: number; size: number; duration: number; delay: number; drift: number; spin: number; opacity: number; colour: 1 | 2 | 3 };

/** Fixed pseudo-random spread, so the server and the browser render the same markup. */
function spread(count: number, seed: number, base: { duration: number; opacity: number }): Particle[] {
  let s = seed;
  const next = () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
  return Array.from({ length: count }, (_, i) => {
    const duration = base.duration * (0.75 + next() * 0.6);
    return {
      // Even columns with a little jitter: no clumps, no empty bands.
      x: Math.round(((i + 0.15 + next() * 0.7) / count) * 1000) / 10,
      size: Math.round((0.6 + next() * 0.7) * 100) / 100,
      duration: Math.round(duration * 10) / 10,
      // Negative delays: the layer is already mid-fall on first paint.
      delay: -Math.round(next() * duration * 10) / 10,
      drift: Math.round((next() - 0.5) * 120),
      spin: Math.round((next() - 0.5) * 720),
      opacity: Math.round(base.opacity * (0.7 + next() * 0.5) * 100) / 100,
      colour: ((i % 3) + 1) as 1 | 2 | 3,
    };
  });
}

// At most 24 elements per layer.
const LAYERS: Record<Exclude<DecorationKind, "none">, Particle[]> = {
  snow: spread(14, 7, { duration: 24, opacity: 0.5 }),
  "neon-rain": spread(10, 23, { duration: 10, opacity: 0.28 }),
  confetti: spread(12, 41, { duration: 26, opacity: 0.45 }),
};

/**
 * Mounted once in the app chrome. Always renders the scope marker that turns
 * season colours on for app pages, and, when the season has one, the moving
 * layer: fixed, never takes a tap, CSS animation only (transform and opacity).
 * Hidden by CSS under prefers-reduced-motion and when the visitor switched
 * "Seasonal effects" off; not rendered at all on quiet pages.
 */
export function SeasonDecoration() {
  const season = useSeason();
  const pathname = usePathname() || "/";
  const kind = season?.decoration ?? "none";
  const show = kind !== "none" && !isQuietPath(pathname);

  return (
    <>
      <span {...{ [SEASON_SCOPE_ATTR]: "" }} hidden />
      {show && (
        <div className="season-fx" data-kind={kind} aria-hidden="true">
          {LAYERS[kind].map((p, i) => (
            <i
              // biome-ignore lint/suspicious/noArrayIndexKey: fixed list, never reordered
              key={i}
              data-c={p.colour}
              style={
                {
                  "--x": `${p.x}%`,
                  "--s": p.size,
                  "--d": `${p.duration}s`,
                  "--delay": `${p.delay}s`,
                  "--drift": kind === "neon-rain" ? "0px" : `${p.drift}px`,
                  "--spin": kind === "confetti" ? `${p.spin}deg` : "0deg",
                  "--o": p.opacity,
                } as CSSProperties
              }
            />
          ))}
        </div>
      )}
    </>
  );
}

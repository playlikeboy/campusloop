/**
 * Season emblems, drawn for CampusLoop. Simple shapes that still read at 16px
 * (next to the logo) and scale up to the season hero. Colours come from tokens,
 * so each emblem follows the active season and theme.
 */

export type SeasonEmblemProps = { className?: string };

/** Winter: a soft hat with a white brim and pom-pom. */
export function SantaHatEmblem({ className }: SeasonEmblemProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true" focusable="false">
      <path
        d="M4.2 16.6C4.6 9.6 9 4.2 14.4 4.2c4 0 6.6 3 6.9 7.4l-2.7.5c-.5-2.1-1.900-3.300-3.500-3.100 1.700 2.200 2.800 4.800 3.100 7.600z"
        fill="var(--season-accent)"
      />
      <rect
        x="2.25"
        y="15.75"
        width="17.5"
        height="4.75"
        rx="2.375"
        fill="var(--n-0)"
        stroke="var(--n-300)"
        strokeWidth="0.75"
      />
      <circle cx="20.1" cy="12.9" r="2.4" fill="var(--n-0)" stroke="var(--n-300)" strokeWidth="0.75" />
    </svg>
  );
}

/** City season: a rooftop radio mast sending signal over a low skyline. */
export function RadioMastEmblem({ className }: SeasonEmblemProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M2.5 21h19M5 21v-6h4v6M15 21v-8h4v8" stroke="currentColor" strokeWidth="1.6" />
      <path d="M12 21V9.500M10 21l2-7 2 7" stroke="currentColor" strokeWidth="1.6" />
      <circle cx="12" cy="7.250" r="1.5" fill="var(--season-glow)" />
      <path
        d="M8.300 9.800a5 5 0 0 1 0-5.100M15.700 4.700a5 5 0 0 1 0 5.100M5.700 11.300a8.500 8.500 0 0 1 0-8.100M18.300 3.200a8.500 8.500 0 0 1 0 8.100"
        stroke="var(--season-accent)"
        strokeWidth="1.6"
      />
    </svg>
  );
}

/** Colour festival: three overlapping splashes of powder. */
export function ColourSplashEmblem({ className }: SeasonEmblemProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true" focusable="false">
      <circle cx="9" cy="9.500" r="6" fill="var(--season-accent)" />
      <circle cx="15.500" cy="10.500" r="5" fill="var(--season-glow)" />
      <circle cx="12" cy="15.500" r="5.500" fill="var(--brand)" />
      <circle cx="4" cy="18.500" r="1.400" fill="var(--season-glow)" />
      <circle cx="20.500" cy="4.500" r="1.400" fill="var(--season-accent)" />
      <circle cx="20" cy="19" r="1" fill="var(--brand)" />
    </svg>
  );
}

/** Shown when every challenge is done: a star in a ring. */
export function SeasonCompleteEmblem({ className }: SeasonEmblemProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true" focusable="false">
      <circle cx="12" cy="12" r="10.250" fill="var(--season-glow)" />
      <circle cx="12" cy="12" r="10.250" fill="none" stroke="var(--n-900)" strokeOpacity="0.16" strokeWidth="1" />
      <path
        d="m12 5.600 1.900 3.900 4.300.6-3.100 3 .7 4.300L12 15.400l-3.800 2 .7-4.300-3.100-3 4.300-.6z"
        fill="var(--n-900)"
      />
    </svg>
  );
}

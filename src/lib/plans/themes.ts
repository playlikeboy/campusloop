/**
 * Plus / Pro profile accent themes. Each maps to existing design tokens only
 * (globals.css), so they follow light/dark mode and pass check:design.
 * Stored in user_profiles.profile_theme; shown only while a pass is active.
 */

export type ProfileThemeKey = "brand" | "reward" | "crush" | "verified" | "success" | "warning";

export interface ProfileTheme {
  key: ProfileThemeKey;
  label: string;
  /** CSS value for the accent, e.g. a token variable. */
  accent: string;
  /** Soft tint of the accent for backgrounds. */
  subtle: string;
  /** Utility for text in the accent. */
  textClass: string;
  /** Utility for the avatar ring colour. */
  ringClass: string;
}

export const PROFILE_THEMES: readonly ProfileTheme[] = [
  { key: "brand", label: "Loop green", accent: "var(--brand)", subtle: "var(--brand-subtle)", textClass: "text-brand-text", ringClass: "ring-brand" },
  { key: "reward", label: "Gold", accent: "var(--reward)", subtle: "var(--reward-subtle)", textClass: "text-reward-text", ringClass: "ring-reward" },
  { key: "crush", label: "Crush pink", accent: "var(--crush)", subtle: "var(--crush-subtle)", textClass: "text-crush-text", ringClass: "ring-crush" },
  { key: "verified", label: "Sky", accent: "var(--verified)", subtle: "var(--verified-subtle)", textClass: "text-verified-text", ringClass: "ring-verified" },
  { key: "success", label: "Mint", accent: "var(--success)", subtle: "var(--success-subtle)", textClass: "text-success", ringClass: "ring-success" },
  { key: "warning", label: "Sunset", accent: "var(--warning)", subtle: "var(--warning-subtle)", textClass: "text-warning", ringClass: "ring-warning" },
] as const;

export function isProfileThemeKey(value: unknown): value is ProfileThemeKey {
  return typeof value === "string" && PROFILE_THEMES.some((t) => t.key === value);
}

export function getProfileTheme(key: string | null | undefined): ProfileTheme | null {
  return PROFILE_THEMES.find((t) => t.key === key) ?? null;
}

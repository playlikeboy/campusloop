/**
 * WCAG contrast for season themes. Pure: the test feeds it the base tokens
 * parsed from src/ui/styles/tokens.css and each season's overrides.
 */

export type Rgb = [number, number, number];
export type TokenMap = Record<string, string>;

/** Parses `rgb(r g b)`, `rgb(r, g, b)`, `#rgb` and `#rrggbb`. Returns null for anything else. */
export function parseColor(value: string): Rgb | null {
  const v = value.trim().toLowerCase();
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(v);
  if (hex) {
    const h = hex[1].length === 3 ? hex[1].replace(/./g, (c) => c + c) : hex[1];
    return [0, 2, 4].map((i) => Number.parseInt(h.slice(i, i + 2), 16)) as Rgb;
  }
  const rgb = /^rgb\(\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})\s*\)$/.exec(v);
  if (rgb) {
    const out = [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])] as Rgb;
    return out.every((n) => n >= 0 && n <= 255) ? out : null;
  }
  return null;
}

/** Follows `var(--token)` references through `tokens` until a literal colour is reached. */
export function resolveColor(value: string | undefined, tokens: TokenMap, depth = 0): Rgb | null {
  if (!value || depth > 12) return null;
  const ref = /^var\(\s*(--[a-z0-9-]+)\s*\)$/i.exec(value.trim());
  if (ref) return resolveColor(tokens[ref[1]], tokens, depth + 1);
  return parseColor(value);
}

export function relativeLuminance([r, g, b]: Rgb): number {
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

export function contrastRatio(a: Rgb, b: Rgb): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** [foreground token, background token, minimum ratio]. 4.5 = AA text, 3 = AA for UI parts. */
export const SEASON_CONTRAST_PAIRS: ReadonlyArray<readonly [string, string, number]> = [
  // Body text on every ground a season may change
  ["--fg", "--bg", 4.5],
  ["--fg", "--surface", 4.5],
  ["--fg", "--surface-muted", 4.5],
  ["--fg", "--surface-raised", 4.5],
  ["--fg", "--surface-sunken", 4.5],
  ["--fg", "--brand-subtle", 4.5],
  ["--fg-muted", "--bg", 4.5],
  ["--fg-muted", "--surface", 4.5],
  ["--fg-muted", "--surface-muted", 4.5],
  ["--fg-subtle", "--bg", 4.5],
  ["--fg-subtle", "--surface", 4.5],
  // Action colour
  ["--brand-fg", "--brand", 4.5],
  ["--brand-fg", "--brand-hover", 4.5],
  ["--brand-text", "--bg", 4.5],
  ["--brand-text", "--surface", 4.5],
  ["--brand-text", "--surface-muted", 4.5],
  ["--brand-text", "--brand-subtle", 4.5],
  ["--ring", "--bg", 3],
  ["--ring", "--surface", 3],
  // Stickers and polls
  ["--sticker-fg", "--sticker-bg", 4.5],
  ["--sticker-header-fg", "--sticker-header", 4.5],
  ["--fg", "--poll-track", 4.5],
  ["--fg", "--poll-fill", 4.5],
  ["--fg", "--poll-fill-chosen", 4.5],
  // Season-only tokens
  ["--season-accent-fg", "--season-accent", 4.5],
  ["--season-accent-text", "--bg", 4.5],
  ["--season-accent-text", "--surface", 4.5],
  ["--season-field-fg", "--season-field", 4.5],
  ["--season-field-muted", "--season-field", 4.5],
  ["--season-glow", "--season-field", 4.5],
];

export interface ContrastFailure {
  fg: string;
  bg: string;
  ratio: number | null;
  min: number;
}

/** Checks every pair against `base` tokens with `overrides` applied. Empty array = pass. */
export function checkThemeContrast(base: TokenMap, overrides: TokenMap = {}): ContrastFailure[] {
  const tokens = { ...base, ...overrides };
  const failures: ContrastFailure[] = [];
  for (const [fg, bg, min] of SEASON_CONTRAST_PAIRS) {
    const a = resolveColor(tokens[fg], tokens);
    const b = resolveColor(tokens[bg], tokens);
    const ratio = a && b ? contrastRatio(a, b) : null;
    if (ratio === null || ratio < min) failures.push({ fg, bg, ratio: ratio && Math.round(ratio * 100) / 100, min });
  }
  return failures;
}

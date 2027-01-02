export type ReviewShortcut = "next" | "previous" | "publish" | "hide";

const KEYS: Record<string, ReviewShortcut> = {
  j: "next",
  arrowdown: "next",
  k: "previous",
  arrowup: "previous",
  a: "publish",
  r: "hide",
};

/** The queue action for a key press. Browser shortcuts such as Ctrl+R and held-down keys do nothing. */
export function reviewShortcut(
  e: Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "altKey" | "repeat">
): ReviewShortcut | null {
  if (e.ctrlKey || e.metaKey || e.altKey) return null;
  const action = KEYS[e.key.toLowerCase()] ?? null;
  if (e.repeat && (action === "publish" || action === "hide")) return null;
  return action;
}

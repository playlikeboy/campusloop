/**
 * For the few pages and mails that are written as text and not with React, which does this
 * by itself: whatever a member typed goes through here first.
 */

const SIGNS: Readonly<Record<string, string>> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

/** Text that shows up as text, inside an element or a quoted attribute. */
export function escapeHtml(value: unknown): string {
  return value === null || value === undefined
    ? ""
    : String(value).replace(/[&<>"']/g, (sign) => SIGNS[sign]);
}

/** A web address to link to, or null: "javascript:" and the like are addresses too. */
export function webAddress(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
  } catch {
    return null;
  }
}

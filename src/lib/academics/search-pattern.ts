/**
 * Escapes LIKE / ILIKE metacharacters so a search for "100%" or "CS_101"
 * matches those characters literally instead of acting as wildcards.
 * Postgres's default LIKE escape character is the backslash.
 */
export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

/** `%term%` with the term escaped: a "contains" pattern for ILIKE. */
export function containsPattern(value: string): string {
  return `%${escapeLike(value)}%`;
}

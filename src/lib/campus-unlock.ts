/**
 * When a college gets its campus features (the campus board and stories) back
 * in the menus. Empty rooms put people off, so they wait for enough people.
 */

/** Members seen in this window count as active. */
export const CAMPUS_ACTIVE_DAYS = 7;
/** Active members a closed campus needs to open. */
export const CAMPUS_OPEN_AT = 10;
/** An open campus closes below this. The gap keeps the menu from changing every time one person has a quiet week. */
export const CAMPUS_CLOSE_BELOW = 7;

/** The campus features' next state, from the active members and the current state. */
export function isCampusOpen(activeMembers: number, wasOpen: boolean): boolean {
  return activeMembers >= (wasOpen ? CAMPUS_CLOSE_BELOW : CAMPUS_OPEN_AT);
}

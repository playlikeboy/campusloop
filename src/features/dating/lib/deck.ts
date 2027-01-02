/** People still to show: the list from the server minus everyone swiped since it loaded. */
export function unseenCandidates<T extends { id: string }>(candidates: T[], swipedIds: ReadonlySet<string>): T[] {
  return candidates.filter((c) => !swipedIds.has(c.id));
}

export function withId(ids: ReadonlySet<string>, id: string): ReadonlySet<string> {
  return new Set([...ids, id]);
}

export function withoutId(ids: ReadonlySet<string>, id: string): ReadonlySet<string> {
  return new Set([...ids].filter((other) => other !== id));
}

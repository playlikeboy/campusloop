/** Whole percent of a course done. 100 only when every lecture is done: 199 of 200 is 99. */
export function progressPercent(done: number, total: number): number {
  if (total <= 0) return 0;
  return done >= total ? 100 : Math.min(99, Math.round((done / total) * 100));
}

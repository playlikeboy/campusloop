/**
 * Attendance in whole numbers. The usual formulas with a target t between 0 and 1 are
 *
 *   needed   = ceil((t * held - attended) / (1 - t))
 *   can skip = floor((attended - t * held) / t)
 *
 * Here t is a whole percentage and both sides are multiplied by 100, because 0.8 * 35 and
 * the like are not exact in floating point and would be wrong by a whole class.
 */

export const DEFAULT_TARGET = 75;

export interface AttendanceNumbers {
  held: number;
  attended: number;
  /** Whole percentage from 1 to 100. */
  target: number;
}

export type Attendance =
  /** Under the target: this many classes in a row reach it. */
  | { kind: "attend"; percent: number; classes: number; percentAfter: number }
  /** At or over the target: this many classes in a row can be missed. */
  | { kind: "skip"; percent: number; classes: number; percentAfter: number }
  /** The target is 100 and a class was missed, so no number of classes reaches it. */
  | { kind: "impossible"; percent: number };

/** One decimal, rounded down, so that 74.96 never reads as 75. */
export function attendancePercent(attended: number, held: number): number {
  return Math.floor((attended * 1000) / held) / 10;
}

export function attendance({ held, attended, target }: AttendanceNumbers): Attendance {
  const percent = attendancePercent(attended, held);
  const surplus = 100 * attended - target * held;
  if (surplus >= 0) {
    const classes = Math.floor(surplus / target);
    return { kind: "skip", percent, classes, percentAfter: attendancePercent(attended, held + classes) };
  }
  if (target === 100) return { kind: "impossible", percent };
  const classes = Math.ceil(-surplus / (100 - target));
  return { kind: "attend", percent, classes, percentAfter: attendancePercent(attended + classes, held + classes) };
}

export type AttendanceField = "held" | "attended" | "target";

export type AttendanceForm =
  | { ok: true; numbers: AttendanceNumbers }
  /** `errors` is empty while a field is still empty: that is not a mistake. */
  | { ok: false; errors: Partial<Record<AttendanceField, string>> };

const WHOLE = /^\d{1,4}$/;

/** Reads what somebody typed. */
export function readAttendanceForm(text: Record<AttendanceField, string>): AttendanceForm {
  const clean = { held: text.held.trim(), attended: text.attended.trim(), target: text.target.trim() };
  const errors: Partial<Record<AttendanceField, string>> = {};
  for (const field of ["held", "attended", "target"] as const) {
    if (clean[field] && !WHOLE.test(clean[field])) errors[field] = "Use a whole number.";
  }
  const [held, attended, target] = [Number(clean.held), Number(clean.attended), Number(clean.target)];
  if (clean.held && !errors.held && held === 0) errors.held = "At least one class.";
  if (clean.target && !errors.target && (target < 1 || target > 100)) errors.target = "From 1 to 100.";
  if (clean.held && clean.attended && !errors.held && !errors.attended && attended > held) {
    errors.attended = "More than the classes held.";
  }
  const complete = clean.held && clean.attended && clean.target;
  if (!complete || Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, numbers: { held, attended, target } };
}

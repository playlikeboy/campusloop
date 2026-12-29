import { istDayStart, istInfo } from "./ist";

/**
 * "When do you study next?": the member picks a day after a finished lecture and
 * gets one reminder then. The choice is a nudge_sends row with status SCHEDULED
 * whose local_date and send_hour hold the due time (see study-plan-server.ts).
 * The player loads this file, so it must not import the templates or the engine.
 */

/** Days from now a member can pick. */
export const STUDY_PLAN_DAYS = [1, 2, 7] as const;
export type StudyPlanDays = (typeof STUDY_PLAN_DAYS)[number];

export function isStudyPlanDays(value: unknown): value is StudyPlanDays {
  return STUDY_PLAN_DAYS.some((d) => d === value);
}

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
/** IST hours a reminder may be due, well outside the default quiet hours. */
const FIRST_HOUR = 9;
const LAST_HOUR = 21;
/** Finishing a lecture before this hour still belongs to the evening before. */
const NIGHT_ENDS = 5;

export interface StudyPlanTime {
  /** YYYY-MM-DD in Asia/Kolkata. */
  localDate: string;
  hour: number;
  at: Date;
}

/** The same hour as now on the chosen day, moved into the hours we send in. */
export function studyPlanTime(now: Date, days: StudyPlanDays): StudyPlanTime {
  const target = new Date(now.getTime() + days * DAY_MS);
  const hour = istInfo(target).hour;
  const lateNight = hour < NIGHT_ENDS;
  const day = lateNight ? new Date(target.getTime() - DAY_MS) : target;
  const dueHour = lateNight ? LAST_HOUR : Math.min(LAST_HOUR, Math.max(FIRST_HOUR, hour));
  return {
    localDate: istInfo(day).date,
    hour: dueHour,
    at: new Date(istDayStart(day).getTime() + dueHour * HOUR_MS),
  };
}

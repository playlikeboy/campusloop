import type { NudgeTemplate } from "./templates";

/**
 * Reminders for members who stopped in the middle of a course, about 3, 7 and
 * 14 days after their last lecture. Each names the next lecture and opens it.
 * They run even while the main autopilot is off (ALWAYS_ON_TEMPLATE_KEYS in
 * ./templates.ts). The weekly email cap still applies, so nobody gets two in a
 * week, and the last one says it is the last one.
 *
 * `course_idle_days` counts from the latest activity in any course, so someone
 * who moved on to another course is not reminded about the old one.
 */

/** Whole days since the last course activity: [from, to). */
export const COURSE_BACK_DAYS = { first: [3, 7], second: [7, 14], last: [14, 28] } as const;

const WINDOW: [number, number] = [10 * 60, 21 * 60];

export const COURSE_BACK_TEMPLATES: NudgeTemplate[] = [
  {
    key: "course_back_3",
    name: "Course: 3 days quiet",
    trigger: "course",
    description: "No lecture for 3 to 6 days in an unfinished course. Names the next lecture and opens it.",
    priority: 54,
    url: "/courses/my",
    condition: "course_idle",
    missedYou: false,
    window: WINDOW,
    requires: ["lecture_num", "course_idle_days"],
    minCounts: { course_idle_days: COURSE_BACK_DAYS.first[0] },
    maxCounts: { course_idle_days: COURSE_BACK_DAYS.first[1] },
    variants: [
      { id: "a", title: "Lecture {{lecture_num}} of {{course}}", body: "It opens right where you stopped." },
      { id: "b", title: "{{lecture_min}} minutes of {{course}}?", body: "Lecture {{lecture_num}} is next. Your place is saved." },
    ],
    email: {
      subject: "Next in {{course}}: lecture {{lecture_num}}",
      preheader: "It opens right where you stopped.",
      heading: "Lecture {{lecture_num}} is next",
      body: "Hey {{first_name|there}},\n\nYou stopped {{course}} just before this one:\n\n**{{lecture_title}}**\n\nOne lecture today is enough to keep going.",
      buttonLabel: "Watch lecture",
    },
  },
  {
    key: "course_back_7",
    name: "Course: a week quiet",
    trigger: "course",
    description: "No lecture for 7 to 13 days in an unfinished course. Suggests picking one fixed time.",
    priority: 53,
    url: "/courses/my",
    condition: "course_idle",
    missedYou: false,
    window: WINDOW,
    requires: ["lecture_num", "course_idle_days"],
    minCounts: { course_idle_days: COURSE_BACK_DAYS.second[0] },
    maxCounts: { course_idle_days: COURSE_BACK_DAYS.second[1] },
    variants: [
      { id: "a", title: "Pick a time for {{course}}", body: "Lecture {{lecture_num}} is saved. Tonight after dinner?" },
      { id: "b", title: "A week off is fine", body: "Lecture {{lecture_num}} of {{course}} is still where you left it." },
    ],
    email: {
      subject: "Pick a time for {{course}}",
      preheader: "Lecture {{lecture_num}} is saved for you.",
      heading: "One slot this week",
      body: "Hey {{first_name|there}},\n\nIt has been a week since your last lecture of {{course}}. Weeks like that happen.\n\nPick one slot you can keep, even 20 minutes after dinner, and start with lecture {{lecture_num}}: **{{lecture_title}}**.",
      buttonLabel: "Watch lecture",
    },
  },
  {
    key: "course_back_14",
    name: "Course: two weeks quiet (last one)",
    trigger: "course",
    description: "No lecture for 14 to 27 days in an unfinished course. The last reminder; offers other courses.",
    priority: 52,
    url: "/courses/my",
    condition: "course_idle",
    missedYou: false,
    window: WINDOW,
    requires: ["lecture_num", "course_idle_days"],
    minCounts: { course_idle_days: COURSE_BACK_DAYS.last[0] },
    maxCounts: { course_idle_days: COURSE_BACK_DAYS.last[1] },
    variants: [
      { id: "a", title: "Keep {{course}}, or try another?", body: "Lecture {{lecture_num}} is saved. This is our last reminder about it." },
      { id: "b", title: "Last reminder about {{course}}", body: "Lecture {{lecture_num}} stays saved for whenever you're ready." },
    ],
    email: {
      subject: "Keep {{course}}, or try another?",
      preheader: "This is our last reminder about it.",
      heading: "Still want to finish it?",
      body: "Hey {{first_name|there}},\n\nIt has been two weeks since your last lecture of {{course}}. If you want to go on, lecture {{lecture_num}} is saved: **{{lecture_title}}**.\n\nIf it wasn't the right course, [look at the others](/courses).\n\nThis is our last reminder about this one.",
      buttonLabel: "Watch lecture",
    },
  },
];

export const COURSE_BACK_TEMPLATE_KEYS: readonly string[] = COURSE_BACK_TEMPLATES.map((t) => t.key);

/** The reminder a member asked for after a finished lecture. See ./study-plan.ts. */
export const STUDY_PLAN_KEY = "study_plan";

export const STUDY_PLAN_TEMPLATE: NudgeTemplate = {
  key: STUDY_PLAN_KEY,
  name: "Course: the time they picked",
  trigger: "course",
  description: "Sent only to members who chose a day under \"When do you study next?\". They asked for it, so the weekly cap does not hold it back.",
  priority: 55,
  url: "/courses/my",
  condition: "none",
  missedYou: false,
  requested: true,
  window: [9 * 60, 22 * 60],
  requires: ["lecture_num"],
  variants: [
    { id: "a", title: "Time for {{course}}", body: "Lecture {{lecture_num}} is ready, as you planned." },
    { id: "b", title: "You picked this time", body: "Lecture {{lecture_num}} of {{course}} opens where you stopped." },
  ],
  email: {
    subject: "You planned this: {{course}}, lecture {{lecture_num}}",
    preheader: "It opens right where you stopped.",
    heading: "Lecture {{lecture_num}} is ready",
    body: "Hey {{first_name|there}},\n\nYou asked us to remind you about {{course}} today. Next is:\n\n**{{lecture_title}}**\n\nWhen you finish it, you can pick the next day.",
    buttonLabel: "Watch lecture",
  },
};

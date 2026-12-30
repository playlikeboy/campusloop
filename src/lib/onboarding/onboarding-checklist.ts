/**
 * First-session "Get started" checklist. Pure rules shared by the API route,
 * the card and the tests. Each step's done state comes from real data
 * (enrollments, follows, comments, posts, push devices, invites); only
 * `dismissed`, `completedAt` and `invitedAt` (the member sent their invite
 * link from the "Invite your class" sheet) are stored, in
 * user_profiles.onboarding_checklist.
 */

export const CHECKLIST_WINDOW_DAYS = 14;
export const CHECKLIST_POINTS = 25;
export const FOLLOWS_GOAL = 3;

export type ChecklistStepId = "lecture" | "follow" | "sayHi" | "post" | "invite" | "notifications";

export interface ChecklistFacts {
  /** Lectures started (progress rows) or courses with a last lecture. */
  lecturesStarted: number;
  follows: number;
  /** Comments on @campusloop #NewOnCampusLoop welcome posts. */
  welcomeComments: number;
  posts: number;
  /** Web push subscriptions plus Android device tokens. */
  pushDevices: number;
  /** Friends credited as joining with the member's invite link. */
  invites?: number;
}

export interface StoredChecklist {
  dismissed?: boolean;
  completedAt?: string | null;
  /** When the member first sent their invite link from the "Invite your class" sheet. */
  invitedAt?: string | null;
}

export interface ChecklistStep {
  id: ChecklistStepId;
  label: string;
  href: string;
  done: boolean;
  /** Short progress note, e.g. "1 of 3". */
  progress?: string;
}

export interface ChecklistState {
  show: boolean;
  steps: ChecklistStep[];
  doneCount: number;
  allDone: boolean;
  /** A new member finished every step and never got the points: give them once now. */
  shouldAward: boolean;
}

export const CHECKLIST_STEPS: { id: ChecklistStepId; label: string; href: string }[] = [
  { id: "lecture", label: "Start a lecture", href: "/courses" },
  { id: "follow", label: "Follow 3 people", href: "/explore" },
  { id: "sayHi", label: "Say hi to someone new", href: "/hashtag/NewOnCampusLoop" },
  { id: "post", label: "Post anything (yes, anything)", href: "/post/new" },
  { id: "invite", label: "Invite your class", href: "/invites" },
  { id: "notifications", label: "Turn on notifications", href: "/settings" },
];

export function parseStoredChecklist(value: unknown): StoredChecklist {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const v = value as Record<string, unknown>;
  return {
    dismissed: v.dismissed === true,
    completedAt: typeof v.completedAt === "string" ? v.completedAt : null,
    ...(typeof v.invitedAt === "string" ? { invitedAt: v.invitedAt } : {}),
  };
}

export function deriveChecklist({
  facts,
  stored,
  joinedAt,
  now = new Date(),
}: {
  facts: ChecklistFacts;
  stored: StoredChecklist;
  joinedAt: Date | string | null;
  now?: Date;
}): ChecklistState {
  const done: Record<ChecklistStepId, boolean> = {
    lecture: facts.lecturesStarted > 0,
    follow: facts.follows >= FOLLOWS_GOAL,
    sayHi: facts.welcomeComments > 0,
    post: facts.posts > 0,
    invite: Boolean(stored.invitedAt) || (facts.invites ?? 0) > 0,
    notifications: facts.pushDevices > 0,
  };
  const steps: ChecklistStep[] = CHECKLIST_STEPS.map((s) => ({
    ...s,
    done: done[s.id],
    ...(s.id === "follow" && !done.follow ? { progress: `${Math.min(facts.follows, FOLLOWS_GOAL)} of ${FOLLOWS_GOAL}` } : {}),
  }));
  const doneCount = steps.filter((s) => s.done).length;
  const allDone = doneCount === steps.length;

  const joined = joinedAt ? new Date(joinedAt).getTime() : Number.NaN;
  const isNew = Number.isFinite(joined) && now.getTime() - joined < CHECKLIST_WINDOW_DAYS * 86_400_000;

  return {
    show: isNew && !stored.dismissed && !allDone,
    steps,
    doneCount,
    allDone,
    shouldAward: isNew && allDone && !stored.completedAt,
  };
}

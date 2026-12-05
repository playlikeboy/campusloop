import { LP_ACTION_REWARDS } from "@/constants/gamification";

/** Loop Points for sharing notes or PYQs. Database-free, so client components can show it. */
export const ACADEMIC_UPLOAD_REWARD = LP_ACTION_REWARDS.UPLOAD_ACADEMIC_NOTE;
/** Only this many uploads in any 24 hours earn Loop Points; the rest are still published. */
export const ACADEMIC_UPLOAD_DAILY_REWARD_CAP = 5;

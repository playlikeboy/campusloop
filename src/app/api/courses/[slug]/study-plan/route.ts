import { NextResponse } from "next/server";
import { getDb } from "@/server/db";
import { findPublishedCourse, requireProfile } from "@/server/courses/server";
import { isStudyPlanDays } from "@/lib/nudges/study-plan";
import { scheduleStudyReminder } from "@/server/nudges/study-plan-server";

export const dynamic = "force-dynamic";

/** "When do you study next?" Body: { days: 1 | 2 | 7 }. Books one reminder; a new choice replaces the old one. */
export async function POST(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const auth = await requireProfile();
  if (auth.error) return auth.error;
  const course = await findPublishedCourse((await params).slug);
  if (!course) return NextResponse.json({ error: "Course not found" }, { status: 404 });
  const body = (await req.json().catch(() => null)) as { days?: unknown } | null;
  if (!isStudyPlanDays(body?.days)) return NextResponse.json({ error: "Pick one of the days" }, { status: 400 });
  try {
    const plan = await scheduleStudyReminder(getDb(), auth.profile.id, body.days);
    if (!plan.ok) {
      return NextResponse.json(
        { error: "Reminders are off for your account, so we can't send one. Your place is saved." },
        { status: 409 }
      );
    }
    return NextResponse.json({ at: plan.at.toISOString(), channel: plan.channel }, { status: 201 });
  } catch (error) {
    console.error("POST /api/courses/[slug]/study-plan failed:", error);
    return NextResponse.json({ error: "Couldn't save the reminder. Try again." }, { status: 500 });
  }
}

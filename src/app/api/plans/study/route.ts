import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/server/db";
import { academicResources, courseLectures, courses } from "@/server/db/schema";
import { askLoopy } from "@/server/ai-buddy/ask";
import { istDayKey } from "@/server/plans/period";
import { aiStudyDailyCap } from "@/server/plans/perks";
import { claimPerkUse, countPerkUses, releasePerkUse } from "@/server/plans/server";
import {
  buildStudyText,
  isStudyKind,
  isStudySource,
  MIN_STUDY_TEXT,
  STUDY_MAX_CHARS,
  type StudySource,
  studySystemPrompt,
} from "@/lib/plans/study";
import { requireProfile } from "@/server/auth/require-profile";

export const dynamic = "force-dynamic";

async function loadText(source: StudySource, id: string): Promise<string | null> {
  const db = getDb();
  if (source === "lecture") {
    const [row] = await db
      .select({
        title: courseLectures.title,
        body: courseLectures.body,
        courseTitle: courses.title,
        status: courses.status,
      })
      .from(courseLectures)
      .innerJoin(courses, eq(courses.id, courseLectures.courseId))
      .where(eq(courseLectures.id, id))
      .limit(1);
    if (!row || row.status !== "PUBLISHED") return null;
    return buildStudyText([`Course: ${row.courseTitle}`, `Lecture: ${row.title}`, row.body]);
  }
  const row = await db.query.academicResources.findFirst({
    where: eq(academicResources.id, id),
    columns: { title: true, description: true, subjectName: true, moduleOrChapter: true },
  });
  if (!row) return null;
  // Notes are files; only the uploader's description is text we can read.
  if (!row.description || row.description.trim().length < MIN_STUDY_TEXT) return "";
  return buildStudyText([`Subject: ${row.subjectName}`, row.moduleOrChapter, `Title: ${row.title}`, row.description]);
}

/**
 * Pro AI study tools. Body: { kind: "summary"|"quiz", source: "lecture"|"note", id }.
 * Capped per IST day (AI_STUDY_DAILY); a failed model call gives the use back.
 */
export async function POST(req: Request) {
  const auth = await requireProfile({ profileStatus: 403 });
  if (!auth.ok) return auth.response;
  const { profile } = auth;

  const cap = aiStudyDailyCap(profile);
  if (cap <= 0) {
    return NextResponse.json({ error: "AI study tools come with Pro.", code: "PRO_ONLY" }, { status: 403 });
  }

  const body = (await req.json().catch(() => null)) as { kind?: unknown; source?: unknown; id?: unknown } | null;
  const id = typeof body?.id === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(body.id) ? body.id : null;
  if (!isStudyKind(body?.kind) || !isStudySource(body?.source) || !id) {
    return NextResponse.json({ error: "Bad request." }, { status: 400 });
  }
  const kind = body.kind;

  const text = await loadText(body.source, id);
  if (text === null) return NextResponse.json({ error: "Not found." }, { status: 404 });
  if (text.length < MIN_STUDY_TEXT) {
    return NextResponse.json({ error: "this one has no text to read yet." }, { status: 400 });
  }

  const day = istDayKey();
  const used = await countPerkUses(profile.id, "ai_study", day);
  if (used >= cap) {
    return NextResponse.json(
      { error: `that's all ${cap} study runs for today. back tomorrow.`, code: "DAILY_CAP" },
      { status: 429 }
    );
  }
  const ref = crypto.randomUUID();
  await claimPerkUse(profile.id, "ai_study", day, ref);

  try {
    const outcome = await askLoopy({
      mode: "chat_reply",
      context: { features: [] },
      text,
      system: studySystemPrompt(kind),
      maxChars: STUDY_MAX_CHARS,
    });
    if (!outcome.ok || outcome.skip || !outcome.reply) {
      await releasePerkUse(profile.id, "ai_study", day, ref);
      return NextResponse.json({ error: "Loopy couldn't do that right now. Try again in a bit." }, { status: 503 });
    }
    return NextResponse.json({ kind, text: outcome.reply, remaining: Math.max(0, cap - used - 1) });
  } catch (error) {
    await releasePerkUse(profile.id, "ai_study", day, ref).catch(() => {});
    console.error("POST /api/plans/study failed:", error);
    return NextResponse.json({ error: "Loopy couldn't do that right now. Try again in a bit." }, { status: 500 });
  }
}

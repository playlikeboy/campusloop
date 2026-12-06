/** Pure prompt + text helpers for the Pro AI study tools (summarise, quiz me). */

export type StudyKind = "summary" | "quiz";
export type StudySource = "lecture" | "note";

/** Below this much source text the model would be guessing, so we refuse. */
export const MIN_STUDY_TEXT = 120;
/** askBuddy keeps the first 2000 characters of the user message. */
export const MAX_STUDY_TEXT = 1950;
export const STUDY_MAX_CHARS = 2000;

export function isStudyKind(v: unknown): v is StudyKind {
  return v === "summary" || v === "quiz";
}
export function isStudySource(v: unknown): v is StudySource {
  return v === "lecture" || v === "note";
}

/** Joins the parts that exist, strips markdown images/links noise, and caps the length. */
export function buildStudyText(parts: Array<string | null | undefined>): string {
  return parts
    .map((p) => (p ?? "").trim())
    .filter(Boolean)
    .join("\n\n")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/\n{3,}/g, "\n\n")
    .slice(0, MAX_STUDY_TEXT)
    .trim();
}

export function studySystemPrompt(kind: StudyKind): string {
  const task =
    kind === "summary"
      ? "Summarise the study material in 5 to 8 short bullet points, each starting with '- '. Keep the key terms, definitions and formulas. End with one line starting 'Remember:' giving the single most important idea."
      : "Write 5 multiple-choice questions that test the study material. Number them 1 to 5. Give each 4 options labelled A) to D) on separate lines, then a line 'Answer: <letter>' with a one-sentence reason.";
  return [
    "You are Loopy, CampusLoop's study helper for college students.",
    "Use only the study material the user gives you. If it is too thin to work from, say so in one sentence.",
    task,
    "Plain text only: no markdown headings, no links, no emoji. Keep the whole reply under 1800 characters.",
    'Reply with JSON only, exactly: {"reply": "<your text, newlines as \\n>", "skip": false, "flag": null}',
  ].join("\n");
}

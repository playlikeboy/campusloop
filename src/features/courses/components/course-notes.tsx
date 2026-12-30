import { FileText } from "lucide-react";
import Link from "next/link";
import type { TopicNotes } from "@/server/courses/course-notes";

const TYPE_LABEL: Record<string, string> = {
  NOTES: "Notes",
  PYQ: "Past paper",
  LAB_MANUAL: "Lab manual",
  CHEAT_SHEET: "Cheat sheet",
  BOOK: "Book",
  PPT: "Slides",
  MODULE: "Module",
};

/** Study material on CampusLoop about the subject of this course. */
export function CourseNotes({ topic, notes }: TopicNotes) {
  const onlyPapers = notes.every((n) => n.resourceType === "PYQ");
  return (
    <section aria-labelledby="course-notes" className="board-sheet p-4 sm:p-5">
      <h2 id="course-notes" className="text-lg text-fg">
        {onlyPapers ? "Past papers for this topic" : "Notes for this topic"}
      </h2>
      <ul className="mt-1 divide-y divide-border">
        {notes.map((n) => (
          <li key={n.id}>
            <Link
              href={`/academics/study-material/${n.id}`}
              prefetch={false}
              className="flex min-h-12 items-center gap-3 rounded-sm py-2 text-sm text-fg hover:text-brand-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <FileText className="size-4 shrink-0 text-brand-text" aria-hidden />
              <span className="line-clamp-2 min-w-0 flex-1 font-medium">{n.title}</span>
              <span className="shrink-0 text-xs text-fg-muted">{TYPE_LABEL[n.resourceType] ?? "Study material"}</span>
            </Link>
          </li>
        ))}
      </ul>
      <Link
        href={`/academics/study-material/search?q=${encodeURIComponent(topic)}`}
        prefetch={false}
        className="mt-1 inline-flex min-h-11 items-center text-sm font-semibold text-brand-text hover:underline"
      >
        More on {topic}
      </Link>
    </section>
  );
}

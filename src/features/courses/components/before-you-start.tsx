import { ChevronDown } from "lucide-react";
import type { CourseFact } from "@/server/courses/course-facts";

/** What a student asks before starting. Plain <details>, so the answers are in the HTML and open without scripts. */
export function BeforeYouStart({ facts }: { facts: CourseFact[] }) {
  return (
    <section aria-labelledby="before-you-start" className="board-sheet p-4 sm:p-5">
      <h2 id="before-you-start" className="text-lg text-fg">
        Before you start
      </h2>
      <div className="mt-1 divide-y divide-border">
        {facts.map(({ question, answer }) => (
          <details key={question} className="group">
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-sm py-2 text-sm font-semibold text-fg outline-none hover:text-brand-text focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
              {question}
              <ChevronDown aria-hidden className="size-4 shrink-0 text-fg-muted transition-ui group-open:rotate-180" />
            </summary>
            <p className="max-w-prose pb-3 text-sm leading-relaxed text-fg-muted">{answer}</p>
          </details>
        ))}
      </div>
    </section>
  );
}

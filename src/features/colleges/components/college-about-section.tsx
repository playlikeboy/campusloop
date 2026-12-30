import Link from "next/link";
import { LocalDate } from "@/ui/local-date";
import { type CollegeFactsInput, collegeFacts, collegeFaqs, collegeShortName, collegeSummary } from "@/features/colleges/lib/college-facts";
import { stripEmptyParens } from "@/lib/academics/display";

interface NearbyLink {
  id: string;
  name: string;
  slug: string;
}

interface EventLink {
  id: string;
  slug: string | null;
  title: string;
  startDate: Date | string;
}

interface NoteLink {
  id: string;
  title: string;
  subjectName?: string | null;
}

interface CollegeAboutSectionProps {
  facts: CollegeFactsInput;
  description?: string | null;
  state?: string | null;
  nearby: NearbyLink[];
  /** Public events hosted at this college, newest first. */
  events?: EventLink[];
  /** Top study material from this college. */
  notes?: NoteLink[];
}

const linkRow =
  "block px-4 py-3 text-sm transition-ui outline-none hover:bg-surface-muted focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring";

/**
 * Always-rendered facts, description, FAQ and nearby colleges for a college
 * page. A server component, so the text is in the HTML whichever tab is open.
 */
export function CollegeAboutSection({
  facts,
  description,
  state,
  nearby,
  events = [],
  notes = [],
}: CollegeAboutSectionProps) {
  const short = collegeShortName(facts.name);
  const rows = collegeFacts(facts);
  const faqs = collegeFaqs(facts);

  return (
    <div className="space-y-6 pt-6">
      <section aria-labelledby="about-college" className="space-y-3">
        <h2 id="about-college" className="px-4 text-xl font-bold text-fg sm:px-1">
          About {short}
        </h2>
        <p className="max-w-prose px-4 text-sm leading-relaxed text-fg-muted sm:px-1">
          {description?.trim() || collegeSummary(facts)}
        </p>
        {rows.length > 0 && (
          <dl className="grid grid-cols-1 gap-x-6 board-sheet px-4 sm:grid-cols-2">
            {rows.map((row) => (
              <div key={row.label} className="flex justify-between gap-4 border-b border-border py-2.5 last:border-b-0">
                <dt className="shrink-0 text-sm text-fg-muted">{row.label}</dt>
                <dd className="min-w-0 text-right text-sm font-semibold break-words text-fg">{row.value}</dd>
              </div>
            ))}
          </dl>
        )}
      </section>

      <section aria-labelledby="college-faq" className="space-y-3">
        <h2 id="college-faq" className="px-4 text-xl font-bold text-fg sm:px-1">
          Questions about {short} on CampusLoop
        </h2>
        <div className="divide-y divide-border board-sheet">
          {faqs.map((faq) => (
            <details key={faq.q} className="group px-4 py-3">
              <summary className="cursor-pointer list-none text-sm font-semibold text-fg marker:hidden">
                {faq.q}
              </summary>
              <p className="mt-2 max-w-prose text-sm leading-relaxed text-fg-muted">{faq.a}</p>
            </details>
          ))}
        </div>
      </section>

      {events.length > 0 && (
        <nav aria-label={`Events at ${short}`} className="space-y-3">
          <h2 className="px-4 text-xl font-bold text-fg sm:px-1">Events at {short}</h2>
          <ul className="divide-y divide-border overflow-clip board-sheet">
            {events.map((ev) => (
              <li key={ev.id}>
                <Link href={`/e/${ev.slug || ev.id}`} className={linkRow}>
                  <span className="block truncate font-semibold text-fg">{ev.title}</span>
                  <span className="block text-fg-muted tabular-nums">
                    <LocalDate value={ev.startDate} year event />
                  </span>
                </Link>
              </li>
            ))}
            <li>
              <Link
                href="/events"
                className={`${linkRow} font-semibold text-brand-text`}
              >
                See all events
              </Link>
            </li>
          </ul>
        </nav>
      )}

      {notes.length > 0 && (
        <nav aria-label={`Notes and PYQs from ${short}`} className="space-y-3">
          <h2 className="px-4 text-xl font-bold text-fg sm:px-1">Notes and PYQs from {short}</h2>
          <ul className="divide-y divide-border overflow-clip board-sheet">
            {notes.map((note) => (
              <li key={note.id}>
                <Link href={`/academics/study-material/${note.id}`} className={linkRow}>
                  <span className="block truncate font-semibold text-fg">{note.title}</span>
                  {note.subjectName && <span className="block truncate text-fg-muted">{stripEmptyParens(note.subjectName)}</span>}
                </Link>
              </li>
            ))}
            <li>
              <Link
                href="/academics"
                className={`${linkRow} font-semibold text-brand-text`}
              >
                Browse all study material
              </Link>
            </li>
          </ul>
        </nav>
      )}

      {nearby.length > 0 && (
        <nav aria-label={`More colleges in ${state ?? "this state"}`} className="space-y-3">
          <h2 className="px-4 text-xl font-bold text-fg sm:px-1">More colleges in {state ?? "this state"}</h2>
          <ul className="divide-y divide-border overflow-clip board-sheet">
            {nearby.map((c) => (
              <li key={c.id}>
                <Link
                  href={`/college/${c.slug || c.id}`}
                  className={`${linkRow} truncate font-semibold text-fg`}
                >
                  {c.name}
                </Link>
              </li>
            ))}
            <li>
              <Link
                href="/colleges"
                className={`${linkRow} font-semibold text-brand-text`}
              >
                See all colleges
              </Link>
            </li>
          </ul>
        </nav>
      )}
    </div>
  );
}

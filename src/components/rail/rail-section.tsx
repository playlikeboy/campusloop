import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Focus ring for rows and links inside the desktop rail. */
export const RAIL_FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring";

/** One full-width row inside a rail sheet. */
export const RAIL_ROW = cn("flex min-h-11 items-center gap-3 px-4 py-2 transition-ui hover:bg-surface-muted", RAIL_FOCUS);

/** The text link that closes a rail sheet. */
export const RAIL_MORE = cn(
  "flex min-h-11 items-center px-4 text-sm font-semibold text-brand-text underline-offset-4 hover:underline",
  RAIL_FOCUS
);

type RailSectionProps = {
  title: string;
  /** One line under the title. */
  note?: string;
  /** Control at the right end of the title row. */
  action?: ReactNode;
  children: ReactNode;
};

/** One sheet in the desktop rail: a caption title, an optional control, then rows. */
export function RailSection({ title, note, action, children }: RailSectionProps) {
  return (
    <section className="board-sheet overflow-hidden pt-3 pb-1">
      <div className="flex min-h-9 items-center justify-between gap-2 px-4">
        <h2 className="sticker-caption min-w-0 truncate pb-0.5 text-lg text-fg">{title}</h2>
        {action}
      </div>
      {note && <p className="truncate px-4 pb-1 text-sm text-fg-muted">{note}</p>}
      {children}
    </section>
  );
}

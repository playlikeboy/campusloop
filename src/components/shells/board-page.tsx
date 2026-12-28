import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import type * as React from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** The column every app screen sits in: edge to edge sheets on phones, a centred column above that. */
export const BOARD_COLUMN = "board-bleed mx-auto w-full max-sm:-mx-[var(--gutter)] max-sm:w-auto";

/** Side padding for controls and text that sit straight on the board inside `BOARD_COLUMN`. */
export const BOARD_INSET = "px-4 sm:px-1";

interface BoardPageProps {
  title: React.ReactNode;
  description?: React.ReactNode;
  /** Back arrow before the title. The label says where it goes. */
  back?: { href: string; label: string };
  /** Buttons at the end of the title row. */
  actions?: React.ReactNode;
  /** Width override, e.g. `max-w-3xl`. */
  className?: string;
  /** For pages with loose content: everything keeps the side gutter and only sheets reach the screen edge. */
  loose?: boolean;
  children: React.ReactNode;
}

/**
 * One column on the app board: a title row, then sheets. Sheets run edge to edge on
 * phones, so text placed straight on the board needs `BOARD_INSET`.
 */
export function BoardPage({
  title,
  description,
  back,
  actions,
  className,
  loose = false,
  children,
}: BoardPageProps) {
  const inset = back ? "pr-4 pl-1.5 sm:px-0" : "pr-4 pl-4 sm:pr-0 sm:pl-1";
  return (
    <div className={cn(loose ? "board-bleed-out mx-auto w-full" : BOARD_COLUMN, "max-w-2xl pb-28", className)}>
      <header className={cn("flex flex-wrap items-start gap-x-1 gap-y-2 py-3", loose ? back && "max-sm:-ml-2.5" : inset)}>
        {back && (
          <Button asChild variant="ghost" size="icon" aria-label={back.label} className="shrink-0">
            <Link href={back.href}>
              <ArrowLeft aria-hidden="true" />
            </Link>
          </Button>
        )}
        <div className={cn("min-w-0 grow basis-40 space-y-1", back && "pt-1.5")}>
          <h1 className="text-3xl break-words text-fg">{title}</h1>
          {description && <p className="text-sm text-fg-muted">{description}</p>}
        </div>
        {actions && <div className="ml-auto flex shrink-0 items-center gap-2">{actions}</div>}
      </header>
      {children}
    </div>
  );
}

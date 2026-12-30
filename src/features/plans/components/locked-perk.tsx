import { Lock } from "lucide-react";
import Link from "next/link";
import { PERK_COPY, type Perk, PLAN_LABEL, planForPerk } from "@/lib/plans/catalog";
import { cn } from "@/lib/utils";

/**
 * Gentle "this comes with Plus/Pro" card for a locked perk. No countdowns, no
 * guilt copy: what it is, which pass has it, and a link to compare.
 */
export function LockedPerk({ perk, className }: { perk: Perk; className?: string }) {
  const plan = planForPerk(perk);
  const copy = PERK_COPY[perk];
  return (
    <div className={cn("flex items-start gap-3 rounded-lg border border-border bg-surface-muted p-3", className)}>
      <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-surface text-fg-muted">
        <Lock className="size-3.5" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-fg">{copy.title}</p>
        <p className="text-xs text-fg-muted">
          {copy.blurb}. comes with {PLAN_LABEL[plan]}.
        </p>
      </div>
      <Link
        href="/pricing"
        className="shrink-0 self-center rounded-full px-3 py-1.5 text-xs font-semibold text-brand-text hover:bg-brand-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        See {PLAN_LABEL[plan]}
      </Link>
    </div>
  );
}

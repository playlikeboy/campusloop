import { activePlan, type PlanHolder } from "@/lib/plans/catalog";
import { cn } from "@/lib/utils";

/**
 * "Plus" / "Pro" chip next to a member's name. Renders nothing for Free or an
 * expired pass. Never pass an anonymous author: callers only render it where
 * the name itself is shown.
 */
export function PlanFlair({
  holder,
  className,
}: {
  holder: PlanHolder | null | undefined;
  className?: string;
}) {
  const plan = activePlan(holder);
  if (plan === "FREE") return null;
  return (
    <span
      className={cn(
        "inline-flex h-5 shrink-0 items-center rounded-full px-1.5 text-[11px] font-bold uppercase leading-none tracking-wide",
        plan === "PRO" ? "bg-reward-subtle text-reward-text" : "bg-brand-subtle text-brand-text",
        className
      )}
      title={plan === "PRO" ? "CampusLoop Pro member" : "CampusLoop Plus member"}
    >
      {plan === "PRO" ? "Pro" : "Plus"}
    </span>
  );
}

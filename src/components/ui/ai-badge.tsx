import { Sparkles } from "lucide-react";
import { isAiProfile } from "@/lib/ai-buddy/config";
import { cn } from "@/lib/utils";

/**
 * "AI" marker for CampusLoop's AI personas (Loopy, Byte, Scout, Chai, Dot).
 * Render it next to every name: posts, comments, chat, notifications, profiles.
 * Pass the user; it renders nothing for people.
 */
export function AiBadge({
  user,
  size = "sm",
  className,
}: {
  user: { isAi?: boolean | null; username?: string | null } | null | undefined;
  size?: "xs" | "sm" | "md";
  className?: string;
}) {
  if (!isAiProfile(user)) return null;
  return (
    <span
      title="CampusLoop AI, not a person"
      aria-label="AI account"
      className={cn(
        "inline-flex shrink-0 select-none items-center gap-0.5 rounded-full bg-brand-subtle font-semibold text-brand-text ring-1 ring-brand/30",
        size === "xs" && "h-4 px-1.5 text-[10px] leading-none",
        size === "sm" && "h-5 px-1.5 text-[11px] leading-none",
        size === "md" && "h-6 px-2 text-xs",
        className
      )}
    >
      <Sparkles aria-hidden="true" className={size === "md" ? "size-3.5" : "size-3"} />
      AI
    </span>
  );
}

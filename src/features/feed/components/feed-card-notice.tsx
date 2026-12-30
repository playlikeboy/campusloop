import { Globe, Info, type LucideIcon, Megaphone, School, ShieldAlert } from "lucide-react";
import type { BroadcastPriority } from "@/lib/content/post-display";
import { cn } from "@/lib/utils";

interface NoticeStyle {
  label: string;
  icon: LucideIcon;
  /** Field colour of the whole sheet. */
  sheet: string;
  badge: string;
}

/** Official notices get a coloured sheet, so they never read as someone's post. */
export const NOTICE_STYLES: Record<BroadcastPriority, NoticeStyle> = {
  URGENT: {
    label: "Urgent notice",
    icon: ShieldAlert,
    sheet: "bg-danger-subtle",
    badge: "bg-danger text-danger-fg",
  },
  WARNING: {
    label: "Campus advisory",
    icon: Megaphone,
    sheet: "bg-warning-subtle",
    badge: "bg-warning text-warning-fg",
  },
  INFO: { label: "Campus info", icon: Info, sheet: "bg-brand-subtle", badge: "bg-brand text-brand-fg" },
  ANNOUNCEMENT: {
    label: "Official announcement",
    icon: Megaphone,
    sheet: "bg-brand-subtle",
    badge: "bg-brand text-brand-fg",
  },
};

/** What kind of notice this is and who it reaches. */
export function FeedCardNotice({
  priority,
  nationwide,
  collegeName,
}: {
  priority: BroadcastPriority;
  nationwide: boolean;
  collegeName: string;
}) {
  const style = NOTICE_STYLES[priority];
  const Reach = nationwide ? Globe : School;
  return (
    <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <span className={cn("sticker-caption inline-flex items-center gap-1.5 rounded-sm px-2.5 py-1.5 text-sm", style.badge)}>
        <style.icon className="size-4 shrink-0" aria-hidden="true" />
        {style.label}
      </span>
      <span className="inline-flex min-w-0 items-center gap-1.5 text-sm font-medium text-fg-muted">
        <Reach className="size-4 shrink-0" aria-hidden="true" />
        <span className="max-w-48 truncate">{nationwide ? "Sent to every college" : collegeName || "Whole campus"}</span>
      </span>
    </div>
  );
}

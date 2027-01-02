"use client";

import confetti from "canvas-confetti";
import { Cake, MessageCircle, PartyPopper } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Avatar, AvatarFallback, AvatarImage } from "@/ui/avatar";
import { Button } from "@/ui/button";
import { MentionTag } from "@/ui/stickers";
import { haptics } from "@/lib/browser/haptics";
import { cn, initialOf } from "@/lib/utils";

export interface BirthdayStudent {
  id: string;
  username: string;
  displayName: string;
  avatarUrl?: string | null;
  course?: string | null;
  branch?: string | null;
  daysUntil?: number;
  /** 1 to 12. The year is never sent. */
  birthMonth?: number;
  birthDay?: number;
  institution?: { id: string; name: string } | null;
}

interface BirthdayCardProps {
  student: BirthdayStudent;
  isToday?: boolean;
}

const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function birthDate(s: BirthdayStudent): string {
  const month = s.birthMonth ? MONTH_NAMES[s.birthMonth - 1] : undefined;
  return month && s.birthDay ? `${month} ${s.birthDay}` : "";
}

/** One person in the birthdays list. Today's people get a Wish button. */
export function BirthdayCard({ student, isToday = false }: BirthdayCardProps) {
  const router = useRouter();
  const [wished, setWished] = useState(false);
  const date = birthDate(student);
  const college = student.institution?.name.split(",")[0];

  function wish(e: React.MouseEvent<HTMLButtonElement>) {
    haptics.success();
    const rect = e.currentTarget.getBoundingClientRect();
    confetti({
      particleCount: 60,
      spread: 75,
      origin: {
        x: (rect.left + rect.width / 2) / window.innerWidth,
        y: (rect.top + rect.height / 2) / window.innerHeight,
      },
      // ds-allow: canvas-confetti takes hex only; celebratory burst, not UI chrome
      colors: ["#6b3df5", "#ffd43b", "#ff5c93", "#3ddc97"],
    });
    if (!wished) {
      setWished(true);
      // The button sends nothing by itself, so point to the chat where the wish can be written.
      toast.success(`Tell @${student.username} happy birthday`, {
        action: { label: "Message", onClick: () => router.push(`/chat?userId=${student.id}`) },
      });
    }
  }

  return (
    <li
      className={cn(
        "flex items-center gap-2 rounded-lg border border-border p-3 sm:gap-3",
        isToday ? "bg-surface-raised" : "bg-surface"
      )}
    >
      <Link
        href={`/@${student.username}`}
        className="flex min-w-0 flex-1 items-center gap-3 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="relative shrink-0">
          <Avatar className="size-11">
            <AvatarImage src={student.avatarUrl || ""} alt="" />
            <AvatarFallback className="bg-surface-muted text-sm font-semibold">
              {initialOf(student.displayName, "S")}
            </AvatarFallback>
          </Avatar>
          {isToday && (
            <span className="absolute -right-1 -bottom-1 flex size-5 items-center justify-center rounded-full border-2 border-bg bg-surface-muted text-fg">
              <Cake aria-hidden="true" className="size-3" />
            </span>
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 text-sm leading-snug font-semibold break-words text-fg">
            {student.displayName}
          </span>
          <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-fg-muted">
            <MentionTag username={student.username} size="sm" className="min-w-0 shrink" />
            {student.course && <span className="min-w-0 truncate">{student.course}</span>}
          </span>
          {college && <span className="block truncate text-xs text-fg-subtle">{college}</span>}
        </span>
      </Link>

      {isToday ? (
        <Button
          size="row"
          variant={wished ? "ghost" : "primary"}
          onClick={wish}
          className={cn("shrink-0", wished && "text-fg-muted")}
        >
          <PartyPopper aria-hidden="true" className="max-sm:hidden" />
          {wished ? "Wished" : "Wish"}
        </Button>
      ) : (
        <span className="shrink-0 text-right">
          {date && <span className="block text-sm font-semibold text-fg">{date}</span>}
          {student.daysUntil !== undefined && (
            <span className="block text-xs text-fg-muted">
              {student.daysUntil === 1 ? "Tomorrow" : `In ${student.daysUntil} days`}
            </span>
          )}
        </span>
      )}

      <Button asChild variant="ghost" size="icon-row" className="shrink-0">
        <Link href={`/chat?userId=${student.id}`} aria-label={`Message ${student.displayName}`}>
          <MessageCircle aria-hidden="true" />
        </Link>
      </Button>
    </li>
  );
}

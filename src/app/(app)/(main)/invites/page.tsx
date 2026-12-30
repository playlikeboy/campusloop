import { ArrowRight, MessageCircleQuestion } from "lucide-react";
import Link from "next/link";
import { CommunityLinks } from "@/features/growth/components/community-links";
import { InviteHub } from "@/features/invite/components/invite-hub";
import { BoardPage } from "@/features/shell/components/board-page";
import { privateMetadata } from "@/lib/seo";

export const metadata = privateMetadata("Invite your class");

export default function InvitesPage() {
  return (
    <BoardPage title="Invite your class">
      <div className="board-stack">
        <InviteHub />
        <Link
          href="/ask"
          className="flex items-center gap-3 board-sheet px-4 py-3 transition-ui hover:shadow-sticker focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        >
          <span className="flex size-5 shrink-0 items-center justify-center text-brand-text">
            <MessageCircleQuestion className="size-5" aria-hidden="true" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold text-fg">Get anonymous messages</span>
            <span className="block text-xs text-fg-muted">
              Put your ask-me link on your story. Friends who join from it count as your invites.
            </span>
          </span>
          <span className="flex size-5 shrink-0 items-center justify-center text-fg-muted">
            <ArrowRight className="size-4" aria-hidden="true" />
          </span>
        </Link>
        <section
          aria-labelledby="invites-community"
          className="space-y-3 board-sheet p-4 sm:p-5"
        >
          <div className="space-y-0.5">
            <h2 id="invites-community" className="text-lg text-fg">
              Share it where your friends already are
            </h2>
            <p className="text-sm text-fg-muted">Post your link in the CampusLoop Telegram group or tag us on Instagram.</p>
          </div>
          <CommunityLinks placement="invites" showConnect />
        </section>
      </div>
    </BoardPage>
  );
}

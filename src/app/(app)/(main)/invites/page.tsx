import { ArrowRight, MessageCircleQuestion } from "lucide-react";
import Link from "next/link";
import { CommunityLinks } from "@/components/growth/community-links";
import { InviteLeaderboard } from "@/components/invite/invite-leaderboard";
import { privateMetadata } from "@/lib/seo";

export const metadata = privateMetadata("Invite friends");

export default function InvitesPage() {
  return (
    // Cards below carry their own padding: no mx-auto + max-w on them, or the phone
    // edge-to-edge rule in globals.css strips it and content touches the border.
    <div className="mx-auto w-full max-w-2xl space-y-4 pb-4">
      <InviteLeaderboard />
      {/* Icon and arrow sit in matching 20px boxes, so the left inset mirrors the right one. */}
      <Link
        href="/ask"
        className="mx-4 flex items-center gap-3 rounded-xl border border-border bg-surface px-4 py-3 transition-ui hover:bg-surface-muted"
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
        // w-auto: the phone base rule sets sections to width 100%, which pushes mx-4 past the edge.
        className="mx-4 w-auto space-y-3 rounded-xl border border-border bg-surface p-4"
      >
        <div className="space-y-0.5">
          <h2 id="invites-community" className="text-sm font-semibold text-fg">
            Share it where your friends already are
          </h2>
          <p className="text-xs text-fg-muted">Post your link in the CampusLoop Telegram group or tag us on Instagram.</p>
        </div>
        <CommunityLinks placement="invites" showConnect />
      </section>
    </div>
  );
}

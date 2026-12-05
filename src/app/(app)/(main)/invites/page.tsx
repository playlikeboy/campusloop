import { ArrowRight, MessageCircleQuestion } from "lucide-react";
import Link from "next/link";
import { CommunityLinks } from "@/components/growth/community-links";
import { InviteLeaderboard } from "@/components/invite/invite-leaderboard";
import { privateMetadata } from "@/lib/seo";

export const metadata = privateMetadata("Invite friends");

export default function InvitesPage() {
  return (
    <div className="space-y-4">
      <InviteLeaderboard />
      <Link
        href="/ask"
        className="mx-auto flex w-full max-w-2xl items-center gap-3 rounded-xl border border-border bg-surface px-4 py-3 transition-ui hover:bg-surface-muted"
      >
        <MessageCircleQuestion className="size-5 shrink-0 text-brand-text" aria-hidden="true" />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-fg">Get anonymous messages</span>
          <span className="block text-xs text-fg-muted">
            Put your ask-me link on your story. Friends who join from it count as your invites.
          </span>
        </span>
        <ArrowRight className="size-4 shrink-0 text-fg-muted" aria-hidden="true" />
      </Link>
      <section
        aria-labelledby="invites-community"
        className="mx-auto w-full max-w-2xl space-y-3 rounded-xl border border-border bg-surface px-4 py-4"
      >
        <div>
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

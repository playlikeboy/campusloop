"use client";

import { ArrowLeft, EyeOff, Link2, Lock } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { toast } from "sonner";
import { recordCommunityInviteShare } from "@/app/(app)/(main)/communities/actions";
import { JoinCommunityButton } from "@/app/(app)/(main)/communities/join-community-button";
import { BOARD_INSET } from "@/components/shells/board-page";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { CaptionTabMark, captionTabClass } from "@/components/ui/caption-tab";
import { cn, getAvatarUrl } from "@/lib/utils";

interface CommunityHeaderProps {
  community: {
    id: string;
    slug?: string | null;
    name: string;
    description?: string | null;
    category?: string;
    privacy?: string;
    avatarUrl?: string | null;
    bannerUrl?: string | null;
    points?: number;
    allowAnonymousPosts?: boolean;
    creatorId: string;
    inviteCode?: string | null;
    creator?: {
      id: string;
      username: string;
      displayName: string;
    } | null;
  };
  membersCount: number;
  postsCount: number;
  isMember: boolean;
  isAdmin: boolean;
  memberStatus?: string;
}

/** Compact header for community sub-pages (members, settings) with section links. */
export function CommunityHeader({
  community,
  membersCount,
  postsCount,
  isMember,
  isAdmin,
}: CommunityHeaderProps) {
  const pathname = usePathname();
  const identifier = community.slug || community.id;
  const baseUrl = `/communities/${identifier}`;

  async function handleShareInvite() {
    try {
      await navigator.clipboard.writeText(
        `Join c/${community.name} on CampusLoop\n${window.location.origin}${baseUrl}`
      );
      toast.success("Invite link copied");
      recordCommunityInviteShare(community.id).catch(() => {});
    } catch {
      toast.error("Couldn't copy the link. Copy it from the address bar.");
    }
  }

  const links = [
    { href: baseUrl, label: "Posts" },
    { href: `${baseUrl}/members`, label: "Members" },
    ...(isAdmin ? [{ href: `${baseUrl}/settings`, label: "Settings" }] : []),
  ];

  return (
    <header>
      <div className="flex items-center justify-between gap-2 px-2 py-2 sm:px-0">
        <Button asChild variant="ghost" size="sm" className="sm:-ml-2">
          <Link href={baseUrl}>
            <ArrowLeft />
            Back
          </Link>
        </Button>
        <Button variant="ghost" size="icon" aria-label="Copy invite link" onClick={handleShareInvite}>
          <Link2 />
        </Button>
      </div>

      <div className="flex items-center gap-3 board-sheet p-4">
        <Avatar className="size-14 shrink-0 rounded-sm">
          <AvatarImage
            src={getAvatarUrl(community.avatarUrl, community.name)}
            alt=""
            className="object-cover"
          />
          <AvatarFallback className="rounded-sm">{community.name.slice(0, 2).toUpperCase()}</AvatarFallback>
        </Avatar>
        <div className="min-w-0 flex-1">
          <h1 className="line-clamp-2 text-2xl [overflow-wrap:anywhere] text-fg">
            c/{community.name}
            {community.privacy === "PRIVATE" && (
              <Lock className="ml-1.5 inline size-4 align-[-2px] text-fg-subtle" aria-label="Private" />
            )}
            {community.privacy === "UNLISTED" && (
              <EyeOff className="ml-1.5 inline size-4 align-[-2px] text-fg-subtle" aria-label="Hidden" />
            )}
          </h1>
          <p className="text-sm text-fg-muted tabular-nums">
            {membersCount} {membersCount === 1 ? "member" : "members"} · {postsCount}{" "}
            {postsCount === 1 ? "post" : "posts"}
          </p>
        </div>
        <JoinCommunityButton communityId={community.id} initialIsMember={isMember} size="row" />
      </div>

      <nav aria-label="Community sections" className={cn(BOARD_INSET, "no-scrollbar mt-2 flex gap-5 overflow-x-auto")}>
        {links.map((l) => {
          const active = pathname === l.href;
          return (
            <Link
              key={l.href}
              href={l.href}
              aria-current={active ? "page" : undefined}
              className={captionTabClass(active)}
            >
              {l.label}
              {active && <CaptionTabMark />}
            </Link>
          );
        })}
      </nav>
    </header>
  );
}

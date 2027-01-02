"use client";

import { CheckCircle2, Crown, Search, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { approveJoinRequest, rejectJoinRequest } from "@/server/communities/actions";
import { BOARD_INSET } from "@/features/shell/components/board-page";
import { Avatar, AvatarFallback, AvatarImage } from "@/ui/avatar";
import { actionErrorText } from "@/features/communities/lib/action-error";
import { Button } from "@/ui/button";
import { Input } from "@/ui/input";
import { VerifiedBadge } from "@/ui/verified-badge";
import { cn, initialOf } from "@/lib/utils";

interface MemberItem {
  id: string;
  userId: string;
  role: string;
  status: string;
  createdAt: Date;
  user: {
    id: string;
    username: string;
    displayName: string;
    avatarUrl?: string | null;
    points?: number | null;
    branch?: string | null;
    year?: number | null;
    isCollegeVerified?: boolean | null;
  };
}

interface CommunityMembersClientProps {
  communityId: string;
  communityName: string;
  members: MemberItem[];
  isAdmin: boolean;
}

export function CommunityMembersClient({
  communityId,
  communityName,
  members: initialMembers,
  isAdmin,
}: CommunityMembersClientProps) {
  const [members, setMembers] = useState(initialMembers);
  const [search, setSearch] = useState("");
  const [processingId, setProcessingId] = useState<string | null>(null);

  const pendingMembers = members.filter((m) => m.status === "PENDING");
  const activeMembers = members.filter((m) => m.status === "ACTIVE");

  const filteredActive = activeMembers.filter((m) => {
    const q = search.toLowerCase();
    return (
      m.user.displayName.toLowerCase().includes(q) ||
      m.user.username.toLowerCase().includes(q) ||
      (m.user.branch || "").toLowerCase().includes(q)
    );
  });

  const admins = filteredActive.filter((m) => m.role === "ADMIN");
  const regularMembers = filteredActive.filter((m) => m.role !== "ADMIN");

  async function handleApprove(targetUserId: string) {
    setProcessingId(targetUserId);
    try {
      await approveJoinRequest(communityId, targetUserId);
      setMembers((prev) => prev.map((m) => (m.userId === targetUserId ? { ...m, status: "ACTIVE" } : m)));
      toast.success("Member approved");
    } catch (err: unknown) {
      toast.error(actionErrorText(err, "Couldn't approve. Try again."));
    } finally {
      setProcessingId(null);
    }
  }

  async function handleReject(targetUserId: string) {
    setProcessingId(targetUserId);
    try {
      await rejectJoinRequest(communityId, targetUserId);
      setMembers((prev) => prev.filter((m) => m.userId !== targetUserId));
      toast.success("Request declined");
    } catch (err: unknown) {
      toast.error(actionErrorText(err, "Couldn't decline. Try again."));
    } finally {
      setProcessingId(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className={cn(BOARD_INSET, "relative w-full")}>
        <Search
          className="pointer-events-none absolute top-1/2 left-7.5 size-4 sm:left-4.5 -translate-y-1/2 text-fg-subtle"
          aria-hidden="true"
        />
        <Input
          type="search"
          aria-label={`Search members of c/${communityName}`}
          placeholder="Search members"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="pr-16 pl-10"
        />
        {search && (
          <button
            type="button"
            onClick={() => setSearch("")}
            className="absolute top-1/2 right-4.5 inline-flex min-h-11 sm:right-1.5 -translate-y-1/2 cursor-pointer items-center rounded-full px-3 text-sm font-semibold text-fg-muted hover:text-fg"
          >
            Clear
          </button>
        )}
      </div>

      {/* Pending Join Requests (For Admins of Private Groups) */}
      {isAdmin && pendingMembers.length > 0 && (
        <div className="space-y-3 board-sheet p-4">
          <h2 className="flex items-baseline gap-2 text-xl font-bold text-fg">
            Waiting to join
            <span className="text-sm font-medium tabular-nums text-fg-subtle">{pendingMembers.length}</span>
          </h2>

          <div className="divide-y divide-border">
            {pendingMembers.map((m) => (
              <div key={m.id} className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between">
                <Link href={`/@${m.user.username}`} className="flex items-center gap-3 min-w-0">
                  <Avatar className="size-10 shrink-0">
                    <AvatarImage src={m.user.avatarUrl || ""} alt="" />
                    <AvatarFallback className="text-xs font-semibold">{initialOf(m.user.displayName)}</AvatarFallback>
                  </Avatar>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-fg">{m.user.displayName}</p>
                    <p className="truncate text-xs text-fg-muted">
                      @{m.user.username} {m.user.branch ? `· ${m.user.branch}` : ""}
                    </p>
                  </div>
                </Link>

                <div className="flex shrink-0 items-center gap-2 *:flex-1 sm:*:flex-none">
                  <Button
                    type="button"
                    size="sm"
                    loading={processingId === m.userId}
                    onClick={() => handleApprove(m.userId)}
                    aria-label={`Approve ${m.user.displayName}`}
                  >
                    {processingId !== m.userId && <CheckCircle2 />}
                    Approve
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={processingId === m.userId}
                    onClick={() => handleReject(m.userId)}
                    aria-label={`Decline ${m.user.displayName}`}
                  >
                    Decline
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Leadership & Admins */}
      <div className="space-y-2">
        <h2 className={cn(BOARD_INSET, "text-xl font-bold text-fg")}>Admins and mods</h2>

        <ul className="divide-y divide-border overflow-clip board-sheet">
          {admins.map((m) => (
            <MemberRow key={m.id} member={m} />
          ))}
        </ul>
      </div>

      {/* Members Directory */}
      <div className="space-y-2">
        <h2 className={cn(BOARD_INSET, "flex items-baseline gap-2 text-xl font-bold text-fg")}>
          Members
          <span className="text-sm font-medium tabular-nums text-fg-subtle">{regularMembers.length}</span>
        </h2>

        {regularMembers.length > 0 ? (
          <ul className="divide-y divide-border overflow-clip board-sheet">
            {regularMembers.map((m) => (
              <MemberRow key={m.id} member={m} />
            ))}
          </ul>
        ) : (
          <p className="board-sheet px-6 py-8 text-center text-sm text-fg-muted">
            {search ? "No members match that search." : "No other members yet."}
          </p>
        )}
      </div>
    </div>
  );
}

function MemberRow({ member: m }: { member: MemberItem }) {
  return (
    <li>
      <Link
        href={`/@${m.user.username}`}
        className="flex min-h-16 items-center gap-3 px-4 py-3 transition-ui outline-none hover:bg-surface-muted focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <Avatar className="size-10 shrink-0">
          <AvatarImage src={m.user.avatarUrl || ""} alt="" />
          <AvatarFallback className="text-xs font-semibold">{initialOf(m.user.displayName)}</AvatarFallback>
        </Avatar>
        <div className="min-w-0 space-y-0.5">
          <MemberName name={m.user.displayName} verified={m.user.isCollegeVerified} />
          <MemberMeta username={m.user.username} branch={m.user.branch} role={m.role} />
        </div>
      </Link>
    </li>
  );
}

/** Member name gets the row's full width; the verified mark rides inline at the end. */
function MemberName({ name, verified }: { name: string; verified?: boolean | null }) {
  return (
    <p className="line-clamp-2 text-sm leading-snug font-semibold break-words text-fg">
      {name}
      {verified && <VerifiedBadge size="xs" className="ml-1 align-[-3px]" />}
    </p>
  );
}

/** Username, branch and (for admins and mods) the role, as one quiet meta line. */
function MemberMeta({ username, branch, role }: { username: string; branch?: string | null; role?: string | null }) {
  const normalized = (role || "MEMBER").toUpperCase();
  return (
    <p className="flex min-w-0 items-center gap-1 text-xs text-fg-muted">
      {normalized === "ADMIN" && (
        <span className="inline-flex shrink-0 items-center gap-0.5 font-semibold text-fg">
          <Crown className="size-3" aria-hidden="true" /> Admin ·
        </span>
      )}
      {normalized === "MODERATOR" && (
        <span className="inline-flex shrink-0 items-center gap-0.5 font-semibold text-fg">
          <ShieldCheck className="size-3" aria-hidden="true" /> Mod ·
        </span>
      )}
      <span className="truncate">
        @{username}
        {branch ? ` · ${branch}` : ""}
      </span>
    </p>
  );
}

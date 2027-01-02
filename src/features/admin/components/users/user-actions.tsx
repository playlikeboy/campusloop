"use client";

import {
  BadgeCheck,
  BadgeX,
  Ban,
  Bell,
  Clock,
  EyeOff,
  Eye,
  Gift,
  ImageOff,
  LogOut,
  Mail,
  RotateCcw,
  School,
  ShieldCheck,
  type LucideIcon,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { type ReactNode, useState, useTransition } from "react";
import { toast } from "sonner";
import { CollegeCombobox } from "@/features/colleges/components/college-combobox";
import { ConfirmDialog } from "@/ui/confirm-dialog";
import { cn } from "@/lib/utils";
import { settled } from "@/features/admin/lib/settled";
import {
  type ActionResult,
  adjustUserPoints,
  changeUserCollege,
  emailUser,
  forceLogout,
  notifyUser,
  resetAvatar,
  resetDisplayName,
  sanctionUser,
  setShadowLimit,
  setUserVerified,
  unbanUser,
} from "@/server/admin/actions/users";

type U = {
  id: string;
  username: string;
  displayName: string;
  email: string | null;
  status: string;
  role: string;
  verified: boolean;
  shadowLimited: boolean;
  points: number;
  collegeId: string;
  college: string;
  hasAvatar: boolean;
  isSelf: boolean;
};

type DialogKey =
  | "verify"
  | "college"
  | "points"
  | "ban"
  | "suspend"
  | "unban"
  | "shadow"
  | "logout"
  | "avatar"
  | "name"
  | "notify"
  | "email"
  | null;

const field =
  "w-full rounded-md border border-border bg-surface px-3 py-2 text-sm text-fg placeholder:text-fg-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/**
 * Every action opens a confirm dialog (with a reason where it matters), runs a
 * server action that re-checks ADMIN, rate-limits and audit-logs, then shows
 * the result as a toast and refreshes the page data.
 */
export function UserActions({ user }: { user: U }) {
  const router = useRouter();
  const [open, setOpen] = useState<DialogKey>(null);
  const [pending, start] = useTransition();
  const [reason, setReason] = useState("");
  const [days, setDays] = useState("7");
  const [amount, setAmount] = useState("50");
  const [college, setCollege] = useState(user.collegeId);
  const [message, setMessage] = useState("");
  const [subject, setSubject] = useState("");
  const [link, setLink] = useState("");
  const [hideContent, setHideContent] = useState(false);

  const reset = () => {
    setOpen(null);
    setReason("");
    setMessage("");
    setSubject("");
    setLink("");
    setHideContent(false);
  };
  const close = () => {
    if (!pending) reset();
  };

  const exec = (fn: () => Promise<ActionResult>) =>
    start(async () => {
      const r = await settled(fn());
      if (r.ok) {
        toast.success(r.message);
        reset();
        router.refresh();
      } else {
        toast.error(r.error);
      }
    });

  const reasonField = (required: boolean, placeholder = "Why? Saved in the audit log") => (
    <label className="block space-y-1 text-xs text-fg-muted">
      Reason{required ? "" : " (optional)"}
      <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} maxLength={500} className={field} placeholder={placeholder} />
    </label>
  );

  const banned = user.status === "BANNED";
  const suspended = user.status === "SUSPENDED";

  return (
    <section className="board-sheet p-4" aria-labelledby="u-actions">
      <h2 id="u-actions" className="mb-1 text-lg text-fg">Actions</h2>
      <p className="mb-3 text-xs text-fg-muted">Each action asks first and is written to the audit log.</p>

      <Group title="Standing">
        <ActionButton icon={user.verified ? BadgeX : BadgeCheck} label={user.verified ? "Remove verification" : "Mark verified"} onClick={() => setOpen("verify")} />
        <ActionButton icon={School} label="Change college" onClick={() => setOpen("college")} />
        <ActionButton icon={Gift} label="Grant or remove points" onClick={() => setOpen("points")} />
      </Group>

      <Group title="Messages">
        <ActionButton icon={Bell} label="Send a notification" onClick={() => setOpen("notify")} />
        <ActionButton icon={Mail} label="Send an email" onClick={() => setOpen("email")} disabled={!user.email} hint={!user.email ? "no email" : undefined} />
      </Group>

      <Group title="Profile">
        <ActionButton icon={ImageOff} label="Remove photo" onClick={() => setOpen("avatar")} disabled={!user.hasAvatar || user.isSelf} />
        <ActionButton icon={RotateCcw} label="Reset name to username" onClick={() => setOpen("name")} disabled={user.isSelf} />
      </Group>

      <Group title="Restrict">
        <ActionButton icon={user.shadowLimited ? Eye : EyeOff} label={user.shadowLimited ? "Remove shadow limit" : "Shadow-limit"} onClick={() => setOpen("shadow")} disabled={user.isSelf} />
        <ActionButton icon={LogOut} label="Sign out everywhere" onClick={() => setOpen("logout")} disabled={user.isSelf} />
        {banned || suspended ? (
          <ActionButton icon={ShieldCheck} label={banned ? "Unban" : "Lift suspension"} onClick={() => setOpen("unban")} />
        ) : (
          <>
            <ActionButton icon={Clock} label="Suspend" tone="warn" onClick={() => setOpen("suspend")} disabled={user.isSelf || user.role === "ADMIN"} />
            <ActionButton icon={Ban} label="Ban" tone="danger" onClick={() => setOpen("ban")} disabled={user.isSelf || user.role === "ADMIN"} />
          </>
        )}
      </Group>

      <ConfirmDialog
        isOpen={open === "verify"}
        title={user.verified ? `Remove @${user.username}'s verification?` : `Verify @${user.username}?`}
        description={user.verified ? "They lose the badge and verified-only access until they verify again." : "Gives the verified badge (method: admin)."}
        variant={user.verified ? "warning" : "success"}
        confirmText={user.verified ? "Remove" : "Verify"}
        isLoading={pending}
        onClose={close}
        onConfirm={() => exec(() => setUserVerified(user.id, !user.verified, reason))}
      >
        {reasonField(false)}
      </ConfirmDialog>

      <ConfirmDialog
        isOpen={open === "college"}
        title="Move to another college"
        description={`Now: ${user.college}`}
        variant="info"
        confirmText="Move"
        isLoading={pending}
        onClose={close}
        onConfirm={() => exec(() => changeUserCollege(user.id, college, reason))}
      >
        <CollegeCombobox value={college} onChange={(id) => setCollege(id)} initialInstitutions={[{ id: user.collegeId, name: user.college }]} placeholder="Search colleges" />
        {reasonField(false)}
      </ConfirmDialog>

      <ConfirmDialog
        isOpen={open === "points"}
        title="Grant or remove Loop Points"
        description={`Balance now: ${user.points}. Negative removes points; the balance never goes below 0.`}
        variant="info"
        confirmText="Apply"
        isLoading={pending}
        onClose={close}
        onConfirm={() => exec(() => adjustUserPoints(user.id, Number(amount), reason))}
      >
        <label className="block space-y-1 text-xs text-fg-muted">
          Points (e.g. 50 or -20)
          <input type="number" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} min={-10000} max={10000} className={field} />
        </label>
        {reasonField(true)}
      </ConfirmDialog>

      <ConfirmDialog
        isOpen={open === "suspend"}
        title={`Suspend @${user.username}?`}
        description="They are signed out and every request is refused until the suspension ends."
        variant="warning"
        confirmText="Suspend"
        isLoading={pending}
        onClose={close}
        onConfirm={() => exec(() => sanctionUser(user.id, "suspend", reason, Number(days)))}
      >
        <label className="block space-y-1 text-xs text-fg-muted">
          For how long
          <select value={days} onChange={(e) => setDays(e.target.value)} className={field}>
            <option value="1">1 day</option>
            <option value="3">3 days</option>
            <option value="7">7 days</option>
            <option value="30">30 days</option>
            <option value="0">Until I lift it</option>
          </select>
        </label>
        {reasonField(true)}
      </ConfirmDialog>

      <ConfirmDialog
        isOpen={open === "ban"}
        title={`Ban @${user.username}?`}
        description="They are signed out and refused on every request until unbanned. Their profile page goes away. Their posts stay up unless you tick the box."
        variant="danger"
        confirmText="Ban"
        isLoading={pending}
        onClose={close}
        onConfirm={() => exec(() => sanctionUser(user.id, "ban", reason, 0, hideContent))}
      >
        <label className="flex min-h-11 items-center gap-2.5 text-sm text-fg">
          <input
            type="checkbox"
            checked={hideContent}
            onChange={(e) => setHideContent(e.target.checked)}
            className="size-4 accent-brand"
          />
          Also hide their posts, comments on posts, and articles
        </label>
        {reasonField(true)}
      </ConfirmDialog>

      <ConfirmDialog
        isOpen={open === "unban"}
        title={banned ? `Unban @${user.username}?` : `Lift @${user.username}'s suspension?`}
        variant="success"
        confirmText={banned ? "Unban" : "Lift"}
        isLoading={pending}
        onClose={close}
        onConfirm={() => exec(() => unbanUser(user.id, reason))}
      >
        {reasonField(false)}
      </ConfirmDialog>

      <ConfirmDialog
        isOpen={open === "shadow"}
        title={user.shadowLimited ? "Remove the shadow limit?" : `Shadow-limit @${user.username}?`}
        description={user.shadowLimited ? "Their new posts publish normally again." : "They can keep using the app, but every new post waits in the review queue. They are not told."}
        variant="warning"
        confirmText={user.shadowLimited ? "Remove" : "Limit"}
        isLoading={pending}
        onClose={close}
        onConfirm={() => exec(() => setShadowLimit(user.id, !user.shadowLimited, reason))}
      >
        {reasonField(!user.shadowLimited)}
      </ConfirmDialog>

      <ConfirmDialog
        isOpen={open === "logout"}
        title="Sign out of every device?"
        description="Revokes all their sessions. They can sign in again unless banned."
        variant="warning"
        confirmText="Sign out"
        isLoading={pending}
        onClose={close}
        onConfirm={() => exec(() => forceLogout(user.id, reason))}
      >
        {reasonField(false)}
      </ConfirmDialog>

      <ConfirmDialog
        isOpen={open === "avatar"}
        title="Remove profile photo?"
        variant="warning"
        confirmText="Remove"
        isLoading={pending}
        onClose={close}
        onConfirm={() => exec(() => resetAvatar(user.id, reason))}
      >
        {reasonField(false)}
      </ConfirmDialog>

      <ConfirmDialog
        isOpen={open === "name"}
        title={`Reset “${user.displayName}” to “${user.username}”?`}
        variant="warning"
        confirmText="Reset"
        isLoading={pending}
        onClose={close}
        onConfirm={() => exec(() => resetDisplayName(user.id, reason))}
      >
        {reasonField(false)}
      </ConfirmDialog>

      <ConfirmDialog
        isOpen={open === "notify"}
        title={`Notify @${user.username}`}
        description="Shows in their notifications and on their devices, from your account."
        variant="info"
        confirmText="Send"
        isLoading={pending}
        onClose={close}
        onConfirm={() => exec(() => notifyUser(user.id, message, link || undefined))}
      >
        <label className="block space-y-1 text-xs text-fg-muted">
          Message ({message.length}/200)
          <textarea value={message} onChange={(e) => setMessage(e.target.value)} rows={3} maxLength={200} className={field} />
        </label>
        <label className="block space-y-1 text-xs text-fg-muted">
          Opens (optional path, e.g. /settings)
          <input value={link} onChange={(e) => setLink(e.target.value)} className={field} placeholder="/notifications" />
        </label>
      </ConfirmDialog>

      <ConfirmDialog
        isOpen={open === "email"}
        title={`Email @${user.username}`}
        description="Sent from team@mail.campusloop.space. Refused if they unsubscribed."
        variant="info"
        confirmText="Send email"
        isLoading={pending}
        onClose={close}
        onConfirm={() => exec(() => emailUser(user.id, subject, message))}
      >
        <label className="block space-y-1 text-xs text-fg-muted">
          Subject
          <input value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={120} className={field} />
        </label>
        <label className="block space-y-1 text-xs text-fg-muted">
          Message
          <textarea value={message} onChange={(e) => setMessage(e.target.value)} rows={6} maxLength={4000} className={field} />
        </label>
      </ConfirmDialog>
    </section>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="border-t border-border py-2.5 first-of-type:border-t-0">
      <p className="mb-1 text-xs font-semibold text-fg-subtle">{title}</p>
      <div className="grid gap-1">{children}</div>
    </div>
  );
}

function ActionButton({
  icon: Icon,
  label,
  onClick,
  disabled,
  tone,
  hint,
}: {
  icon: LucideIcon;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  tone?: "warn" | "danger";
  hint?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "flex min-h-10 w-full items-center gap-2 rounded-md px-2.5 text-left text-sm font-medium transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-45",
        tone === "danger" ? "text-danger" : tone === "warn" ? "text-warning" : "text-fg"
      )}
    >
      <Icon className="size-4 shrink-0" aria-hidden />
      <span className="flex-1">{label}</span>
      {hint ? <span className="text-xs text-fg-subtle">{hint}</span> : null}
    </button>
  );
}

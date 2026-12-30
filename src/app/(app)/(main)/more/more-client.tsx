"use client";

import { ChevronRight, ExternalLink, Shield } from "lucide-react";
import Link from "next/link";
import { BoardPage } from "@/features/shell/components/board-page";
import { CommunityLinks } from "@/features/growth/components/community-links";
import { NavBadge } from "@/features/shell/components/nav-badge";
import { BlueskyIcon, LinkedinIcon, TelegramIcon, XIcon } from "@/ui/social-icons";
import { MORE_HUB_SECTIONS, type NavItem, withCampusItems } from "@/config/navigation";
import { SOCIAL_LINKS } from "@/config/socials";
import { useProfile } from "@/features/session/hooks/use-profile";

interface MoreClientProps {
  isAdmin?: boolean;
  /** The college is busy enough for the campus board and stories. */
  campusOpen?: boolean;
}

const ROW =
  "group flex min-h-14 items-center gap-3 px-4 py-2.5 transition-ui outline-none hover:bg-surface-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset";

function MoreRow({ item }: { item: NavItem }) {
  const Icon = item.icon;
  const external = item.external || item.href.startsWith("http");
  const badge = item.badge ?? (item.beta ? "Beta" : undefined);

  const body = (
    <>
      <span className="flex size-10 shrink-0 items-center justify-center rounded-sm bg-surface-muted text-fg">
        <Icon className="size-5" aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2 text-base font-semibold text-fg">
          <span className="truncate">{item.label}</span>
          {badge && <NavBadge tone={item.badgeTone ?? "neutral"}>{badge}</NavBadge>}
        </span>
        {item.desc && <span className="block truncate text-sm text-fg-muted">{item.desc}</span>}
      </span>
      {external ? (
        <ExternalLink className="size-4 shrink-0 text-fg-subtle group-hover:text-fg" aria-hidden="true" />
      ) : (
        <ChevronRight className="size-4 shrink-0 text-fg-subtle group-hover:text-fg" aria-hidden="true" />
      )}
    </>
  );

  return (
    <li>
      {external ? (
        <a href={item.href} target="_blank" rel="noopener noreferrer" className={ROW}>
          {body}
          <span className="sr-only">(opens in a new tab)</span>
        </a>
      ) : (
        <Link href={item.href} className={ROW}>
          {body}
        </Link>
      )}
    </li>
  );
}

// Telegram and Instagram get the big CommunityLinks buttons above this list.
const SOCIALS = [
  { key: "telegram-bot", label: "Telegram bot", icon: TelegramIcon, link: SOCIAL_LINKS.telegramBot },
  { key: "linkedin", label: "LinkedIn", icon: LinkedinIcon, link: SOCIAL_LINKS.linkedin },
  { key: "x", label: "X", icon: XIcon, link: SOCIAL_LINKS.x },
  { key: "bluesky", label: "Bluesky", icon: BlueskyIcon, link: SOCIAL_LINKS.bluesky },
] as const;

/** Every place in the app, grouped the same way as the menu. */
export function MoreClient({ isAdmin: propIsAdmin, campusOpen }: MoreClientProps) {
  const { profile } = useProfile();
  const isAdmin = propIsAdmin ?? profile?.role === "ADMIN";

  return (
    <BoardPage
      loose
      title="More"
      description="Everything on CampusLoop in one list."
      className="space-y-6 pb-24"
    >

      {withCampusItems(MORE_HUB_SECTIONS, campusOpen).map((section) => {
        const headingId = `more-${section.id ?? section.group}`;
        return (
          <section key={section.group} aria-labelledby={headingId} className="space-y-2">
            <h2 id={headingId} className="text-xl text-fg sm:px-1">
              {section.group}
            </h2>
            <ul className="board-sheet divide-y divide-border overflow-hidden">
              {section.items.map((item) => (
                <MoreRow key={item.href} item={item} />
              ))}
            </ul>
          </section>
        );
      })}

      {isAdmin && (
        <section aria-labelledby="more-admin" className="space-y-2">
          <h2 id="more-admin" className="text-xl text-fg sm:px-1">
            Admin
          </h2>
          <ul className="board-sheet overflow-hidden">
            <MoreRow
              item={{
                icon: Shield,
                href: "/admin",
                label: "Admin console",
                desc: "Reports, moderation and users",
              }}
            />
          </ul>
        </section>
      )}

      <section aria-labelledby="more-follow" className="space-y-2">
        <h2 id="more-follow" className="text-xl text-fg sm:px-1">
          Follow CampusLoop
        </h2>
        <p className="text-sm text-fg-muted sm:px-1">Talk to students from other colleges in the Telegram group.</p>
        <CommunityLinks placement="more" showConnect />
        <ul className="flex flex-wrap gap-2 pt-1">
          {SOCIALS.map(({ key, label, icon: Icon, link }) => (
            <li key={key}>
              <a
                href={link.url}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`${label}, ${link.handle} (opens in a new tab)`}
                className="inline-flex min-h-11 items-center gap-2 rounded-full bg-surface-muted px-4 text-sm font-semibold text-fg transition-ui outline-none hover:bg-surface-sunken focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Icon className="size-4" />
                {label}
              </a>
            </li>
          ))}
        </ul>
      </section>
    </BoardPage>
  );
}

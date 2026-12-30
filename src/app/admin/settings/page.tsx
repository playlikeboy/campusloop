import { ArrowRight, Bot, BellRing, Mail, Send, ShieldCheck, Snowflake } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Badge } from "@/ui/badge";
import { getShowSeededPosts } from "@/server/platform/platform-config";
import { getPlatformFlags } from "@/server/platform/platform-flags";
import { getSeasonSetting } from "@/server/seasons/server";
import { privateMetadata } from "@/lib/seo";
import type { MemberAccessSettings } from "@/lib/account/trust";
import { getMemberAccess } from "@/server/auth/trust-server";
import { AdminPageHeader } from "@/features/admin/components/admin-page-header";
import { resolveAdminSession } from "@/server/admin/guard";
import { SettingsControls } from "@/features/admin/components/settings/settings-controls";

export const metadata: Metadata = privateMetadata("Platform settings");
export const dynamic = "force-dynamic";

function memberAccessState({ membersCanParticipate, reviewFirstPosts }: MemberAccessSettings): string {
  if (!membersCanParticipate) return "members read-only";
  return reviewFirstPosts > 0 ? `members can post · first ${reviewFirstPosts} held` : "members can post · none held";
}

export default async function PlatformSettingsPage() {
  await resolveAdminSession();
  const [flags, seeded, season, access] = await Promise.all([
    getPlatformFlags({ fresh: true }),
    getShowSeededPosts().catch(() => true),
    getSeasonSetting({ fresh: true }).catch(() => "auto"),
    getMemberAccess().catch(() => null),
  ]);

  const linked: { href: string; icon: typeof Bot; title: string; desc: string; state?: string }[] = [
    { href: "/admin/seasons", icon: Snowflake, title: "Season", desc: "Seasonal look, decoration and challenges", state: String(season) },
    {
      href: "/admin/access",
      icon: ShieldCheck,
      title: "Member access",
      desc: "What unverified members can do",
      state: access ? memberAccessState(access) : undefined,
    },
    { href: "/admin/ai-buddy", icon: Bot, title: "AI personas", desc: "Loopy and the other AIs: on/off switches, budget" },
    { href: "/admin/nudges", icon: BellRing, title: "Nudges autopilot", desc: "Re-engagement pushes and emails" },
    { href: "/admin/emails", icon: Mail, title: "Email campaigns", desc: "Sending, queue and unsubscribes" },
    { href: "/admin/polls", icon: Send, title: "Telegram and polls", desc: "Scheduled polls and the Telegram bot" },
  ];

  return (
    <div className="space-y-5">
      <AdminPageHeader
        title="Platform settings"
        description="Kill switches and site-wide controls in one place. Every change is written to the audit log and reaches all servers within 30 seconds."
      />

      <SettingsControls maintenance={flags.maintenance} signupsOpen={flags.signupsOpen} seededVisible={seeded} />

      <section aria-labelledby="set-linked" className="space-y-2">
        <h2 id="set-linked" className="text-lg text-fg">Controlled on their own pages</h2>
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {linked.map((l) => {
            const Icon = l.icon;
            return (
              <li key={l.href}>
                <Link href={l.href} className="board-sheet flex h-full items-start gap-3 p-4 hover:shadow-sticker">
                  <Icon className="mt-0.5 size-4 shrink-0 text-fg-muted" aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2 text-sm font-semibold text-fg">
                      {l.title}
                      {l.state ? <Badge variant="neutral">{l.state}</Badge> : null}
                    </span>
                    <span className="block text-xs text-fg-muted">{l.desc}</span>
                  </span>
                  <ArrowRight className="size-4 shrink-0 text-fg-subtle" aria-hidden />
                </Link>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}

import { eq } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Avatar, AvatarFallback, AvatarImage } from "@/ui/avatar";
import { BrandLogo } from "@/ui/brand-logo";
import { buttonVariants } from "@/ui/button";
import { getDb } from "@/server/db";
import { askSettings, institutions, userProfiles } from "@/server/db/schema";
import { askJoinUrl, askPrompt } from "@/lib/ask/rules";
import { cleanInviteCode } from "@/lib/referrals/invite";
import { buildMetadata } from "@/lib/seo";
import { getCachedAuthUser } from "@/server/platform/server-cache";
import { cn } from "@/lib/utils";
import { AskForm } from "@/features/ask/components/ask-form";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ username: string }> };

async function loadOwner(raw: string) {
  const username = cleanInviteCode(raw);
  if (!username) return null;
  const [row] = await getDb()
    .select({
      userId: userProfiles.userId,
      username: userProfiles.username,
      displayName: userProfiles.displayName,
      avatarUrl: userProfiles.avatarUrl,
      status: userProfiles.status,
      onboarded: userProfiles.onboardingCompleted,
      college: institutions.name,
      enabled: askSettings.enabled,
      promptId: askSettings.promptId,
    })
    .from(userProfiles)
    .leftJoin(institutions, eq(institutions.id, userProfiles.institutionId))
    .leftJoin(askSettings, eq(askSettings.profileId, userProfiles.id))
    .where(eq(userProfiles.username, username))
    .limit(1);
  if (!row || row.status !== "ACTIVE" || !row.onboarded) return null;
  return row;
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { username } = await params;
  const owner = await loadOwner(username).catch(() => null);
  const name = owner?.displayName.split(" ")[0] ?? "a student";
  return buildMetadata({
    title: `Send ${name} an anonymous message`,
    description: `${askPrompt(owner?.promptId).text}. ${name} won't see who sent it.`,
    path: `/ask/${owner?.username ?? username}`,
    noindex: true,
  });
}

export default async function AskPublicPage({ params }: Params) {
  const { username } = await params;
  const owner = await loadOwner(username);
  if (!owner) notFound();

  const viewer = await getCachedAuthUser().catch(() => null);
  const isOwner = viewer?.id === owner.userId;
  const linkOn = Boolean(owner.enabled);
  const prompt = askPrompt(owner.promptId);
  const firstName = owner.displayName.split(" ")[0];
  const college = owner.college?.split(",")[0]?.trim() ?? null;

  return (
    <main className="min-h-svh bg-story-field text-story-field-fg">
      <div className="mx-auto flex min-h-svh w-full max-w-md flex-col px-4 pt-4 pb-8">
        <header className="flex items-center">
          <span className="rounded-full bg-sticker px-3 py-1.5">
            <BrandLogo size="sm" href="/" />
          </span>
        </header>

        <section className="mt-8 overflow-hidden rounded-xl bg-sticker text-sticker-fg shadow-sticker" aria-labelledby="ask-prompt">
          <div className="flex items-center gap-3 bg-sticker-header px-4 py-4 text-sticker-header-fg">
            <Avatar size="lg" className="size-12">
              {owner.avatarUrl ? <AvatarImage src={owner.avatarUrl} alt="" /> : null}
              <AvatarFallback className="text-base font-bold">{firstName.charAt(0).toUpperCase()}</AvatarFallback>
            </Avatar>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">
                {owner.displayName}
                <span className="font-normal opacity-80"> @{owner.username}</span>
              </p>
              <h1 id="ask-prompt" className="font-display text-xl leading-tight font-extrabold text-balance">
                {prompt.text}
              </h1>
            </div>
          </div>

          {isOwner ? (
            <div className="space-y-3 p-4">
              <p className="text-sm">
                This is your link. Share it on your story and read what people send in your inbox.
              </p>
              <Link href="/ask" className={cn(buttonVariants({ variant: "primary", size: "md" }), "w-full")}>
                Open my inbox
              </Link>
            </div>
          ) : linkOn ? (
            <AskForm username={owner.username} firstName={firstName} />
          ) : (
            <div className="space-y-2 p-4">
              <p className="font-semibold">{firstName} isn't taking messages right now.</p>
              <p className="text-sm text-fg-muted">Check back later, or get your own link below.</p>
            </div>
          )}
        </section>

        {!isOwner && (
          <div className="mt-6 space-y-3 text-center">
            <Link
              href={askJoinUrl(owner.username)}
              className={cn(buttonVariants({ variant: "onField", size: "lg" }), "w-full font-bold")}
            >
              Get your own anonymous link
            </Link>
            <p className="text-sm text-story-field-muted">
              {college ? `${firstName} is on CampusLoop at ${college}.` : `${firstName} is on CampusLoop.`} Free for
              students.
            </p>
          </div>
        )}

        <footer className="mt-auto pt-10 text-center text-xs leading-5 text-story-field-muted">
          <p>
            {firstName} won't see who you are. Messages that threaten, bully or share someone's private details are
            blocked.
          </p>
          <p>
            By sending you agree to our{" "}
            <Link href="/terms" className="underline underline-offset-2">
              Terms
            </Link>{" "}
            and{" "}
            <Link href="/safety" className="underline underline-offset-2">
              Safety rules
            </Link>
            .
          </p>
        </footer>
      </div>
    </main>
  );
}

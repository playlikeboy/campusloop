import { eq, or } from "drizzle-orm";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getDb } from "@/server/db";
import { communities, userProfiles } from "@/server/db/schema";
import { hexclaveServerApp } from "@/server/auth/hexclave";
import { privateMetadata } from "@/lib/seo";
import { checkCapability } from "@/server/auth/trust-server";
import { PostComposer } from "@/features/posts/components/post-composer";

const POST_TYPES = ["NORMAL", "MEME", "CONFESSION", "POLL", "QUESTION"] as const;
type PostTypeParam = (typeof POST_TYPES)[number];

interface NewPostPageProps {
  searchParams: Promise<{
    type?: string;
    text?: string;
    c?: string;
    slug?: string;
    community?: string;
    communityId?: string;
    feed?: string;
    scope?: string;
  }>;
}

export async function generateMetadata({ searchParams }: NewPostPageProps): Promise<Metadata> {
  const { type, c, slug, community, feed } = await searchParams;
  const targetSlug = c || slug || community || (feed?.startsWith("c/") ? feed.slice(2) : feed);
  if (targetSlug) {
    return privateMetadata(`Post in c/${targetSlug.replace(/^c\//, "").trim()}`);
  }
  const typeTitles: Record<string, string> = {
    CONFESSION: "New confession",
    POLL: "New poll",
    QUESTION: "New question",
    MEME: "New meme",
  };
  return privateMetadata(typeTitles[(type || "").toUpperCase()] || "New post");
}

export default async function NewPostPage({ searchParams }: NewPostPageProps) {
  const user = await hexclaveServerApp.getUser();
  if (!user) {
    redirect("/sign-in");
  }

  const { type, text, c, slug, community, communityId, feed, scope } = await searchParams;
  const requested = (type || "").toUpperCase() as PostTypeParam;
  const initialType = POST_TYPES.includes(requested) ? requested : "NORMAL";

  const db = getDb();
  const profile = await db.query.userProfiles.findFirst({
    where: eq(userProfiles.userId, user.id),
  });

  // Unverified members post only while /admin/access allows it.
  if (profile && !(await checkCapability(profile, "post", { countUsage: false })).ok) {
    redirect("/settings/verify");
  }

  // Resolve preselected community if query param is provided
  const targetCommSlugOrId =
    communityId || c || slug || community || (feed?.startsWith("c/") ? feed.slice(2) : feed);

  let initialCommunityId: string | undefined;
  let initialCommunityName: string | undefined;

  if (targetCommSlugOrId && targetCommSlugOrId.trim().length > 0) {
    const cleanTarget = targetCommSlugOrId.replace(/^c\//, "").trim();
    try {
      const foundCommunity = await db.query.communities.findFirst({
        where: or(
          eq(communities.id, cleanTarget),
          eq(communities.slug, cleanTarget),
          eq(communities.name, cleanTarget)
        ),
        columns: { id: true, name: true, slug: true },
      });

      if (foundCommunity) {
        initialCommunityId = foundCommunity.id;
        initialCommunityName = foundCommunity.name;
      }
    } catch {
      // In case of query fallback, client-side hook will resolve
    }
  }

  const initialScope = scope?.toUpperCase() === "CAMPUS" ? ("CAMPUS" as const) : ("GLOBAL" as const);

  return (
    // The shell pads the bottom for the tab bar, which this screen hides: pull that space back
    // so the composer's own action bar meets the bottom edge.
    <div className="board-bleed mx-auto -mb-[calc(var(--nav-mobile-h)+env(safe-area-inset-bottom)+1rem)] flex w-full max-w-2xl flex-col max-sm:-mx-[var(--gutter)] max-sm:w-auto lg:-mb-8">
      <PostComposer
        initialType={initialType}
        initialContent={text}
        communityId={initialCommunityId}
        initialScope={initialScope}
        lockedCommunityName={undefined}
        variant="page"
      />
    </div>
  );
}

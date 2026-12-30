import { eq } from "drizzle-orm";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getDb } from "@/server/db";
import { posts, userProfiles } from "@/server/db/schema";
import { hexclaveServerApp } from "@/server/auth/hexclave";
import { deriveAnonHandle } from "@/server/posts/anonymity";
import { privateMetadata } from "@/lib/seo";
import { PostEditClient } from "@/features/posts/components/post-edit-client";

interface EditPostPageProps {
  params: Promise<{ id: string }>;
}

export async function generateMetadata(): Promise<Metadata> {
  return privateMetadata("Edit post");
}

export default async function EditPostPage({ params }: EditPostPageProps) {
  const user = await hexclaveServerApp.getUser();
  if (!user) {
    redirect("/sign-in");
  }

  const { id } = await params;
  const db = getDb();

  const profile = await db.query.userProfiles.findFirst({
    where: eq(userProfiles.userId, user.id),
    with: {
      institution: true,
    },
  });

  if (!profile) {
    redirect("/sign-in");
  }

  const post = await db.query.posts.findFirst({
    where: eq(posts.id, id),
    with: {
      author: true,
      institution: true,
      community: true,
    },
  });

  if (!post || post.status === "DELETED") {
    notFound();
  }

  const userAnonHandle = profile.anonymousUsername || deriveAnonHandle(profile.id);
  const isAuthor = Boolean(post.authorId && post.authorId === profile.id);
  const isAnonAuthor = Boolean(post.isAnonymous && post.pseudonym === userAnonHandle);
  const isAdmin = profile.role === "ADMIN" || profile.role === "MODERATOR";

  if (!isAuthor && !isAnonAuthor && !isAdmin) {
    redirect(`/post/${id}`);
  }

  return (
    <div className="board-bleed mx-auto flex min-h-dvh w-full max-w-2xl flex-col pb-20 max-sm:-mx-[var(--gutter)] max-sm:w-auto">
      <PostEditClient post={post} currentUserId={profile.id} />
    </div>
  );
}

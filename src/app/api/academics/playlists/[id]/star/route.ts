import { and, eq, or, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/server/db";
import { academicPlaylistStars, academicPlaylists } from "@/server/db/schema";
import { requireProfile } from "@/server/auth/require-profile";
import { runInBackground } from "@/server/platform/background";
import { awardPoints } from "@/server/social/gamification-server";
import { requireCapability } from "@/server/auth/trust-server";

export const dynamic = "force-dynamic";

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireProfile({ profileStatus: 403 });
    if (!auth.ok) return auth.response;
    const { profile } = auth;

    const db = getDb();

    const capabilityBlocked = await requireCapability(profile, "vote");
    if (capabilityBlocked) return capabilityBlocked;

    const { id: identifier } = await params;
    const playlist = await db.query.academicPlaylists.findFirst({
      where: or(eq(academicPlaylists.id, identifier), eq(academicPlaylists.slug, identifier)),
    });

    if (!playlist) {
      return NextResponse.json({ error: "Playlist not found" }, { status: 404 });
    }

    // Check if already starred
    const existingStar = await db.query.academicPlaylistStars.findFirst({
      where: and(
        eq(academicPlaylistStars.playlistId, playlist.id),
        eq(academicPlaylistStars.userId, profile.id)
      ),
    });

    if (existingStar) {
      // Unstar
      await db
        .delete(academicPlaylistStars)
        .where(
          and(eq(academicPlaylistStars.playlistId, playlist.id), eq(academicPlaylistStars.userId, profile.id))
        );

      const [updated] = await db
        .update(academicPlaylists)
        .set({
          starsCount: sql`GREATEST(0, ${academicPlaylists.starsCount} - 1)`,
        })
        .where(eq(academicPlaylists.id, playlist.id))
        .returning();

      return NextResponse.json({
        isStarred: false,
        starsCount: updated.starsCount,
      });
    } else {
      // Star
      await db.insert(academicPlaylistStars).values({
        playlistId: playlist.id,
        userId: profile.id,
      });

      const [updated] = await db
        .update(academicPlaylists)
        .set({
          starsCount: sql`${academicPlaylists.starsCount} + 1`,
        })
        .where(eq(academicPlaylists.id, playlist.id))
        .returning();

      // Award Loop Points to playlist creator if not self-starring
      if (playlist.creatorId !== profile.id) {
        runInBackground(
          awardPoints(playlist.creatorId, 5, `Your study playlist "${playlist.title}" was saved by a peer`),
          "loop points award"
        );
      }

      return NextResponse.json({
        isStarred: true,
        starsCount: updated.starsCount,
      });
    }
  } catch (error) {
    console.error("Error toggling star on academic playlist:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

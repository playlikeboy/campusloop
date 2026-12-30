import "server-only";
import { DEMO_CREDENTIALS } from "@/lib/account/demo-credentials";
import { type Access, decideAccess } from "@/lib/originals/schedule";
import { requireProfile } from "@/server/auth/require-profile";
import { type EpisodeRecord, videoFile } from "./catalog";

/** A member has a profile that is not blocked. The password of the demo account is public, so it is a guest here. */
async function isMember(): Promise<boolean> {
  try {
    const auth = await requireProfile();
    return auth.ok && auth.profile.username !== DEMO_CREDENTIALS.username;
  } catch (error) {
    // Without an answer about the account the episode stays closed until its time.
    console.error("[originals] the account could not be checked:", error);
    return false;
  }
}

export interface EpisodeAccess {
  access: Access;
  /** Only set when this person may watch now. */
  file: string | null;
}

/** Decides for the person who asks. An episode that is out needs no look at who that is. */
export async function episodeAccess({ episode }: EpisodeRecord, now = Date.now()): Promise<EpisodeAccess> {
  const file = await videoFile(episode, now);
  const facts = { at: episode.at, ready: file !== null, now };
  const asGuest = decideAccess({ ...facts, isMember: false });
  const access = asGuest === "join" ? decideAccess({ ...facts, isMember: await isMember() }) : asGuest;
  return { access, file: access === "open" || access === "early" ? file : null };
}

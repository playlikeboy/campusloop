import { AgeGate } from "@/components/dating/age-gate";
import { BoardPage } from "@/components/shells/board-page";
import { currentAgeStatus } from "@/lib/dating-age";
import { privateMetadata } from "@/lib/seo";
import { getCachedAuthUser, getCachedUserProfile } from "@/lib/server-cache";
import { CrushClient } from "./crush-client";

export const metadata = privateMetadata("Secret Crush");

export default async function SecretCrushPage() {
  const user = await getCachedAuthUser();
  const profile = user ? await getCachedUserProfile(user.id) : null;
  // Signed-out visitors get the client's own "Sign in" screen.
  const age = profile ? await currentAgeStatus(profile) : "adult";
  if (age === "adult") return <CrushClient />;

  return (
    <BoardPage title="Secret Crush">
      <AgeGate status={age} feature="Secret Crush" />
    </BoardPage>
  );
}

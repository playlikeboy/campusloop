import { AgeGate } from "@/features/dating/components/age-gate";
import { BoardPage } from "@/features/shell/components/board-page";
import { currentAgeStatus } from "@/server/dating/dating-age";
import { privateMetadata } from "@/lib/seo";
import { getCachedAuthUser, getCachedUserProfile } from "@/server/platform/server-cache";
import { CrushClient } from "@/features/dating/components/crush-client";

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

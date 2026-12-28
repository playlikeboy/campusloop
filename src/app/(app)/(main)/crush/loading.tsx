import { SecretCrushSkeleton } from "@/components/dating/secret-crush-panel";
import { BoardPage } from "@/components/shells/board-page";

export default function CrushLoading() {
  return (
    <BoardPage
      title="Secret Crush"
      description="Add up to 5 people you like. Nobody is told unless they add you too."
    >
      <SecretCrushSkeleton />
    </BoardPage>
  );
}

import { SecretCrushSkeleton } from "@/features/dating/components/secret-crush-panel";
import { BoardPage } from "@/features/shell/components/board-page";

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

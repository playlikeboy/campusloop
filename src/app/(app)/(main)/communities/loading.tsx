import { BoardPage } from "@/features/shell/components/board-page";
import { CommunitySkeleton } from "@/ui/skeleton-card";

export default function CommunitiesLoading() {
  return (
    <BoardPage title="Communities" description="Clubs, branch groups and interest circles." className="max-w-3xl">
      <CommunitySkeleton />
    </BoardPage>
  );
}

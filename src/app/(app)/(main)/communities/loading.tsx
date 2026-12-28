import { BoardPage } from "@/components/shells/board-page";
import { CommunitySkeleton } from "@/components/ui/skeleton-card";

export default function CommunitiesLoading() {
  return (
    <BoardPage title="Communities" description="Clubs, branch groups and interest circles." className="max-w-3xl">
      <CommunitySkeleton />
    </BoardPage>
  );
}

import { DatingCardSkeleton } from "@/features/dating/components/dating-card-skeleton";

export default function DatingLoading() {
  return (
    <div className="mx-auto flex w-full max-w-lg flex-1 flex-col py-2">
      <DatingCardSkeleton />
    </div>
  );
}

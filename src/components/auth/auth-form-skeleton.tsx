import { Skeleton } from "@/components/ui/skeleton";

/** Same shape as the SDK form (provider buttons, divider, tabs, email field, button), so nothing jumps when it loads. */
export function AuthFormSkeleton() {
  return (
    <div className="space-y-3 py-1" role="status" aria-label="Loading sign-in options">
      {["github", "google", "microsoft", "passkey"].map((key) => (
        <Skeleton key={key} className="h-[49px] rounded-md" />
      ))}
      <Skeleton className="mx-auto my-4 h-3 w-28" />
      <Skeleton className="h-11 rounded-full" />
      <Skeleton className="h-3 w-12" />
      <Skeleton className="h-11 rounded-md" />
      <Skeleton className="h-11 rounded-full" />
    </div>
  );
}

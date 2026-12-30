import { AlertTriangle, Info } from "lucide-react";
import { getPlatformFlags } from "@/server/platform/platform-flags";
import { cn } from "@/lib/utils";

/** Site-wide notice set at /admin/settings. Renders nothing when off. */
export async function MaintenanceBanner() {
  const { maintenance } = await getPlatformFlags();
  if (!maintenance.enabled || !maintenance.message) return null;
  const Icon = maintenance.tone === "info" ? Info : AlertTriangle;
  return (
    <div
      role={maintenance.tone === "info" ? "status" : "alert"}
      className={cn(
        "flex items-center justify-center gap-2 border-b px-4 py-2 text-center text-sm font-medium",
        maintenance.tone === "danger"
          ? "border-danger/30 bg-danger-subtle text-danger"
          : maintenance.tone === "warning"
            ? "border-warning/30 bg-warning-subtle text-warning"
            : "border-brand-subtle-border bg-brand-subtle text-brand-text"
      )}
    >
      <Icon className="size-4 shrink-0" aria-hidden />
      <span>{maintenance.message}</span>
    </div>
  );
}

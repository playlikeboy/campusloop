"use client";

import { SecretCrushPanel } from "@/features/dating/components/secret-crush-panel";
import { BOARD_COLUMN, BOARD_INSET } from "@/features/shell/components/board-page";
import { cn } from "@/lib/utils";

export function RequestsClient() {
  return (
    <div className={cn(BOARD_COLUMN, "max-w-lg flex-1 space-y-3 pt-1 pb-4")}>
      <p className={cn("text-sm text-fg-muted", BOARD_INSET)}>
        Add up to 5 people you like. Nobody is told unless they add you too.
      </p>
      <SecretCrushPanel />
    </div>
  );
}

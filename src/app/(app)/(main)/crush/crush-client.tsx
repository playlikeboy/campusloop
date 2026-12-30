"use client";

import { SecretCrushPanel } from "@/features/dating/components/secret-crush-panel";
import { CrushHints } from "@/features/growth/components/crush-hints";
import { BoardPage } from "@/features/shell/components/board-page";

export function CrushClient() {
  return (
    <BoardPage
      title="Secret Crush"
      description="Add up to 5 people you like. Nobody is told unless they add you too."
    >
      <div className="board-stack">
        <SecretCrushPanel />
        <CrushHints />
      </div>
    </BoardPage>
  );
}

"use client";

import { SecretCrushPanel } from "@/components/dating/secret-crush-panel";
import { CrushHints } from "@/components/growth/crush-hints";
import { BoardPage } from "@/components/shells/board-page";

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

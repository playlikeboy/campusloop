"use client";

import Link from "next/link";
import { useEffect } from "react";
import { navPress } from "@/features/shell/lib/nav-utils";
import { CaptionTabMark, captionTabClass } from "@/ui/caption-tab";
import { trackBoardView } from "@/lib/browser/ga4";
import { BOARD_TABS, type BoardTab, boardHref } from "@/features/board/lib/board-tabs";
import { HousingPanel } from "./housing-panel";
import { LostFoundPanel } from "./lost-found-panel";
import { RidesPanel } from "./rides-panel";
import { SellPanel } from "./sell-panel";

interface BoardClientProps {
  tab: BoardTab;
  profileId: string;
  campusId?: string | null;
}

/** Campus board: one page for rides, rooms, lost and found, and buy and sell. */
export function BoardClient({ tab, profileId, campusId }: BoardClientProps) {
  useEffect(() => {
    trackBoardView(tab);
  }, [tab]);

  return (
    <div className="board-bleed-out mx-auto min-h-dvh w-full max-w-5xl space-y-4 pt-3 pb-24">
      <header className="space-y-1">
        <h1 className="text-3xl text-balance text-fg">Campus board</h1>
        <p className="max-w-xl text-sm text-pretty text-fg-muted">
          Rides, rooms, lost things and stuff for sale, posted by students.
        </p>
      </header>

      <nav aria-label="Campus board" className="no-scrollbar -mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        <ul className="flex gap-5">
          {BOARD_TABS.map((item) => {
            const active = item.id === tab;
            return (
              <li key={item.id}>
                <Link
                  href={boardHref(item.id)}
                  scroll={false}
                  onClick={navPress}
                  aria-current={active ? "page" : undefined}
                  className={captionTabClass(active)}
                >
                  {item.label}
                  {active && <CaptionTabMark />}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      {tab === "rides" && <RidesPanel profileId={profileId} />}
      {tab === "housing" && <HousingPanel profileId={profileId} />}
      {tab === "lost-found" && <LostFoundPanel profileId={profileId} campusId={campusId} />}
      {tab === "sell" && <SellPanel profileId={profileId} />}
    </div>
  );
}

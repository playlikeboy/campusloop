"use client";

import { CaptionTabCount, CaptionTabMark, captionTabClass } from "@/components/ui/caption-tab";

export type ProfileTab = "posts" | "photos" | "articles" | "academics" | "clout" | "archived";

export function tabFromParam(param?: string | null): ProfileTab | null {
  if (param === "academics" || param === "notes") return "academics";
  if (param === "articles") return "articles";
  if (param === "photos" || param === "gallery") return "photos";
  if (param === "clout" || param === "perks" || param === "points") return "clout";
  if (param === "archived") return "archived";
  if (param === "posts") return "posts";
  return null;
}

interface ProfileTabBarProps {
  tabs: { id: ProfileTab; label: string; count?: number }[];
  active: ProfileTab;
  onChange: (tab: ProfileTab) => void;
}

/** Caption tabs, the same as the home tabs. They sit on the board and stick under the app bar. */
export function ProfileTabBar({ tabs, active, onChange }: ProfileTabBarProps) {
  return (
    <div className="sticky top-(--app-bar-h) z-20 bg-bg">
      <div role="tablist" aria-label="Profile sections" className="no-scrollbar flex gap-5 overflow-x-auto px-4 sm:px-1">
        {tabs.map((tab) => {
          const isActive = tab.id === active;
          return (
            <button
              key={tab.id}
              id={`profile-tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={isActive}
              aria-controls={isActive ? `profile-panel-${tab.id}` : undefined}
              tabIndex={isActive ? 0 : -1}
              onKeyDown={(e) => {
                if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
                e.preventDefault();
                const i = tabs.findIndex((t) => t.id === tab.id);
                const next = tabs[(i + (e.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length];
                onChange(next.id);
                document.getElementById(`profile-tab-${next.id}`)?.focus();
              }}
              onClick={() => onChange(tab.id)}
              className={captionTabClass(isActive)}
            >
              {tab.label}
              {tab.count ? <CaptionTabCount>{tab.count}</CaptionTabCount> : null}
              {isActive && <CaptionTabMark />}
            </button>
          );
        })}
      </div>
    </div>
  );
}

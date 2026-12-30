"use client";

import { BoardPage } from "@/features/shell/components/board-page";
import { DeviceSection, MoreSection, NotificationsSection } from "./account-section";
import { AppSection, FeedSection, MessagesSection } from "./preferences-sections";
import { ProfileSection } from "./profile-section";
import { SettingsLink, SettingsSection } from "./settings-ui";
import { TelegramSection } from "./telegram-section";

interface SettingsClientProps {
  profile: {
    id: string;
    displayName: string;
    username: string;
    avatarUrl: string | null;
    bio: string | null;
    course: string | null;
    branch: string | null;
    year: number | null;
    role: string;
    points: number;
    institutionName: string | null;
    anonymousUsername?: string | null;
    feedVisibility?: string;
    isVerified?: boolean;
  };
}

/** Settings, grouped: profile, feed, messages, notifications, app, more, this device. */
export function SettingsClient({ profile }: SettingsClientProps) {
  return (
    <BoardPage title="Settings" back={{ href: "/feeds", label: "Back to feed" }}>
      <div className="space-y-6">
        <ProfileSection profile={profile} />
        <SettingsSection id="settings-student-status" title="Student status">
          <SettingsLink
            href="/settings/verify"
            label={profile.isVerified ? "Verified student" : "Verify your student status"}
            description={
              profile.isVerified
                ? "See how you were verified."
                : "Use your college email or the GitHub Student Developer Pack to get the verified badge."
            }
          />
        </SettingsSection>
        <SettingsSection id="settings-plan" title="Plan">
          <SettingsLink
            href="/settings/plan"
            label="Your plan"
            description="Plus or Pro pass, when it ends, receipts and profile themes."
          />
        </SettingsSection>
        <FeedSection initialVisibility={profile.feedVisibility} />
        <MessagesSection />
        <NotificationsSection />
        <TelegramSection />
        <AppSection />
        <MoreSection username={profile.username} />
        <DeviceSection />
      </div>
    </BoardPage>
  );
}

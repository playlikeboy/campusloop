"use client";

import { Button } from "@/components/ui/button";
import { TelegramIcon } from "@/components/ui/social-icons";
import { useTelegramLink } from "@/components/telegram/use-telegram-link";
import { SettingsRow, SettingsSection, SwitchRow } from "./settings-ui";

/** Link @campusloopbot: Loop Points for helping in the group, and optional DM alerts. */
export function TelegramSection() {
  const { status, isLoading, busy, connect, setDmAlerts, disconnect } = useTelegramLink();

  return (
    <SettingsSection id="settings-telegram" title="Telegram">
      {status?.linked ? (
        <>
          <SettingsRow
            label={status.username ? `Linked to @${status.username}` : `Linked to ${status.firstName ?? "Telegram"}`}
            description="You earn Loop Points for helping in the CampusLoop Telegram group."
          >
            <Button type="button" variant="outline" size="sm" loading={busy} onClick={() => void disconnect()}>
              Disconnect
            </Button>
          </SettingsRow>
          <SwitchRow
            label="DM alerts"
            description="New messages, crush matches, Ask messages and invites. Never the message text."
            checked={status.dmAlerts ?? true}
            onChange={(v) => void setDmAlerts(v)}
          />
        </>
      ) : (
        <SettingsRow
          label="Connect Telegram"
          description="Earn Loop Points in the group and get alerts from @campusloopbot."
        >
          <Button type="button" size="sm" loading={busy} disabled={isLoading} onClick={() => void connect()}>
            <TelegramIcon className="size-4" />
            Connect
          </Button>
        </SettingsRow>
      )}
    </SettingsSection>
  );
}

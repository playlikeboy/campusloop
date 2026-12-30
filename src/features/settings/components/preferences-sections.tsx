"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { SegmentedControl } from "@/ui/segmented-control";
import { SEASON_STORAGE } from "@/config/seasons";
import { haptics } from "@/lib/browser/haptics";
import { sounds } from "@/lib/browser/sounds";
import { SettingsRow, SettingsSection, SwitchRow, useLocalPref } from "./settings-ui";

const BOOL = ["true", "false"] as const;
type Visibility = "ALL" | "NON_ANONYMOUS";

function useBoolPref(key: string, fallback: boolean) {
  const [v, set] = useLocalPref(key, fallback ? "true" : "false", BOOL);
  return [v === "true", (next: boolean) => set(next ? "true" : "false")] as const;
}

export function FeedSection({ initialVisibility }: { initialVisibility?: string | null }) {
  const [visibility, setVisibility] = useState<Visibility>(
    initialVisibility === "NON_ANONYMOUS" ? "NON_ANONYMOUS" : "ALL"
  );
  const [scope, setScope] = useLocalPref("campusloop_default_scope", "GLOBAL", ["GLOBAL", "CAMPUS"] as const);
  const [showAi, setShowAi] = useState(true);

  // Read the saved value once; the settings page doesn't pass it down.
  useEffect(() => {
    let alive = true;
    fetch("/api/profile/me")
      .then((r) => (r.ok ? (r.json() as Promise<{ showAiPosts?: boolean }>) : null))
      .then((p) => {
        if (alive && typeof p?.showAiPosts === "boolean") setShowAi(p.showAiPosts);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  async function changeShowAi(next: boolean) {
    setShowAi(next);
    try {
      const res = await fetch("/api/profile/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ showAiPosts: next }),
      });
      if (!res.ok) throw new Error("save failed");
    } catch {
      setShowAi(!next);
      toast.error("Couldn't save this setting. Try again.");
    }
  }

  function broadcast(mode: Visibility) {
    try {
      localStorage.setItem("campusloop_feed_visibility", mode);
    } catch {
      // storage blocked
    }
    window.dispatchEvent(new CustomEvent("campusloop_feed_visibility_change", { detail: mode }));
  }

  async function changeVisibility(mode: Visibility) {
    const previous = visibility;
    setVisibility(mode);
    broadcast(mode);
    try {
      const res = await fetch("/api/profile/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ feedVisibility: mode }),
      });
      if (!res.ok) throw new Error("save failed");
    } catch {
      setVisibility(previous);
      broadcast(previous);
      toast.error("Couldn't save this setting. Try again.");
    }
  }

  return (
    <SettingsSection id="settings-feed" title="Feed">
      <SettingsRow label="Anonymous posts" description="Show or hide anonymous posts and confessions." stack>
        <SegmentedControl<Visibility>
          aria-label="Anonymous posts"
          fullWidth
          value={visibility}
          onChange={changeVisibility}
          options={[
            { value: "ALL", label: "Show" },
            { value: "NON_ANONYMOUS", label: "Hide" },
          ]}
        />
      </SettingsRow>
      <SwitchRow
        label="Show AI posts in my feed"
        description="Posts by CampusLoop's AIs (Byte, Scout, Chai, Dot). They always carry an AI badge."
        checked={showAi}
        onChange={(v) => void changeShowAi(v)}
      />
      <SettingsRow label="Open my feed on" stack>
        <SegmentedControl
          aria-label="Default feed"
          fullWidth
          value={scope}
          onChange={setScope}
          options={[
            { value: "GLOBAL", label: "All colleges" },
            { value: "CAMPUS", label: "My college" },
          ]}
        />
      </SettingsRow>
    </SettingsSection>
  );
}

export function MessagesSection() {
  const [dmScope, setDmScope] = useLocalPref("campusloop_dm_scope", "ALL", [
    "ALL",
    "VERIFIED",
    "MUTUAL",
  ] as const);
  const [online, setOnline] = useBoolPref("campusloop_show_online", true);
  const [receipts, setReceipts] = useBoolPref("campusloop_read_receipts", true);

  return (
    <SettingsSection id="settings-messages" title="Messages">
      <SettingsRow label="Who can message me" stack>
        <SegmentedControl
          aria-label="Who can message me"
          fullWidth
          value={dmScope}
          onChange={setDmScope}
          options={[
            { value: "ALL", label: "Everyone" },
            { value: "VERIFIED", label: "Verified" },
            { value: "MUTUAL", label: "Mutuals" },
          ]}
        />
      </SettingsRow>
      <SwitchRow label="Show when I'm online" checked={online} onChange={setOnline} />
      <SwitchRow
        label="Read receipts"
        description="Let people see when you've read their message."
        checked={receipts}
        onChange={setReceipts}
      />
    </SettingsSection>
  );
}

type Theme = "light" | "dark" | "system";

function applyTheme(theme: Theme) {
  try {
    if (theme === "system") localStorage.removeItem("cl_theme");
    else localStorage.setItem("cl_theme", theme);
  } catch {
    // storage blocked: theme still applies for this visit
  }
  const dark =
    theme === "dark" || (theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dark);
}

export function AppSection() {
  const [theme, setTheme] = useState<Theme>("system");
  const [sound, setSound] = useState(true);
  const [vibrate, setVibrate] = useState(true);
  const [dataSaver, setDataSaver] = useBoolPref("campusloop_data_saver", false);
  const [autoplay, setAutoplay] = useLocalPref("campusloop_autoplay", "wifi", [
    "always",
    "wifi",
    "never",
  ] as const);
  const [reducedMotion, setReducedMotion] = useBoolPref("campusloop_reduced_motion", false);
  const [seasonFx, setSeasonFx] = useLocalPref(SEASON_STORAGE.effects, "on", ["on", "off"] as const);

  useEffect(() => {
    try {
      const saved = localStorage.getItem("cl_theme");
      setTheme(saved === "dark" || saved === "light" ? saved : "system");
    } catch {
      setTheme("system");
    }
    setSound(sounds.isEnabled());
    setVibrate(haptics.isEnabled());
  }, []);

  return (
    <SettingsSection id="settings-app" title="App">
      <SettingsRow label="Theme" stack>
        <SegmentedControl<Theme>
          aria-label="Theme"
          fullWidth
          value={theme}
          onChange={(t) => {
            setTheme(t);
            applyTheme(t);
          }}
          options={[
            { value: "light", label: "Light" },
            { value: "dark", label: "Dark" },
            { value: "system", label: "Auto" },
          ]}
        />
      </SettingsRow>
      <SwitchRow
        label="Sounds"
        description="Small sounds when you like, post or send."
        checked={sound}
        onChange={(v) => {
          setSound(v);
          sounds.setEnabled(v);
          if (v) sounds.ting();
        }}
      />
      <SwitchRow
        label="Vibration"
        description="On phones that support it."
        checked={vibrate}
        onChange={(v) => {
          setVibrate(v);
          haptics.setEnabled(v);
          if (v) haptics.medium();
        }}
      />
      <SwitchRow
        label="Data saver"
        description="Load smaller images on slow networks."
        checked={dataSaver}
        onChange={setDataSaver}
      />
      <SettingsRow label="Play videos automatically" stack>
        <SegmentedControl
          aria-label="Play videos automatically"
          fullWidth
          value={autoplay}
          onChange={setAutoplay}
          options={[
            { value: "wifi", label: "On Wi-Fi" },
            { value: "always", label: "Always" },
            { value: "never", label: "Never" },
          ]}
        />
      </SettingsRow>
      <SwitchRow
        label="Seasonal effects"
        description="Snow and other moving decoration during a season. Season colours stay."
        checked={seasonFx === "on"}
        onChange={(v) => {
          setSeasonFx(v ? "on" : "off");
          // The decoration layer reads this attribute (see the Seasons block in globals.css).
          if (v) document.documentElement.removeAttribute("data-season-fx");
          else document.documentElement.setAttribute("data-season-fx", "off");
        }}
      />
      <SwitchRow
        label="Reduce motion"
        description="Fewer animations."
        checked={reducedMotion}
        onChange={setReducedMotion}
      />
    </SettingsSection>
  );
}

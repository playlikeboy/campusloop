import { privateMetadata } from "@/lib/seo";
import { SettingsClient } from "@/app/(dating)/dating/settings/settings-client";

export const metadata = privateMetadata("Campus Match settings");

export default function MatchingSettingsPage() {
  return <SettingsClient />;
}

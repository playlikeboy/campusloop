import { privateMetadata } from "@/lib/seo";
import { DatingAppClient } from "@/features/dating/components/dating-app-client";

export const metadata = privateMetadata("Campus Match");

export default function MatchingPage() {
  return <DatingAppClient />;
}

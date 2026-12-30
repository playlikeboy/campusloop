import { privateMetadata } from "@/lib/seo";
import { RequestsClient } from "@/features/dating/components/requests-client";

export const metadata = privateMetadata("Secret Crush");

export default function MatchingRequestsPage() {
  return <RequestsClient />;
}

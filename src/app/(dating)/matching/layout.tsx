import { privateMetadata } from "@/lib/seo";
import DatingLayout from "@/app/(dating)/dating/layout";

export const metadata = privateMetadata("Campus Match");

export default function MatchingLayout({ children }: { children: React.ReactNode }) {
  return <DatingLayout>{children}</DatingLayout>;
}

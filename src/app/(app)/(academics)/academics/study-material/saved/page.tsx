import { Suspense } from "react";
import { PageSpinner } from "@/features/shell/components/page-loading";
import { privateMetadata } from "@/lib/seo";
import { SavedMaterialsClient } from "@/features/academics/components/saved-materials-client";

export const metadata = privateMetadata("Saved study material");

export default function SavedAcademicsPage() {
  return (
    <Suspense fallback={<PageSpinner />}>
      <SavedMaterialsClient />
    </Suspense>
  );
}

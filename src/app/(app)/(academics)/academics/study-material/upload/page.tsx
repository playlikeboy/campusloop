import { privateMetadata } from "@/lib/seo";
import { UploadAcademicClient } from "@/features/academics/components/upload/upload-client";

export const metadata = privateMetadata("Upload notes");

export default function UploadAcademicPage() {
  return <UploadAcademicClient />;
}

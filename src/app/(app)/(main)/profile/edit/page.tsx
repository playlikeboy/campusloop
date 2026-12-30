import { privateMetadata } from "@/lib/seo";
import { EditProfileClient } from "@/features/profile/components/edit/edit-profile-client";

export const metadata = privateMetadata("Edit profile");

export default function EditProfilePage() {
  return <EditProfileClient />;
}

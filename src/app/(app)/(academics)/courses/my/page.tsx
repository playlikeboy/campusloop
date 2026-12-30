import { redirect } from "next/navigation";
import { MyLearningClient } from "@/features/courses/components/my-learning-client";
import { currentProfile } from "@/server/courses/server";
import { privateMetadata } from "@/lib/seo";

export const dynamic = "force-dynamic";
export const metadata = privateMetadata("My learning");

export default async function MyLearningPage() {
  if (!(await currentProfile())) redirect("/sign-in?returnTo=/courses/my");
  return <MyLearningClient />;
}

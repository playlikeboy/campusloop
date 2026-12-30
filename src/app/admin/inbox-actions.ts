"use server";

import { revalidatePath } from "next/cache";
import { institutionRequests } from "@/server/db/schema";
import { requireAdminProfile } from "./_lib/guard";
import { hubRequestWhere } from "./_lib/inbox";

/** Approve or decline a "request my college hub" submission from the inbox. */
export async function decideHubRequest(id: string, decision: "APPROVED" | "REJECTED") {
  const { db } = await requireAdminProfile();
  await db.update(institutionRequests).set({ status: decision }).where(hubRequestWhere(id));
  revalidatePath("/admin");
}

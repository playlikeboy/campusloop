import { ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { hexclaveServerApp } from "@/server/auth/hexclave";
import { privateMetadata } from "@/lib/seo";
import { isVerifiedAdminUser } from "@/server/admin/session";
import { AdminLoginForm } from "@/features/admin/components/login-form";

export const metadata: Metadata = privateMetadata("Admin sign in");

export default async function AdminLoginPage() {
  const user = await hexclaveServerApp.getUser();
  if (user && isVerifiedAdminUser(user)) {
    redirect("/admin");
  }

  return (
    <main className="app-surface flex min-h-dvh flex-col items-center justify-center bg-bg px-4 py-12">
      <div className="board-sheet w-full max-w-sm p-6 shadow-sticker">
        <div className="space-y-2 text-center">
          <div className="mx-auto flex size-11 items-center justify-center rounded-full bg-brand-subtle text-brand-text">
            <ShieldCheck className="size-5" aria-hidden />
          </div>
          <h1 className="text-3xl text-fg">Admin sign in</h1>
          <p className="text-sm text-fg-muted">Only CampusLoop staff accounts can open the admin console.</p>
        </div>
        <div className="mt-6">
          <AdminLoginForm />
        </div>
      </div>
    </main>
  );
}

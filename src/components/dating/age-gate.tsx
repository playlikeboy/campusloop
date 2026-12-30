"use client";

import { BookOpen, Sprout, Users } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { type AgeStatus, ageStatus } from "@/lib/age";

interface AgeGateProps {
  /** From `currentAgeStatus`; an adult never sees this. */
  status: Exclude<AgeStatus, "adult">;
  /** "Campus Match" or "Secret Crush". */
  feature: string;
}

/**
 * Shown by the server in place of Campus Match and Secret Crush. The API checks
 * the same thing, so this only explains it and asks for a missing birth date.
 */
export function AgeGate({ status, feature }: AgeGateProps) {
  return status === "minor" ? <UnderAge feature={feature} /> : <AskBirthDate feature={feature} />;
}

function UnderAge({ feature }: { feature: string }) {
  return (
    <EmptyState
      bordered
      icon={Sprout}
      title={`${feature} opens when you turn 18`}
      description="It is for adults only. Free courses and communities are open to you now."
      action={
        <div className="flex flex-col items-center gap-3">
          <div className="flex flex-wrap justify-center gap-2">
            <Button asChild>
              <Link href="/courses">
                <BookOpen aria-hidden="true" />
                Browse courses
              </Link>
            </Button>
            <Button asChild variant="outline">
              <Link href="/communities">
                <Users aria-hidden="true" />
                Find a community
              </Link>
            </Button>
          </div>
          <p className="text-sm text-fg-muted">
            Is your birth date wrong? Write to{" "}
            <a href="mailto:support@campusloop.space" className="font-medium text-brand-text underline">
              support@campusloop.space
            </a>
            .
          </p>
        </div>
      }
    />
  );
}

function AskBirthDate({ feature }: { feature: string }) {
  const router = useRouter();
  const [dob, setDob] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isRefreshing, startRefresh] = useTransition();

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (ageStatus(dob) === "unknown") {
      setError("Enter your full birth date.");
      return;
    }
    setError(null);
    setIsSaving(true);
    try {
      const res = await fetch("/api/profile/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        // Private, because this screen promises that other people won't see it.
        body: JSON.stringify({ dob, isDobPrivate: true }),
      });
      if (!res.ok) throw new Error();
      // The server decides what comes next from the saved date.
      startRefresh(() => router.refresh());
    } catch {
      toast.error("Couldn't save. Check your connection and try again.");
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <form onSubmit={save} noValidate className="mx-auto w-full max-w-lg space-y-5 board-sheet p-5 sm:p-6">
      <div className="space-y-1">
        <h2 className="text-xl text-fg">When were you born?</h2>
        <p className="text-sm text-fg-muted">
          {feature} is for people aged 18 and over, so we need your birth date to check. We don't show it to
          anyone.
        </p>
      </div>
      <FormField
        label="Birth date"
        required
        error={error}
        hint="Check it before you save. If it says you are under 18, you can't change it here."
      >
        <Input
          type="date"
          autoComplete="bday"
          value={dob}
          max={new Date().toISOString().slice(0, 10)}
          onChange={(e) => setDob(e.target.value)}
        />
      </FormField>
      <Button type="submit" className="w-full" loading={isSaving || isRefreshing}>
        Save and continue
      </Button>
    </form>
  );
}

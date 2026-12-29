"use client";

import { Camera } from "lucide-react";
import type * as React from "react";
import { useState } from "react";
import { AvatarPicker } from "@/components/profile/avatar-picker";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { VerifiedSticker } from "@/components/ui/stickers";
import { CollegePicker, type PickedCollege } from "@/components/trust/college-picker";
import { cn, initialOf } from "@/lib/utils";
import { CampusPicker } from "./onboarding-campus-picker";
import { PROSPECTIVE_FIELDS, PROSPECTIVE_STAGES } from "./onboarding-options";

export interface OnboardingValues {
  displayName: string;
  username: string;
  avatarUrl: string;
  /** Year of study, or null when the student skips it. */
  year: number | null;
  interests: string[];
  fieldOfInterest: string;
  prospectiveStage: string;
  dreamCampusIds: string[];
  /** The college an unverified member picks. Verified students get theirs from the email. */
  college: PickedCollege | null;
  /**
   * Members only. "college" picks a college; "aspirant" (preparing for college)
   * and "learner" (just here to learn) join Campus Preview instead.
   */
  collegeStatus: CollegeStatus;
}

export type CollegeStatus = "college" | "aspirant" | "learner";

const COLLEGE_STATUS_OPTIONS: { value: CollegeStatus; label: string; hint: string }[] = [
  { value: "college", label: "I'm in college", hint: "Join your campus and see what it's posting." },
  { value: "aspirant", label: "Preparing for college", hint: "Pick your dream colleges and hear from their students." },
  { value: "learner", label: "Just here to learn", hint: "Free courses. Add a college any time." },
];

export interface StepProps {
  values: OnboardingValues;
  set: <K extends keyof OnboardingValues>(key: K, value: OnboardingValues[K]) => void;
  /** Aspirant fields (stage, field, dream campuses) instead of year of study. */
  isViewer: boolean;
  /** Signed up without a verified college email: picks their college here. */
  isMember?: boolean;
}

export const YEARS = [1, 2, 3, 4, 5] as const;

function ChoiceGroup({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-semibold text-fg">
        {label}
        {hint && <span className="ml-1.5 font-normal text-fg-muted">{hint}</span>}
      </legend>
      <div className="flex flex-wrap gap-2">{children}</div>
    </fieldset>
  );
}

/**
 * Screen 1: who you are. Name and username come from the sign-up account and
 * the college comes from the email. A character avatar is already picked for
 * anyone without a photo, so most students only tap their year and Continue.
 */
export function StepYou({
  values,
  set,
  isViewer,
  isMember = false,
  collegeName,
  avatarSrc,
  nameError,
  usernameHint,
  usernameInvalid,
  uploading,
  onPickPhoto,
  compact = false,
}: StepProps & {
  /** Course arrivals: just the name and username, with the picture behind a button. */
  compact?: boolean;
  collegeName: string | null;
  avatarSrc: string;
  nameError?: string;
  usernameHint: React.ReactNode;
  usernameInvalid: boolean;
  uploading: boolean;
  onPickPhoto: () => void;
}) {
  const [pickingLook, setPickingLook] = useState(false);
  const isLearner = isMember && values.collegeStatus === "learner";
  const nameFields = (
    <div className="grid gap-4 sm:grid-cols-2">
      <FormField label="Your name" required error={nameError}>
        <Input
          value={values.displayName}
          onChange={(e) => set("displayName", e.target.value)}
          placeholder="Aarav Sharma"
          autoComplete="name"
          required
        />
      </FormField>

      <FormField label="Username" required hint={usernameHint}>
        <div className="relative">
          <span
            className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-base text-fg-subtle"
            aria-hidden="true"
          >
            @
          </span>
          <Input
            value={values.username}
            onChange={(e) => set("username", e.target.value)}
            placeholder="aarav_sharma"
            autoComplete="username"
            autoCapitalize="none"
            required
            aria-invalid={usernameInvalid || undefined}
            className="pl-8"
          />
        </div>
      </FormField>
    </div>
  );
  const avatarPicker = (
    <AvatarPicker
      heading="Pick your look"
      helper="You can change it any time."
      value={values.avatarUrl}
      onChange={(url) => set("avatarUrl", url)}
      onUpload={onPickPhoto}
      uploading={uploading}
    />
  );

  if (compact) {
    return (
      <div className="space-y-5">
        {nameFields}
        <div className="flex items-center gap-3">
          <Avatar className="size-12">
            <AvatarImage src={avatarSrc} className="object-cover" alt="" />
            <AvatarFallback className="bg-brand-subtle font-bold text-brand-text">
              {initialOf(values.displayName)}
            </AvatarFallback>
          </Avatar>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            aria-expanded={pickingLook}
            onClick={() => setPickingLook((open) => !open)}
          >
            {pickingLook ? "Keep this picture" : "Change picture"}
          </Button>
        </div>
        {pickingLook && avatarPicker}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-4">
        <button
          type="button"
          onClick={onPickPhoto}
          className="relative shrink-0 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-bg"
          aria-label="Upload my own photo"
        >
          <Avatar className="size-16">
            <AvatarImage src={avatarSrc} className="object-cover" alt="" />
            <AvatarFallback className="bg-brand-subtle text-xl font-bold text-brand-text">
              {initialOf(values.displayName)}
            </AvatarFallback>
          </Avatar>
          <span className="absolute -right-1 -bottom-1 grid size-7 place-items-center rounded-full bg-brand text-brand-fg shadow-sticker">
            <Camera className="size-3.5" aria-hidden="true" />
          </span>
        </button>
        <div className="min-w-0 space-y-1.5">
          {collegeName ? (
            <VerifiedSticker variant="flat" size="sm" label="Your college" college={collegeName} />
          ) : (
            <p className="text-sm font-semibold text-fg">
              {isLearner ? "Learner" : isViewer ? "Campus Preview" : "Member"}
            </p>
          )}
          <p className="text-sm text-fg-muted">
            {uploading
              ? "Uploading your photo…"
              : collegeName
                ? "We matched you from your college email."
                : isLearner
                  ? "Learn now, add your college any time."
                  : isViewer
                    ? "Look around now, join your college later."
                  : "Verify your student status any time to get the verified badge."}
          </p>
        </div>
      </div>

      {avatarPicker}

      {nameFields}

      {isMember && (
        <fieldset className="space-y-2">
          <legend className="text-sm font-semibold text-fg">Where are you right now?</legend>
          <div className="grid gap-2">
            {COLLEGE_STATUS_OPTIONS.map((option) => {
              const checked = values.collegeStatus === option.value;
              return (
                <label
                  key={option.value}
                  className={cn(
                    "flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border p-3 transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
                    checked ? "border-brand bg-brand-subtle" : "border-border bg-surface hover:bg-surface-muted"
                  )}
                >
                  <input
                    type="radio"
                    name="collegeStatus"
                    value={option.value}
                    checked={checked}
                    onChange={() => set("collegeStatus", option.value)}
                    className="mt-0.5 size-4 shrink-0 accent-brand"
                  />
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-fg">{option.label}</span>
                    <span className="block text-sm text-fg-muted">{option.hint}</span>
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>
      )}

      {isMember && values.collegeStatus === "college" && (
        <CollegePicker
          value={values.college}
          onChange={(college) => set("college", college)}
          hint="You'll join it as an unverified member. You can verify later."
        />
      )}

      {isLearner ? null : isViewer ? (
        <>
          <ChoiceGroup label="What stage are you at?">
            {PROSPECTIVE_STAGES.map((stage) => (
              <Chip
                key={stage}
                selected={values.prospectiveStage === stage}
                onSelectedChange={() => set("prospectiveStage", stage)}
              >
                {stage}
              </Chip>
            ))}
          </ChoiceGroup>
          <ChoiceGroup label="What do you want to study?">
            {PROSPECTIVE_FIELDS.map((field) => (
              <Chip
                key={field}
                selected={values.fieldOfInterest === field}
                onSelectedChange={() => set("fieldOfInterest", field)}
              >
                {field}
              </Chip>
            ))}
          </ChoiceGroup>
          <CampusPicker selectedIds={values.dreamCampusIds} onChange={(ids) => set("dreamCampusIds", ids)} />
        </>
      ) : (
        <ChoiceGroup label="Which year are you in?" hint="Optional">
          {YEARS.map((y) => (
            <Chip
              key={y}
              selected={values.year === y}
              onSelectedChange={(on) => set("year", on ? y : null)}
              className="min-w-14 justify-center"
            >
              {y === 5 ? "5+" : `Year ${y}`}
            </Chip>
          ))}
        </ChoiceGroup>
      )}
    </div>
  );
}

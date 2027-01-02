"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useProfile } from "@/features/session/hooks/use-profile";
import type { SocialLinks } from "@/lib/account/social-links";
import { uploadImageToImgBB } from "@/features/media/lib/upload";
import { validateDisplayName, validateUsername } from "@/lib/account/validation";
import { socialLinksProblem } from "@/features/profile/lib/social-links-problem";
import { MAX_GALLERY_PHOTOS } from "@/features/profile/components/edit/gallery-section";

export type Gender = "MALE" | "FEMALE" | "OTHER";

export interface EditProfileValues {
  displayName: string;
  username: string;
  headline: string;
  /** null until the student picks one; never guessed. */
  gender: Gender | null;
  dob: string;
  isDobPrivate: boolean;
  course: string;
  branch: string;
  /** null until the student picks one; never guessed. */
  year: number | null;
  bio: string;
  avatarUrl: string;
  bannerUrl: string;
  anonUsername: string;
  photos: string[];
  interests: string[];
  socialLinks: SocialLinks;
}

const EMPTY: EditProfileValues = {
  displayName: "",
  username: "",
  headline: "",
  gender: null,
  dob: "",
  isDobPrivate: true,
  course: "",
  branch: "",
  year: null,
  bio: "",
  avatarUrl: "",
  bannerUrl: "",
  anonUsername: "",
  photos: [],
  interests: [],
  socialLinks: { platforms: {}, custom: [] },
};

/** State, uploads and save for the edit profile form. */
export function useEditProfileForm() {
  const router = useRouter();
  const { profile, isLoading, error: loadError, mutate } = useProfile();
  const [values, setValues] = useState<EditProfileValues>(EMPTY);
  const [isSaving, setIsSaving] = useState(false);
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  // The profile refetches whenever the tab regains focus (a file picker is enough); that must not undo typing.
  const isDirty = useRef(false);

  useEffect(() => {
    if (!profile || isDirty.current) return;
    const stored = profile.socialLinks;
    setValues({
      displayName: profile.displayName || "",
      username: profile.username || "",
      headline: profile.headline || "",
      gender: (profile.gender as Gender | null) ?? null,
      dob: profile.dob || "",
      // Without a saved birthday the stored "false" is only the column's default, so a first birthday starts hidden.
      isDobPrivate: profile.dob ? Boolean(profile.isDobPrivate) : true,
      course: profile.course || "",
      branch: profile.branch || "",
      year: profile.year || null,
      bio: profile.bio || "",
      avatarUrl: profile.avatarUrl || "",
      bannerUrl: profile.bannerUrl || "",
      anonUsername: profile.anonymousUsername || "",
      photos: profile.photos || [],
      interests: profile.interests || [],
      socialLinks: { platforms: { ...stored?.platforms }, custom: [...(stored?.custom ?? [])] },
    });
  }, [profile]);

  function set<K extends keyof EditProfileValues>(key: K, value: EditProfileValues[K]) {
    isDirty.current = true;
    setValues((prev) => ({ ...prev, [key]: value }));
  }

  async function addGalleryPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (values.photos.length >= MAX_GALLERY_PHOTOS) {
      toast.error(`You can add up to ${MAX_GALLERY_PHOTOS} photos. Remove one first.`);
      return;
    }
    isDirty.current = true;
    const localUrl = URL.createObjectURL(file);
    setValues((prev) => ({ ...prev, photos: [...prev.photos, localUrl] }));
    setIsUploadingPhoto(true);
    try {
      const res = await uploadImageToImgBB(file);
      const url = res.displayUrl || res.url;
      setValues((prev) => ({ ...prev, photos: prev.photos.map((u) => (u === localUrl ? url : u)) }));
    } catch (err) {
      setValues((prev) => ({ ...prev, photos: prev.photos.filter((u) => u !== localUrl) }));
      toast.error(err instanceof Error ? err.message : "Couldn't upload the photo. Try a smaller image.");
    } finally {
      setIsUploadingPhoto(false);
    }
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const nameCheck = validateDisplayName(values.displayName);
    if (!nameCheck.isValid) return setError(nameCheck.error || "Add your name.");
    const userCheck = validateUsername(values.username, profile?.username);
    if (!userCheck.isValid) return setError(userCheck.error || "Pick a valid username.");
    const linkProblem = socialLinksProblem(values.socialLinks);
    if (linkProblem) return setError(linkProblem);

    setIsSaving(true);
    try {
      const v = values;
      const res = await fetch("/api/profile/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName: v.displayName.trim(),
          username: v.username.trim().toLowerCase(),
          headline: v.headline.trim(),
          ...(v.gender ? { gender: v.gender } : {}),
          dob: v.dob || null,
          isDobPrivate: v.isDobPrivate,
          course: v.course.trim(),
          branch: v.branch.trim(),
          ...(v.year ? { year: v.year } : {}),
          bio: v.bio.trim(),
          avatarUrl: v.avatarUrl,
          bannerUrl: v.bannerUrl,
          photos: v.photos,
          interests: v.interests,
          socialLinks: v.socialLinks,
          anonymousUsername: v.anonUsername ? v.anonUsername.trim().toLowerCase().replace(/^@/, "") : null,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error || "Couldn't save your profile. Try again.");
      toast.success("Profile saved");
      isDirty.current = false;
      await mutate();
      router.push("/profile");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save your profile. Try again.");
    } finally {
      setIsSaving(false);
    }
  }

  return {
    values,
    set,
    savedUsername: profile?.username ?? null,
    isLoading,
    loadFailed: Boolean(loadError) && !profile,
    reload: () => void mutate().catch(() => undefined),
    isSaving,
    isUploadingPhoto,
    error,
    galleryInputRef,
    addGalleryPhoto,
    removeGalleryPhoto: (i: number) => {
      isDirty.current = true;
      setValues((prev) => ({ ...prev, photos: prev.photos.filter((_, j) => j !== i) }));
    },
    save,
  };
}

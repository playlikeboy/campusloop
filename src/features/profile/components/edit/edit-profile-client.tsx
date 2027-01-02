"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import { UnsplashImagePicker } from "@/features/media/components/unsplash-image-picker";
import { AvatarPicker } from "@/features/profile/components/avatar-picker";
import { SocialLinksEditor } from "@/features/profile/components/social-links-editor";
import { BoardPage } from "@/features/shell/components/board-page";
import { Button } from "@/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/ui/dialog";
import { EmptyState } from "@/ui/empty-state";
import { ImageCropModal } from "@/features/media/components/image-crop-modal";
import { Skeleton } from "@/ui/skeleton";
import { isUsernameBlocking } from "@/features/profile/components/username-status";
import { useUsernameAvailability } from "@/features/profile/hooks/use-username-availability";
import { validateDisplayName, validateUsername } from "@/lib/account/validation";
import { AboutSection } from "./about-section";
import { GallerySection } from "./gallery-section";
import { PhotoSection } from "./photo-section";
import { useEditProfileForm } from "@/features/profile/hooks/use-edit-profile-form";

const IMAGE_TYPES = "image/jpeg,image/png,image/webp,image/gif";
type CropMode = "avatar" | "banner";

export function EditProfileClient() {
  const {
    values,
    set,
    savedUsername,
    addGalleryPhoto,
    error,
    galleryInputRef,
    isLoading,
    loadFailed,
    reload,
    isSaving,
    isUploadingPhoto,
    removeGalleryPhoto,
    save,
  } = useEditProfileForm();
  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const bannerInputRef = useRef<HTMLInputElement | null>(null);
  const [crop, setCrop] = useState<{ url: string; mode: CropMode } | null>(null);
  const [coverPickerOpen, setCoverPickerOpen] = useState(false);
  const [avatarPickerOpen, setAvatarPickerOpen] = useState(false);

  const nameCheck = values.displayName ? validateDisplayName(values.displayName) : null;
  const userCheck = values.username ? validateUsername(values.username, savedUsername) : null;
  const usernameStatus = useUsernameAvailability(values.username);

  function readFile(e: React.ChangeEvent<HTMLInputElement>, mode: CropMode) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => typeof reader.result === "string" && setCrop({ url: reader.result, mode });
    reader.onerror = () => toast.error("Couldn't read that image. Try a JPG or PNG.");
    reader.readAsDataURL(file);
  }

  function cropCurrent(mode: CropMode) {
    const url = mode === "avatar" ? values.avatarUrl : values.bannerUrl;
    if (url) setCrop({ url, mode });
    else (mode === "avatar" ? avatarInputRef : bannerInputRef).current?.click();
  }

  if (isLoading) {
    return (
      <div className="mx-auto w-full max-w-2xl space-y-4 pt-4" aria-busy="true">
        <Skeleton className="h-48 rounded-lg" />
        <Skeleton className="h-11 rounded-md" />
        <Skeleton className="h-11 rounded-md" />
      </div>
    );
  }

  // Never show an empty form here: saving it would wipe the real profile.
  if (loadFailed) {
    return (
      <BoardPage title="Edit profile" back={{ href: "/profile", label: "Back to profile" }}>
        <EmptyState
          bordered
          title="Couldn't load your profile"
          description="Check your connection and try again."
          action={<Button onClick={reload}>Try again</Button>}
        />
      </BoardPage>
    );
  }

  const blocked =
    isSaving ||
    isUploadingPhoto ||
    Boolean(nameCheck && !nameCheck.isValid) ||
    Boolean(userCheck && !userCheck.isValid) ||
    isUsernameBlocking(usernameStatus);

  return (
    <BoardPage title="Edit profile" back={{ href: "/profile", label: "Back to profile" }}>
      <input
        ref={avatarInputRef}
        type="file"
        accept={IMAGE_TYPES}
        className="hidden"
        onChange={(e) => readFile(e, "avatar")}
      />
      <input
        ref={bannerInputRef}
        type="file"
        accept={IMAGE_TYPES}
        className="hidden"
        onChange={(e) => readFile(e, "banner")}
      />
      <input
        ref={galleryInputRef}
        type="file"
        accept={IMAGE_TYPES}
        className="hidden"
        onChange={addGalleryPhoto}
      />

      <form onSubmit={save} className="board-stack" noValidate>
        <PhotoSection
          avatarUrl={values.avatarUrl}
          bannerUrl={values.bannerUrl}
          displayName={values.displayName}
          username={values.username}
          onUploadAvatar={() => avatarInputRef.current?.click()}
          onCropAvatar={() => cropCurrent("avatar")}
          onCartoonAvatar={() => setAvatarPickerOpen(true)}
          onUploadBanner={() => bannerInputRef.current?.click()}
          onCropBanner={() => cropCurrent("banner")}
          onPickBanner={() => setCoverPickerOpen(true)}
        />

        <AboutSection
          values={values}
          set={set}
          nameError={nameCheck && !nameCheck.isValid ? nameCheck.error : undefined}
          usernameStatus={usernameStatus}
        />

        <div className="board-sheet p-4 sm:p-5">
          <GallerySection
            photos={values.photos}
            isUploading={isUploadingPhoto}
            onAdd={() => galleryInputRef.current?.click()}
            onRemove={removeGalleryPhoto}
          />
        </div>

        <div className="board-sheet p-4 sm:p-5">
          <SocialLinksEditor value={values.socialLinks} onChange={(v) => set("socialLinks", v)} />
        </div>

        <div className="sticky bottom-[calc(var(--nav-mobile-h)+env(safe-area-inset-bottom))] z-10 space-y-2 board-sheet p-3 shadow-sm lg:bottom-4">
          {error && (
            <p className="text-sm text-danger" role="alert">
              {error}
            </p>
          )}
          <Button type="submit" className="w-full" loading={isSaving} disabled={blocked}>
            Save profile
          </Button>
        </div>
      </form>

      {crop && (
        <ImageCropModal
          isOpen
          onClose={() => setCrop(null)}
          imageUrl={crop.url}
          mode={crop.mode}
          onCropComplete={(url) => set(crop.mode === "avatar" ? "avatarUrl" : "bannerUrl", url)}
        />
      )}
      <Dialog open={avatarPickerOpen} onOpenChange={setAvatarPickerOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Pick your look</DialogTitle>
            <DialogDescription>Tap one, then save your profile.</DialogDescription>
          </DialogHeader>
          <AvatarPicker value={values.avatarUrl} onChange={(url) => set("avatarUrl", url)} />
          <Button type="button" className="mt-4 w-full" onClick={() => setAvatarPickerOpen(false)}>
            Done
          </Button>
        </DialogContent>
      </Dialog>
      <UnsplashImagePicker
        isOpen={coverPickerOpen}
        onClose={() => setCoverPickerOpen(false)}
        onSelect={(photo) => set("bannerUrl", photo.url)}
        defaultQuery="campus"
        title="Pick a cover photo"
      />
    </BoardPage>
  );
}

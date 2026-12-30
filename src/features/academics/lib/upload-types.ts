export type AttachmentType =
  | "PDF"
  | "PPT"
  | "DOCX"
  | "IMAGE"
  | "DRIVE"
  | "LINK"
  | "VIDEO"
  | "HTML"
  | "CODE"
  | "OTHER";

export interface UploadAttachmentItem {
  id: string;
  title: string;
  url: string;
  type: AttachmentType;
  sizeBytes?: number;
  fileName?: string;
  status: "ready" | "uploading" | "error";
  uploadProgress?: number;
  error?: string;
  /** Shown under the video in the Udemy-style course player. */
  notes?: string;
  previewImage?: string;
  previewSiteName?: string;
}

export interface UploadModuleItem {
  id: string;
  title: string;
  description: string;
  attachments: UploadAttachmentItem[];
}

export interface LinkDraft {
  isOpen: boolean;
  url: string;
  title: string;
  isFetchingPreview: boolean;
}

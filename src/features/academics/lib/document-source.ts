import { getYoutubeEmbedInfo } from "@/lib/academics/youtube";

/** What a study material link points at. It decides how the reader shows it. */
export type DocumentKind = "video" | "page" | "site" | "folder" | "circuit" | "document" | "empty";

/** Google's viewer reads most files; the browser's own viewer is faster but some hosts force a download. */
export type ViewerEngine = "google" | "native";
export type FolderLayout = "grid" | "list";

export interface DocumentSource {
  kind: DocumentKind;
  /** Address for the frame. Null when the file cannot be shown on the page. */
  embedUrl: string | null;
  /** Address people should open or copy. */
  openUrl: string;
  videoId: string | null;
  playlistId: string | null;
  /** True when the reader may swap between Google's viewer and the browser's. */
  canSwitchEngine: boolean;
}

interface DescribeOptions {
  type?: string | null;
  title?: string;
  engine?: ViewerEngine;
  folderLayout?: FolderLayout;
}

const YOUTUBE = /(?:youtube\.com|youtu\.be)/i;
const DRIVE_FOLDER =
  /(?:drive\.google\.com\/(?:drive\/(?:u\/\d+\/)?)?folders\/|embeddedfolderview\?id=)([a-zA-Z0-9_-]+)/i;
const DRIVE_FILE = /(?:drive\.google\.com\/(?:file\/d\/|open\?id=))([a-zA-Z0-9_-]+)/i;
const OFFICE_FILE = /\.(docx?|pptx?|xlsx?)$/i;
const HTML_FILE = /\.html?($|\?)/i;
const EXTENSION = /\.([a-z0-9]{2,5})(?:$|[?#])/i;
/** Seeded folders use ids like `campusloop-dsa`, which Google cannot open. */
const PLACEHOLDER_FOLDER = "campusloop-";

function folderUrl(rawUrl: string): string | null {
  const id = rawUrl.match(DRIVE_FOLDER)?.[1];
  return id ? `https://drive.google.com/drive/folders/${id}` : null;
}

function documentEmbedUrl(rawUrl: string, engine: ViewerEngine): string {
  const lower = rawUrl.toLowerCase();
  if (lower.includes("drive.google.com")) {
    const fileId = rawUrl.match(DRIVE_FILE)?.[1];
    if (fileId) return `https://drive.google.com/file/d/${fileId}/preview`;
    return rawUrl.replace(/\/view(\?.*)?$/, "/preview").replace(/\/edit(\?.*)?$/, "/preview");
  }
  const isPdf = lower.includes(".pdf");
  // raw.githubusercontent.com sends PDFs as attachments, so a frame would start a download.
  if (engine === "native" && isPdf && !lower.includes("raw.githubusercontent.com")) {
    return `${rawUrl}#toolbar=1&navpanes=1&scrollbar=1&view=FitH`;
  }
  if (engine === "google" || isPdf || OFFICE_FILE.test(rawUrl)) {
    return `https://docs.google.com/viewer?url=${encodeURIComponent(rawUrl)}&embedded=true`;
  }
  return rawUrl;
}

/** Work out what a link is and how to show it on the page. */
export function describeDocument(url: string | null | undefined, options: DescribeOptions = {}): DocumentSource {
  const { type, title = "", engine = "google", folderLayout = "grid" } = options;
  const rawUrl = (url ?? "").trim();
  const lower = rawUrl.toLowerCase();
  const base: DocumentSource = {
    kind: "empty",
    embedUrl: null,
    openUrl: rawUrl,
    videoId: null,
    playlistId: null,
    canSwitchEngine: false,
  };

  if (lower.endsWith(".ms14") || title.toLowerCase().includes("multisim")) return { ...base, kind: "circuit" };
  if (!rawUrl) return base;

  if (YOUTUBE.test(rawUrl)) {
    const { videoId, playlistId, embedUrl } = getYoutubeEmbedInfo(rawUrl);
    return { ...base, kind: "video", videoId, playlistId, embedUrl };
  }

  const folder = folderUrl(rawUrl);
  if (folder) {
    const id = folder.split("/").pop() ?? "";
    const embedUrl = id.startsWith(PLACEHOLDER_FOLDER)
      ? null
      : `https://drive.google.com/embeddedfolderview?id=${id}#${folderLayout}`;
    return { ...base, kind: "folder", openUrl: folder, embedUrl };
  }

  if (type === "HTML" || lower.includes("/api/files/r2/academic-html/") || HTML_FILE.test(rawUrl)) {
    return { ...base, kind: "page", embedUrl: rawUrl };
  }

  const isDrive = lower.includes("drive.google.com");
  const isPdf = lower.includes(".pdf");
  const isSite =
    lower.includes("sites.google.com") ||
    (lower.startsWith("http") && !isDrive && !isPdf && !OFFICE_FILE.test(rawUrl));
  // Google's viewer prints a website's source, so sites load straight in the frame.
  if (isSite) return { ...base, kind: "site", embedUrl: rawUrl };

  // Our own files support range requests, so the browser's viewer opens them at full size.
  const isOwnFile = isPdf && lower.includes("/api/files/r2/");
  return {
    ...base,
    kind: "document",
    embedUrl: documentEmbedUrl(rawUrl, isOwnFile ? "native" : engine),
    canSwitchEngine: isPdf && !isDrive && !isOwnFile,
  };
}

/** Address that gives people the file itself. Folders open in Drive because Drive cannot zip them by link. */
export function downloadUrl(url: string): string {
  const rawUrl = url.trim();
  const folder = folderUrl(rawUrl);
  if (folder) return folder;
  const fileId = rawUrl.match(DRIVE_FILE)?.[1];
  return fileId ? `https://drive.google.com/uc?export=download&id=${fileId}` : rawUrl;
}

/** File name for a download, with the extension the link really has. */
export function downloadName(url: string, subjectCode: string, title: string): string {
  const path = url.split(/[?#]/)[0].split("/").pop() ?? "";
  const extension = path.match(EXTENSION)?.[1]?.toLowerCase() ?? "pdf";
  return `${subjectCode}_${title.replace(/[^a-zA-Z0-9_-]/g, "_")}.${extension}`;
}

/** Start the download. Files on other sites open in a new tab, because browsers ignore `download` there. */
export function startDownload(url: string, name: string): void {
  const link = document.createElement("a");
  link.href = downloadUrl(url);
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
}

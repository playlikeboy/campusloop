import { randomUUID } from "node:crypto";
import { type NextRequest, NextResponse } from "next/server";
import { putR2Object } from "@/server/platform/r2";
import { getCachedAuthUser, getCachedBareProfile } from "@/server/platform/server-cache";
import { requireCapability } from "@/server/auth/trust-server";
import { storedType } from "@/lib/content/file-types";
import { timingSafeCompare } from "@/server/security/timing";

export const dynamic = "force-dynamic";

const IMGBB_API_KEY = process.env.NEXT_PUBLIC_IMGBB_API_KEY || process.env.IMGBB_API_KEY || "";
const UPLOAD_API_KEY = process.env.UPLOAD_API_KEY || process.env.ADMIN_PASSKEY || "";


function sanitizeFilename(rawName: string): string {
  const base = rawName.split(/[/\\]/).pop() || "upload";
  const cleaned = base
    .replace(/[^\w.-]/g, "_")
    .replace(/\.{2,}/g, ".")
    .replace(/^\.+/, "")
    .slice(0, 80);
  return cleaned || "upload";
}

export async function POST(req: NextRequest) {
  try {
    let user: { id: string } | null = null;

    // 1. Support API authorization via Bearer token, x-api-key, or x-admin-passkey
    const authHeader = req.headers.get("authorization") || "";
    const apiKeyHeader =
      req.headers.get("x-api-key") ||
      req.headers.get("x-admin-key") ||
      req.headers.get("x-admin-passkey") ||
      "";
    const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : authHeader.trim();

    if (
      (UPLOAD_API_KEY && timingSafeCompare(token, UPLOAD_API_KEY)) ||
      (UPLOAD_API_KEY && timingSafeCompare(apiKeyHeader, UPLOAD_API_KEY))
    ) {
      user = { id: "admin_api_user" };
    }

    // 2. If no API key, check session via Hexclave safely
    if (!user) {
      try {
        const hexclaveUser = await getCachedAuthUser();
        if (hexclaveUser?.id) {
          user = { id: hexclaveUser.id };
        }
      } catch {
        user = null;
      }
    }

    if (!user) {
      return NextResponse.json({ error: "Please sign in to upload files" }, { status: 401 });
    }

    // Unverified members upload only while /admin/access allows it. Someone
    // still in onboarding has no profile yet and can always set an avatar.
    if (user.id !== "admin_api_user") {
      const uploader = await getCachedBareProfile(user.id);
      if (uploader) {
        const capabilityBlocked = await requireCapability(uploader, "upload_media");
        if (capabilityBlocked) return capabilityBlocked;
      }
    }

    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    const category = (formData.get("category") as string) || "auto";
    const forceR2 = formData.get("storage") === "r2" || formData.get("provider") === "r2";
    const isPrivate =
      formData.get("isPrivate") === "true" ||
      formData.get("privacy") === "private" ||
      category === "private" ||
      category === "student_doc" ||
      category === "id_card" ||
      category === "verification";

    if (!file) {
      return NextResponse.json({ error: "No file provided" }, { status: 400 });
    }

    const size = file.size;
    if (size <= 0) {
      return NextResponse.json({ error: "Cannot upload empty file" }, { status: 400 });
    }

    const rawName = file.name || "upload";
    const originalName = sanitizeFilename(rawName);
    const fileExt = originalName.includes(".")
      ? (originalName.split(".").pop() || "").toLowerCase().replace(/[^a-z0-9]/g, "")
      : "";

    // Narrow, explicit carve-out: a static HTML study-material attachment is only ever
    // allowed through the dedicated "academic_html" category, and is served back inline
    // (see src/app/api/files/r2/[...key]/route.ts) under CSP `sandbox` — scripts never run.
    // No other category may upload HTML/SVG/script content.
    const isAcademicHtml = category === "academic_html";
    if (isAcademicHtml && (fileExt !== "html" && fileExt !== "htm")) {
      return NextResponse.json({ error: "Only .html or .htm files are accepted here." }, { status: 400 });
    }
    if (isAcademicHtml && size > 3 * 1024 * 1024) {
      return NextResponse.json({ error: "HTML preview files are limited to 3MB." }, { status: 400 });
    }

    // The type comes from this list and not from the upload: a browser runs what is inside a
    // file of the wrong type, in the name of whoever opens it.
    const type = isAcademicHtml ? "text/html" : storedType(fileExt, file.type);
    if (!type) {
      return NextResponse.json(
        { error: "This file type cannot be uploaded for security reasons." },
        { status: 400 }
      );
    }

    const isImage = type.startsWith("image/");
    const isVideo = type.startsWith("video/");
    const isAudio = type.startsWith("audio/");
    const isDoc =
      type === "application/pdf" ||
      type === "application/zip" ||
      type.includes("word") ||
      type.includes("officedocument") ||
      type.includes("powerpoint");

    const today = new Date().toISOString().slice(0, 10);
    const safeExt = fileExt ? `.${fileExt}` : "";
    const randomId = randomUUID();

    // The address of a public file never says who uploaded it: it also stands in anonymous posts.
    // Private uploads (ID cards, verification) skip the public media branches below and always
    // land under private/ on R2, which the files route only serves to the owner and admins.
    // ─── 1. Image Upload ───
    if (isImage && !isPrivate) {
      if (size > 15 * 1024 * 1024) {
        return NextResponse.json(
          { error: "Image exceeds 15MB limit. Please choose a smaller photo." },
          { status: 400 }
        );
      }

      // Try primary image host if configured and not explicitly targeting R2
      if (!forceR2 && IMGBB_API_KEY) {
        try {
          const imgbbFormData = new FormData();
          imgbbFormData.append("image", file);

          const imgbbRes = await fetch(`https://api.imgbb.com/1/upload?key=${IMGBB_API_KEY}`, {
            method: "POST",
            body: imgbbFormData,
          });

          if (imgbbRes.ok) {
            const data = (await imgbbRes.json()) as {
              data: {
                url: string;
                display_url: string;
                thumb?: { url: string };
                title: string;
              };
            };
            return NextResponse.json({
              url: data.data.display_url || data.data.url,
              displayUrl: data.data.display_url || data.data.url,
              thumbUrl: data.data.thumb?.url || data.data.url,
              type: "image",
              name: originalName,
              size,
              provider: "imgbb",
            });
          }
        } catch {}
      }

      // Resilient secure server storage
      const key = `images/${today}/${randomId}${safeExt}`;
      const r2Result = await putR2Object(key, file.stream(), type, {
        uploadedBy: user.id,
        originalName: originalName.slice(0, 100),
      }, size);

      return NextResponse.json({
        url: r2Result.url,
        displayUrl: r2Result.url,
        thumbUrl: r2Result.url,
        type: "image",
        name: originalName,
        size,
        provider: "r2",
      });
    }

    // ─── 2. Video Upload ───
    if (isVideo && !isPrivate) {
      if (size > 75 * 1024 * 1024) {
        return NextResponse.json(
          { error: "Video exceeds 75MB limit. Please select a shorter video." },
          { status: 400 }
        );
      }

      const key = `videos/${today}/${randomId}${safeExt}`;
      const r2Result = await putR2Object(key, file.stream(), type, {
        uploadedBy: user.id,
        originalName: originalName.slice(0, 100),
      }, size);

      return NextResponse.json({
        url: r2Result.url,
        type: "video",
        name: originalName,
        size,
        provider: "r2",
      });
    }

    // ─── 3. Audio & Voice Notes ───
    if (isAudio && !isPrivate) {
      if (size > 30 * 1024 * 1024) {
        return NextResponse.json({ error: "Audio exceeds 30MB limit." }, { status: 400 });
      }

      const key = `audio/${today}/${randomId}${safeExt}`;
      const r2Result = await putR2Object(key, file.stream(), type, {
        uploadedBy: user.id,
        originalName: originalName.slice(0, 100),
      }, size);

      return NextResponse.json({
        url: r2Result.url,
        type: "audio",
        name: originalName,
        size,
        provider: "r2",
      });
    }

    // ─── 4. Documents & Study Notes ───
    if (isDoc || category === "document" || isPrivate) {
      if (size > 50 * 1024 * 1024) {
        return NextResponse.json({ error: "Document exceeds 50MB limit." }, { status: 400 });
      }

      const cleanFilename = originalName;
      const folder = isPrivate ? `private/${user.id.replace(/[^a-zA-Z0-9_-]/g, "")}` : "documents";
      const key = `${folder}/${today}/${randomId}_${cleanFilename}`;
      const r2Result = await putR2Object(
        key,
        file.stream(),
        type,
        {
          uploadedBy: user.id,
          originalName: cleanFilename.slice(0, 100),
          isPrivate: isPrivate ? "true" : "false",
        },
        size
      );

      return NextResponse.json({
        url: r2Result.url,
        type: "document",
        name: originalName,
        size,
        provider: "r2",
        isPrivate,
      });
    }

    // ─── 5. Academic Static HTML Preview (sandboxed, scripts disabled on serve) ───
    if (isAcademicHtml) {
      const key = `academic-html/${today}/${randomId}${safeExt}`;
      const r2Result = await putR2Object(
        key,
        file.stream(),
        "text/html",
        {
          uploadedBy: user.id,
          originalName: originalName.slice(0, 100),
          category: "academic_html",
        },
        size
      );

      return NextResponse.json({
        url: r2Result.url,
        type: "html",
        name: originalName,
        size,
        provider: "r2",
      });
    }

    // Default Generic File Upload
    if (size > 30 * 1024 * 1024) {
      return NextResponse.json({ error: "File exceeds 30MB limit." }, { status: 400 });
    }

    const key = `files/${today}/${randomId}${safeExt}`;
    const r2Result = await putR2Object(key, file.stream(), type, {
      uploadedBy: user.id,
      originalName: originalName.slice(0, 100),
    }, size);

    return NextResponse.json({
      url: r2Result.url,
      type: "file",
      name: originalName,
      size,
      provider: "r2",
    });
  } catch (error) {
    console.error("Upload API route error:", error);
    if (error instanceof Error && error.message.startsWith("FILE_TOO_LARGE_FOR_FALLBACK")) {
      return NextResponse.json(
        { error: "Files are limited to 25 MB for now. Try a shorter or smaller file." },
        { status: 413 }
      );
    }
    const isStorageUnavailable =
      error instanceof Error &&
      (error.message.includes("MEDIA_BUCKET") || error.message.includes("R2"));
    return NextResponse.json(
      {
        error: isStorageUnavailable
          ? "Media storage is temporarily unavailable. Cloudflare R2 bucket binding is required."
          : error instanceof Error
            ? error.message
            : "Failed to upload file",
      },
      { status: isStorageUnavailable ? 503 : 500 }
    );
  }
}

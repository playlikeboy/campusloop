"use client";

import {
  Bookmark,
  BookOpen,
  ChevronDown,
  Circle,
  CircleCheck,
  FileQuestion,
  FlaskConical,
  Layers,
  Plus,
  Share2,
  Zap,
} from "lucide-react";
import { useRouter } from "next/navigation";
import type * as React from "react";
import { useState } from "react";
import { toast } from "sonner";
import { BOARD_COLUMN, BoardPage } from "@/components/shells/board-page";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { type ComboboxOption, SearchableCombobox } from "@/components/ui/searchable-combobox";
import { Textarea } from "@/components/ui/textarea";
import { ACADEMIC_UPLOAD_DAILY_REWARD_CAP, ACADEMIC_UPLOAD_REWARD } from "@/lib/academics/upload-reward-limits";
import { getYoutubeEmbedInfo, isYoutubeUrl } from "@/lib/academics/youtube";
import { haptics } from "@/lib/haptics";
import { sounds } from "@/lib/sounds";
import { uploadMediaFile } from "@/lib/upload";
import { cn } from "@/lib/utils";
import { ModuleEditor } from "./_components/module-editor";
import type {
  AttachmentType,
  LinkDraft,
  UploadAttachmentItem,
  UploadModuleItem,
} from "./_components/upload-types";

const RESOURCE_TYPES = [
  {
    id: "NOTES",
    label: "Lecture Notes",
    desc: "Class notes, slides or handwritten notes",
    icon: BookOpen,
  },
  {
    id: "PYQ",
    label: "PYQs & Solutions",
    desc: "Past midsem and endsem papers, with answers if you have them",
    icon: FileQuestion,
  },
  {
    id: "CHEAT_SHEET",
    label: "Formula Cheat Sheet",
    desc: "Short revision sheets with formulas and key ideas",
    icon: Zap,
  },
  {
    id: "LAB_MANUAL",
    label: "Lab Manual & Code",
    desc: "Experiments, diagrams, viva questions and code",
    icon: FlaskConical,
  },
  {
    id: "MODULE",
    label: "Unit / Module Pack",
    desc: "Notes for one unit or chapter",
    icon: Layers,
  },
  {
    id: "BOOK",
    label: "Reference Solutions",
    desc: "Solutions to textbook problems",
    icon: Bookmark,
  },
] as const;

const BRANCHES = [
  "Computer Science",
  "Information Technology",
  "Electronics & Communication",
  "Electrical & Electronics",
  "Mechanical Engineering",
  "Civil Engineering",
  "Biotechnology",
  "Chemical Engineering",
  "Data Science & AI",
  "Basic Sciences",
  "All Branches",
];

const BRANCH_OPTIONS: ComboboxOption[] = BRANCHES.map((b) => ({
  value: b,
  label: b,
}));

const SEMESTER_OPTIONS: ComboboxOption[] = [1, 2, 3, 4, 5, 6, 7, 8].map((s) => ({
  value: String(s),
  label: `Semester ${s}`,
}));

const COMMON_TAG_SUGGESTIONS = [
  "Endsem2024",
  "MidsemExam",
  "StepByStep",
  "TopperNotes",
  "FormulaSheet",
  "SolvedNumericals",
  "ImportantQuestions",
  "UnitWise",
];

function generateId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function createEmptyModule(): UploadModuleItem {
  return { id: generateId("module"), title: "", description: "", attachments: [] };
}

function inferAttachmentType(filenameOrUrl: string): AttachmentType {
  const lower = filenameOrUrl.toLowerCase();
  if (lower.includes("drive.google.com")) return "DRIVE";
  if (isYoutubeUrl(lower)) return "VIDEO";
  if (lower.endsWith(".pdf")) return "PDF";
  if (lower.endsWith(".ppt") || lower.endsWith(".pptx")) return "PPT";
  if (lower.endsWith(".doc") || lower.endsWith(".docx")) return "DOCX";
  if (lower.endsWith(".html") || lower.endsWith(".htm")) return "HTML";
  if (lower.endsWith(".png") || lower.endsWith(".jpg") || lower.endsWith(".jpeg") || lower.endsWith(".webp"))
    return "IMAGE";
  if (lower.endsWith(".xlsx") || lower.endsWith(".xls") || lower.endsWith(".csv")) return "OTHER";
  if (
    lower.endsWith(".py") ||
    lower.endsWith(".cpp") ||
    lower.endsWith(".c") ||
    lower.endsWith(".java") ||
    lower.endsWith(".js") ||
    lower.endsWith(".ts")
  )
    return "CODE";
  if (lower.startsWith("http://") || lower.startsWith("https://")) return "LINK";
  return "OTHER";
}

async function fetchLinkPreview(
  url: string
): Promise<{ title?: string; image?: string; siteName?: string } | null> {
  try {
    const res = await fetch(`/api/embed/preview?url=${encodeURIComponent(url)}`);
    if (!res.ok) return null;
    const data = (await res.json()) as { title?: string; image?: string; siteName?: string; error?: string };
    if (data.error) return null;
    return { title: data.title, image: data.image, siteName: data.siteName };
  } catch {
    return null;
  }
}

export function UploadAcademicClient() {
  const router = useRouter();

  // Core fields
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");

  // Materials, module-based (progressive disclosure — most uploads never need a 2nd module)
  const [modules, setModules] = useState<UploadModuleItem[]>([createEmptyModule()]);
  const [linkDrafts, setLinkDrafts] = useState<Record<string, LinkDraft>>({});

  // Advanced (optional) fields
  const [isAdvancedOpen, setIsAdvancedOpen] = useState(false);
  const [resourceType, setResourceType] = useState<string>("NOTES");
  const [subjectCode, setSubjectCode] = useState("");
  const [subjectName, setSubjectName] = useState("");
  const [branch, setBranch] = useState("Computer Science");
  const [semester, setSemester] = useState<number>(3);
  const [moduleOrChapter, setModuleOrChapter] = useState("");
  const [tags, setTags] = useState<string[]>(["Endsem2024"]);
  const [tagInput, setTagInput] = useState("");

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [published, setPublished] = useState<{ id: string; title: string; points?: number } | null>(null);

  function getLinkDraft(moduleId: string): LinkDraft {
    return linkDrafts[moduleId] || { isOpen: false, url: "", title: "", isFetchingPreview: false };
  }
  function setLinkDraft(moduleId: string, patch: Partial<LinkDraft>) {
    setLinkDrafts((prev) => ({ ...prev, [moduleId]: { ...getLinkDraft(moduleId), ...patch } }));
  }

  function updateModule(moduleId: string, patch: Partial<UploadModuleItem>) {
    setModules((prev) => prev.map((m) => (m.id === moduleId ? { ...m, ...patch } : m)));
  }

  function addModule() {
    setModules((prev) => [...prev, createEmptyModule()]);
  }

  function removeModule(moduleId: string) {
    setModules((prev) => prev.filter((m) => m.id !== moduleId));
  }

  function moveModule(moduleId: string, dir: "up" | "down") {
    setModules((prev) => {
      const idx = prev.findIndex((m) => m.id === moduleId);
      const targetIdx = dir === "up" ? idx - 1 : idx + 1;
      if (idx < 0 || targetIdx < 0 || targetIdx >= prev.length) return prev;
      const copy = [...prev];
      [copy[idx], copy[targetIdx]] = [copy[targetIdx], copy[idx]];
      return copy;
    });
  }

  function setModuleAttachments(
    moduleId: string,
    updater: (atts: UploadAttachmentItem[]) => UploadAttachmentItem[]
  ) {
    setModules((prev) =>
      prev.map((m) => (m.id === moduleId ? { ...m, attachments: updater(m.attachments) } : m))
    );
  }

  // Handle direct multiple files upload into a specific module
  async function handleFilesUpload(moduleId: string, e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    haptics.medium();

    for (const file of files) {
      const inferredType = inferAttachmentType(file.name);
      const isHtml = inferredType === "HTML";
      const sizeLimitBytes = isHtml ? 3 * 1024 * 1024 : 50 * 1024 * 1024;
      if (file.size > sizeLimitBytes) {
        toast.error(`"${file.name}" is too big. Max size is ${isHtml ? "3 MB" : "50 MB"}.`);
        continue;
      }

      const tempId = generateId("file");
      const cleanName = file.name.replace(/\.[^/.]+$/, "").replace(/[-_]/g, " ");

      setModuleAttachments(moduleId, (atts) => [
        ...atts,
        {
          id: tempId,
          title: cleanName,
          url: "",
          type: inferredType,
          fileName: file.name,
          sizeBytes: file.size,
          status: "uploading",
          uploadProgress: 0,
        },
      ]);

      if (!title.trim()) {
        setTitle(cleanName);
      }

      uploadMediaFile(file, isHtml ? "academic_html" : "document", file.name, (progress) => {
        setModuleAttachments(moduleId, (atts) =>
          atts.map((item) => (item.id === tempId ? { ...item, uploadProgress: progress.percent } : item))
        );
      })
        .then((res) => {
          if (res?.url) {
            setModuleAttachments(moduleId, (atts) =>
              atts.map((item) =>
                item.id === tempId ? { ...item, url: res.url, status: "ready", uploadProgress: 100 } : item
              )
            );
            toast.success(`Uploaded "${file.name}"`);
          } else {
            setModuleAttachments(moduleId, (atts) =>
              atts.map((item) =>
                item.id === tempId ? { ...item, status: "error", error: "Upload failed" } : item
              )
            );
            toast.error(`Couldn't upload "${file.name}". Try again.`);
          }
        })
        .catch((err) => {
          setModuleAttachments(moduleId, (atts) =>
            atts.map((item) =>
              item.id === tempId
                ? { ...item, status: "error", error: err instanceof Error ? err.message : "Error" }
                : item
            )
          );
          toast.error(`Couldn't upload "${file.name}". Check your connection and try again.`);
        });
    }

    e.target.value = "";
  }

  // Add external link / Google Drive / YouTube, with automatic preview
  async function handleAddExternalLink(moduleId: string) {
    const draft = getLinkDraft(moduleId);
    const raw = draft.url.trim();
    if (!raw) {
      toast.error("Paste a link first.");
      return;
    }
    if (!raw.startsWith("http://") && !raw.startsWith("https://")) {
      toast.error("Links must start with https:// or http://");
      return;
    }


    const inferredType = inferAttachmentType(raw);
    const defaultTitle =
      inferredType === "DRIVE"
        ? "Google Drive Folder / Document"
        : inferredType === "VIDEO"
          ? "YouTube Lecture / Playlist"
          : "External Study Resource";

    const attId = generateId("link");
    const newAtt: UploadAttachmentItem = {
      id: attId,
      title: draft.title.trim() || defaultTitle,
      url: raw,
      type: inferredType,
      status: "ready",
    };

    setModuleAttachments(moduleId, (atts) => [...atts, newAtt]);
    setLinkDraft(moduleId, { isOpen: false, url: "", title: "" });
    toast.success("Link added");

    // Creative feature: automatically fetch a preview for the pasted link.
    if (inferredType === "VIDEO") {
      const yt = getYoutubeEmbedInfo(raw);
      if (yt.thumbnailUrl) {
        setModuleAttachments(moduleId, (atts) =>
          atts.map((a) => (a.id === attId ? { ...a, previewImage: yt.thumbnailUrl || undefined } : a))
        );
      }
      return;
    }

    setLinkDraft(moduleId, { isFetchingPreview: true });
    const preview = await fetchLinkPreview(raw);
    setLinkDraft(moduleId, { isFetchingPreview: false });
    if (preview) {
      setModuleAttachments(moduleId, (atts) =>
        atts.map((a) =>
          a.id === attId
            ? {
                ...a,
                title: a.title === defaultTitle && preview.title ? preview.title : a.title,
                previewImage: preview.image,
                previewSiteName: preview.siteName,
              }
            : a
        )
      );
    }
  }

  function moveAttachment(moduleId: string, idx: number, dir: "up" | "down") {
    setModuleAttachments(moduleId, (atts) => {
      const targetIdx = dir === "up" ? idx - 1 : idx + 1;
      if (targetIdx < 0 || targetIdx >= atts.length) return atts;
      const copy = [...atts];
      [copy[idx], copy[targetIdx]] = [copy[targetIdx], copy[idx]];
      return copy;
    });
  }

  function removeAttachment(moduleId: string, attId: string) {
    setModuleAttachments(moduleId, (atts) => atts.filter((a) => a.id !== attId));
  }

  function updateAttachmentField(moduleId: string, attId: string, patch: Partial<UploadAttachmentItem>) {
    setModuleAttachments(moduleId, (atts) => atts.map((a) => (a.id === attId ? { ...a, ...patch } : a)));
  }

  function handleAddTag(tagText: string) {
    const clean = tagText.trim().replace(/^#/, "");
    if (!clean) return;
    if (tags.includes(clean)) {
      setTagInput("");
      return;
    }
    setTags((prev) => [...prev, clean]);
    setTagInput("");
  }

  function handleRemoveTag(tagToRemove: string) {
    setTags((prev) => prev.filter((t) => t !== tagToRemove));
  }

  function handleGenerateTitle() {
    if (!subjectCode.trim() && !subjectName.trim()) {
      toast.info("Add a subject code or name in More details first, then try again.");
      return;
    }
    const typeObj = RESOURCE_TYPES.find((r) => r.id === resourceType);
    const typeLabel = typeObj ? typeObj.label : "Notes";
    const sub = subjectCode.trim() || subjectName.trim();
    const semStr = `Semester ${semester}`;
    const generated = `${sub} ${typeLabel} - ${semStr} ${branch} (${moduleOrChapter ? `Unit ${moduleOrChapter}` : "Complete Syllabus"})`;
    setTitle(generated);
  }

  // Aggregate attachment stats across all modules
  const allAttachments = modules.flatMap((m) => m.attachments);
  const readyAttachmentsCount = allAttachments.filter((a) => a.status === "ready" && a.url).length;
  const hasUploading = allAttachments.some((a) => a.status === "uploading");
  const hasTitle = title.trim().length > 0;
  const isFormValid = hasTitle && readyAttachmentsCount > 0 && !hasUploading;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    if (!title.trim()) {
      toast.error("Add a title first.");
      return;
    }
    if (hasUploading) {
      toast.info("Wait for your files to finish uploading.");
      return;
    }
    if (readyAttachmentsCount === 0) {
      toast.error("Add at least one file or link first.");
      return;
    }

    setIsSubmitting(true);
    sounds.send();
    haptics.medium();

    const modulesPayload = modules
      .map((m, order) => ({
        id: m.id,
        title: m.title.trim() || undefined,
        description: m.description.trim() || undefined,
        order,
        attachments: m.attachments
          .filter((a) => a.status === "ready" && a.url)
          .map((a) => ({
            id: a.id,
            title: a.title,
            url: a.url,
            type: a.type,
            sizeBytes: a.sizeBytes,
            description: a.notes?.trim() || undefined,
            previewImage: a.previewImage,
            previewSiteName: a.previewSiteName,
          })),
      }))
      .filter((m) => m.attachments.length > 0);

    try {
      const res = await fetch("/api/academics", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim() || undefined,
          subjectCode: subjectCode.trim() || undefined,
          subjectName: subjectName.trim() || undefined,
          branch,
          semester,
          resourceType,
          moduleOrChapter: moduleOrChapter.trim() || null,
          modules: modulesPayload,
          tags,
        }),
      });

      const json = (await res.json()) as any;
      if (res.ok && json.success) {
        sounds.pop();
        haptics.success();
        setPublished({ id: json.item?.id, title: title.trim(), points: json.item?.uploader?.points });

        // Lightweight milestone toast derived from the (already-existing) points total — no new schema.
        const points = Number(json.item?.uploader?.points || 0);
        if (points <= 20) {
          toast.success("Your first upload is live. Thanks for sharing.");
        } else if (points <= 180) {
          toast.success("Uploaded. Thanks for sharing.");
        } else {
          toast.success("Uploaded. Thanks for sharing.");
        }
      } else {
        toast.error(json.error || "Couldn't publish. Check the fields and try again.");
        setIsSubmitting(false);
      }
    } catch {
      toast.error("Couldn't reach the server. Check your connection and try again.");
      setIsSubmitting(false);
    }
  }

  function handleShareAndContinue() {
    if (!published) return;
    const shareUrl = `${typeof window !== "undefined" ? window.location.origin : "https://campusloop.space"}/academics/study-material/${published.id}`;
    const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";
    if (canShare) {
      navigator
        .share({ title: published.title, text: `${published.title} on CampusLoop`, url: shareUrl })
        .catch(() => {});
    } else if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(shareUrl);
      toast.success("Link copied. Share it with your class.");
    }
  }

  function handleContinueToResource() {
    if (!published) return;
    router.push(`/academics/study-material/${published.id}`);
  }

  const currentType = RESOURCE_TYPES.find((r) => r.id === resourceType) || RESOURCE_TYPES[0];
  const filledModules = modules.filter((m) => m.attachments.length > 0);

  // ─── Post-publish growth panel ───
  if (published) {
    return (
      <div className={cn(BOARD_COLUMN, "max-w-lg pt-6 pb-28")}>
        <section className="space-y-5 board-sheet px-4 py-8 text-center sm:p-8">
          <div className="space-y-1.5">
            <h1 className="text-3xl text-fg">Your notes are up</h1>
            <p className="text-base text-fg-muted">
              “{published.title}” is now live. Share it with your class so they can find it.
            </p>
          </div>
          <div className="flex flex-col justify-center gap-2 sm:flex-row">
            <Button type="button" onClick={handleShareAndContinue}>
              <Share2 aria-hidden="true" />
              Share with my batch
            </Button>
            <Button type="button" variant="outline" onClick={handleContinueToResource}>
              Open it
            </Button>
          </div>
        </section>
      </div>
    );
  }

  return (
    <BoardPage
      title="Upload study material"
      back={{ href: "/academics/study-material", label: "Study material" }}
      className="max-w-5xl"
      description={
        <>
          You earn {ACADEMIC_UPLOAD_REWARD} Loop Points for each upload, up to{" "}
          {ACADEMIC_UPLOAD_DAILY_REWARD_CAP} a day.
        </>
      }
    >
      <form onSubmit={handleSubmit}>
        <div className="grid grid-cols-1 items-start gap-2 sm:gap-3 lg:grid-cols-12 lg:gap-6">
          <div className="board-stack min-w-0 lg:col-span-8">
            <section className="space-y-4 board-sheet p-4 sm:p-5" aria-label="Title and summary">
              <div className="space-y-1.5">
                <Label htmlFor="upload-title" required>
                  Title
                </Label>
                <Input
                  id="upload-title"
                  type="text"
                  required
                  placeholder="e.g. CS201 course notes and all PYQs"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="upload-description">What's included? (optional)</Label>
                <Textarea
                  id="upload-description"
                  rows={2}
                  placeholder="Topics, chapters, professor, exam year"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>
            </section>

            <section className="space-y-4 board-sheet p-4 sm:p-5" aria-labelledby="upload-files">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 id="upload-files" className="text-lg text-fg">
                  Files
                </h2>
                <span className="text-sm text-fg-muted tabular-nums">
                  {readyAttachmentsCount} {readyAttachmentsCount === 1 ? "file" : "files"} ready ·{" "}
                  {modules.length} {modules.length === 1 ? "module" : "modules"}
                </span>
              </div>

              <div className="divide-y divide-border">
                {modules.map((module, idx) => (
                  <ModuleEditor
                    key={module.id}
                    module={module}
                    index={idx}
                    totalModules={modules.length}
                    linkDraft={getLinkDraft(module.id)}
                    onUpdateField={(patch) => updateModule(module.id, patch)}
                    onRemove={() => removeModule(module.id)}
                    onMoveUp={() => moveModule(module.id, "up")}
                    onMoveDown={() => moveModule(module.id, "down")}
                    onFilesUpload={(e) => handleFilesUpload(module.id, e)}
                    onToggleLinkPanel={() =>
                      setLinkDraft(module.id, { isOpen: !getLinkDraft(module.id).isOpen })
                    }
                    onLinkUrlChange={(url) => setLinkDraft(module.id, { url })}
                    onLinkTitleChange={(linkTitle) => setLinkDraft(module.id, { title: linkTitle })}
                    onAddLink={() => handleAddExternalLink(module.id)}
                    onCancelLink={() => setLinkDraft(module.id, { isOpen: false, url: "", title: "" })}
                    onRemoveAttachment={(attId) => removeAttachment(module.id, attId)}
                    onMoveAttachment={(attIdx, dir) => moveAttachment(module.id, attIdx, dir)}
                    onUpdateAttachment={(attId, patch) => updateAttachmentField(module.id, attId, patch)}
                  />
                ))}
              </div>

              <Button type="button" variant="secondary" className="w-full" onClick={addModule}>
                <Plus aria-hidden="true" />
                Add another module
              </Button>
            </section>

            <section className="board-sheet">
              <button
                type="button"
                onClick={() => {
                  setIsAdvancedOpen((v) => !v);
                }}
                aria-expanded={isAdvancedOpen}
                className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg p-4 text-left outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:p-5"
              >
                <span>
                  <span className="block text-lg font-bold text-fg">More details</span>
                  <span className="block text-sm text-fg-muted">Type, course and semester. All optional.</span>
                </span>
                <ChevronDown
                  className={cn("size-5 shrink-0 text-fg-muted transition-ui", isAdvancedOpen && "rotate-180")}
                  aria-hidden="true"
                />
              </button>

              {isAdvancedOpen && (
                <div className="space-y-5 px-4 pb-5 sm:px-5">
                  <fieldset className="space-y-2">
                    <legend className="text-sm font-semibold text-fg">What are you uploading?</legend>
                    <div className="flex flex-wrap gap-2 pt-1">
                      {RESOURCE_TYPES.map((type) => {
                        const Icon = type.icon;
                        return (
                          <Chip
                            key={type.id}
                            selected={resourceType === type.id}
                            icon={<Icon />}
                            title={type.desc}
                            onClick={() => {
                              setResourceType(type.id);
                            }}
                          >
                            {type.label}
                          </Chip>
                        );
                      })}
                    </div>
                    <p className="text-sm text-fg-muted">{currentType.desc}.</p>
                  </fieldset>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="upload-subject-code">Subject code</Label>
                      <Input
                        id="upload-subject-code"
                        type="text"
                        placeholder="e.g. CS201, EC304, MA101"
                        value={subjectCode}
                        onChange={(e) => setSubjectCode(e.target.value.toUpperCase())}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="upload-subject-name">Subject name</Label>
                      <Input
                        id="upload-subject-name"
                        type="text"
                        placeholder="e.g. Data Structures and Algorithms"
                        value={subjectName}
                        onChange={(e) => setSubjectName(e.target.value)}
                      />
                    </div>
                  </div>
                  <Button type="button" variant="ghost" size="sm" className="-ml-3" onClick={handleGenerateTitle}>
                    Use the subject as the title
                  </Button>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <div className="space-y-1.5">
                      <Label>Branch</Label>
                      <SearchableCombobox
                        options={BRANCH_OPTIONS}
                        value={branch}
                        onChange={(val) => setBranch(val)}
                        placeholder="Select branch..."
                        searchPlaceholder="Search branch, e.g. CSE"
                        clearable={false}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Semester</Label>
                      <SearchableCombobox
                        options={SEMESTER_OPTIONS}
                        value={String(semester)}
                        onChange={(val) => setSemester(parseInt(val, 10) || 1)}
                        placeholder="Select semester..."
                        searchPlaceholder="Search semester (1–8)..."
                        clearable={false}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="upload-unit">Module or unit</Label>
                      <Input
                        id="upload-unit"
                        type="text"
                        placeholder="e.g. Unit 1 to 5"
                        value={moduleOrChapter}
                        onChange={(e) => setModuleOrChapter(e.target.value)}
                      />
                    </div>
                  </div>
                </div>
              )}
            </section>

            <section className="space-y-3 board-sheet p-4 sm:p-5" aria-labelledby="upload-tags">
              <h2 id="upload-tags" className="text-lg text-fg">
                Tags <span className="text-base font-normal text-fg-muted">(optional)</span>
              </h2>
              <div className="flex items-center gap-2">
                <Input
                  type="text"
                  aria-label="Add a tag"
                  placeholder="e.g. Endsem2024"
                  value={tagInput}
                  onChange={(e) => setTagInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleAddTag(tagInput);
                    }
                  }}
                  className="min-w-0 flex-1"
                />
                <Button type="button" variant="secondary" onClick={() => handleAddTag(tagInput)}>
                  Add
                </Button>
              </div>

              {tags.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {tags.map((t) => (
                    <Chip key={t} size="sm" selected onRemove={() => handleRemoveTag(t)}>
                      #{t}
                    </Chip>
                  ))}
                </div>
              )}

              <fieldset className="flex flex-wrap gap-2">
                <legend className="pb-1 text-sm text-fg-muted">Common tags</legend>
                {COMMON_TAG_SUGGESTIONS.filter((t) => !tags.includes(t)).map((t) => (
                  <Chip key={t} size="sm" onClick={() => handleAddTag(t)}>
                    {t}
                  </Chip>
                ))}
              </fieldset>
            </section>
          </div>

          <aside className="lg:sticky lg:top-[calc(var(--app-bar-h)+1rem)] lg:col-span-4" aria-label="Preview and publish">
            <div className="space-y-4 board-sheet p-4 sm:p-5">
              <h2 className="text-lg text-fg">Preview</h2>

              <div className="space-y-2 rounded-md bg-surface-muted p-4">
                <p className="text-xs text-fg-muted">
                  {subjectCode.trim() || "General"} · {currentType.label} · Sem {semester}
                </p>
                <p className="line-clamp-2 text-base font-semibold text-fg">{title.trim() || "Your title"}</p>
                {subjectName.trim() && <p className="truncate text-sm text-fg-muted">{subjectName.trim()}</p>}
                <p className="line-clamp-2 text-sm text-fg-muted">
                  {description.trim() || "Your description shows here."}
                </p>
                {filledModules.length > 0 && (
                  <ul className="space-y-1 border-t border-border pt-2 text-sm text-fg">
                    {filledModules.slice(0, 3).map((m, i) => (
                      <li key={m.id} className="truncate">
                        {m.title.trim() || `Module ${i + 1}`}{" "}
                        <span className="text-fg-muted">
                          · {m.attachments.length} {m.attachments.length === 1 ? "file" : "files"}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <ul className="space-y-2 text-sm">
                <ReadyItem done={hasTitle}>{hasTitle ? "Title added" : "Add a title"}</ReadyItem>
                <ReadyItem done={readyAttachmentsCount > 0}>
                  {readyAttachmentsCount > 0
                    ? `${readyAttachmentsCount} ${readyAttachmentsCount === 1 ? "file" : "files"} added`
                    : "Add at least one file or link"}
                </ReadyItem>
              </ul>

              <Button type="submit" className="w-full" disabled={!isFormValid} loading={isSubmitting}>
                Publish
              </Button>
              <p className="text-sm text-fg-muted">Only upload material you are allowed to share.</p>
            </div>
          </aside>
        </div>
      </form>
    </BoardPage>
  );
}

function ReadyItem({ done, children }: { done: boolean; children: React.ReactNode }) {
  return (
    <li className={cn("flex items-center gap-2", done ? "text-fg" : "text-fg-muted")}>
      {done ? (
        <CircleCheck className="size-4 shrink-0 text-success" aria-hidden="true" />
      ) : (
        <Circle className="size-4 shrink-0 text-fg-subtle" aria-hidden="true" />
      )}
      {children}
    </li>
  );
}

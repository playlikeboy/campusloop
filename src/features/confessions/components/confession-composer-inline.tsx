"use client";

import { Lock, VenetianMask } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/ui/button";
import { Chip } from "@/ui/chip";
import { SegmentedControl } from "@/ui/segmented-control";
import { Textarea } from "@/ui/textarea";
import { MAX_POST_CHARS } from "@/config";
import { useProfile } from "@/features/session/hooks/use-profile";
import { trackPostCreate } from "@/lib/browser/ga4";
import { haptics } from "@/lib/browser/haptics";
import { wordLabel } from "@/lib/content/local-words";
import { useLocalWords } from "@/features/posts/hooks/use-local-words";
import { sounds } from "@/lib/browser/sounds";
import { cn } from "@/lib/utils";
export const CONFESSION_CATEGORIES = [
  { id: "hostel_lore", label: "Hostel", tag: "#HostelLore" },
  { id: "placement_tea", label: "Placements", tag: "#PlacementTea" },
  { id: "crush", label: "Crush", tag: "#CampusCrush" },
  { id: "exam_vent", label: "Exams", tag: "#ExamVent" },
  { id: "prof_stories", label: "Profs", tag: "#ProfTales" },
  { id: "unfiltered", label: "Anything else", tag: "#Unfiltered" },
] as const;

interface ConfessionComposerInlineProps {
  scope: "CAMPUS" | "GLOBAL";
  campusName: string;
  onConfessionPosted?: (post: any) => void;
  className?: string;
}

export function ConfessionComposerInline({
  scope: initialScope,
  campusName,
  onConfessionPosted,
  className,
}: ConfessionComposerInlineProps) {
  const { profile } = useProfile();
  const words = useLocalWords();
  const [body, setBody] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("hostel_lore");
  const [postScope, setPostScope] = useState<"CAMPUS" | "GLOBAL">(initialScope);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    setPostScope(initialScope);
  }, [initialScope]);

  const activeCategory = CONFESSION_CATEGORIES.find((c) => c.id === selectedCategory);
  const activePseudonym = profile?.anonymousUsername || "anonymous";

  async function handleSubmit(e?: React.FormEvent) {
    e?.preventDefault();
    if (!body.trim()) {
      toast.error("Write something first.");
      return;
    }

    if (body.trim().length < 5) {
      toast.error("Write at least 5 characters.");
      return;
    }

    setIsSubmitting(true);
    haptics.medium();

    let formattedBody = body.trim();
    if (activeCategory && !formattedBody.includes(activeCategory.tag)) {
      formattedBody = `${formattedBody}\n\n${activeCategory.tag}`;
    }

    const newPost = {
      body: formattedBody,
      title: null,
      type: "CONFESSION",
      scope: postScope,
      isAnonymous: true,
      pseudonym: activePseudonym,
      createdAt: new Date().toISOString(),
      votesCount: 0,
      commentsCount: 0,
      userVote: 0,
      author: null,
      institution: profile?.institution || {
        id: profile?.institutionId || "inst_global",
        name: campusName,
      },
    };

    try {
      const res = await fetch("/api/posts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          body: formattedBody,
          type: "CONFESSION",
          scope: postScope,
          isAnonymous: true,
        }),
      });

      const data = (await res.json()) as any;

      if (!res.ok || data.error) {
        throw new Error(data.error || "Couldn't post your confession. Try again.");
      }

      trackPostCreate({ content_type: "confession", anonymous: true, feature: "confession_inline" });
      sounds.pop();
      haptics.success();
      if (data.status === "PENDING_REVIEW") {
        // Held for review: nobody else can see it yet, so it does not join the feed.
        toast.success("Sent for review", { description: "A moderator checks it first. It goes live once approved." });
      } else {
        onConfessionPosted?.({ ...newPost, id: data.id });
        toast.success("Posted anonymously");
      }

      setBody("");
      setExpanded(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't post. Check your internet and try again.");
    } finally {
      setIsSubmitting(false);
    }
  }

  if (!expanded) {
    // Collapsed: one compact row with a single accent, like the phone trigger.
    return (
      <button
        type="button"
        onClick={() => setExpanded(true)}
        className={cn(
          "flex min-h-12 w-full cursor-pointer items-center gap-3 board-sheet px-3 text-left transition-ui hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          className
        )}
      >
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-brand-subtle text-brand-text">
          <VenetianMask className="size-4" aria-hidden />
        </span>
        <span className="min-w-0 flex-1 truncate text-sm text-fg-subtle">Write a confession…</span>
        <span className="shrink-0 text-xs font-medium text-fg-muted">No name</span>
      </button>
    );
  }

  return (
    <form
      className={cn("space-y-3 board-sheet p-3", className)}
      onSubmit={(e) => {
        e.preventDefault();
        if (body.trim()) void handleSubmit();
      }}
    >
      <Textarea
        aria-label="Your confession"
        // biome-ignore lint/a11y/noAutofocus: opened on purpose by the trigger the student just pressed
        autoFocus
        value={body}
        onChange={(e) => setBody(e.target.value)}
        placeholder="What have you been keeping in?"
        maxLength={MAX_POST_CHARS}
        rows={3}
        disabled={isSubmitting}
      />

      <p className="flex items-center gap-1.5 text-xs text-fg-muted">
        <Lock className="size-3.5" aria-hidden />
        Posts as <span className="font-semibold text-fg">Anonymous</span>. Your name and nickname stay hidden.
      </p>

      <fieldset className="space-y-2">
        <legend className="text-xs font-medium text-fg-muted">Topic</legend>
        <div className="flex flex-wrap gap-1.5">
          {CONFESSION_CATEGORIES.map((cat) => (
            <Chip
              key={cat.id}
              size="sm"
              tone="soft"
              selected={selectedCategory === cat.id}
              onClick={() => setSelectedCategory(cat.id)}
            >
              {cat.id === "hostel_lore" ? wordLabel(words.hostel) : cat.label}
            </Chip>
          ))}
        </div>
      </fieldset>

      <div className="flex flex-wrap items-end justify-between gap-3">
        <fieldset className="space-y-2">
          <legend className="text-xs font-medium text-fg-muted">Who can see it</legend>
          <SegmentedControl
            size="sm"
            value={postScope}
            onChange={setPostScope}
            options={[
              { value: "CAMPUS", label: `Only ${campusName}` },
              { value: "GLOBAL", label: "All colleges" },
            ]}
          />
        </fieldset>
        <div className="flex items-center gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={() => setExpanded(false)} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button type="submit" size="sm" loading={isSubmitting} disabled={!body.trim()}>
            Post anonymously
          </Button>
        </div>
      </div>
    </form>
  );
}

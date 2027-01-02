"use client";

import { Ban, Check, Copy, EyeOff, Flag, Inbox, MessageSquareReply, MoreHorizontal, Send, Share2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { buildAskAnswerImage, buildAskLinkStoryImage, shareOrDownloadImage } from "@/features/ask/lib/ask-story-image";
import { BoardPage } from "@/features/shell/components/board-page";
import { Button } from "@/ui/button";
import { Chip } from "@/ui/chip";
import { ConfirmDialog } from "@/ui/confirm-dialog";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/ui/dropdown-menu";
import { EmptyState } from "@/ui/empty-state";
import { InstagramIcon } from "@/ui/social-icons";
import { Switch } from "@/ui/switch";
import { trackShare } from "@/lib/browser/ga4";
import {
  ASK_ANSWER_MAX,
  ASK_PROMPTS,
  askAnswerPostBody,
  askDisplayUrl,
  askPrompt,
  askShareUrl,
} from "@/lib/ask/rules";
import { formatTimeAgo } from "@/lib/utils";
import {
  answerAskMessage,
  attachAnswerPost,
  blockAskSender,
  hideAskMessage,
  reportAskMessage,
  updateAskSettings,
} from "@/server/ask/actions";

export interface InboxMessage {
  id: string;
  body: string;
  promptId: string;
  status: string;
  answer: string | null;
  answerPostId: string | null;
  createdAt: string;
}

interface AskInboxProps {
  username: string;
  displayName: string;
  enabled: boolean;
  promptId: string;
  isNew: boolean;
  messages: InboxMessage[];
}

/** A thrown action (no connection) is an ordinary failure here, not a crashed page. */
const OFFLINE = { ok: false as const, error: "Couldn't reach CampusLoop. Check your connection and try again." };
const isClosedSheet = (err: unknown) => err instanceof Error && err.name === "AbortError";

export function AskInbox({ username, displayName, enabled, promptId, isNew, messages }: AskInboxProps) {
  const router = useRouter();
  const [on, setOn] = useState(enabled);
  const [prompt, setPrompt] = useState(promptId);
  const [copied, setCopied] = useState(false);
  const [makingStory, setMakingStory] = useState(false);
  const [replying, setReplying] = useState<InboxMessage | null>(null);
  const [confirm, setConfirm] = useState<{ kind: "report" | "block"; message: InboxMessage } | null>(null);
  const [pending, startTransition] = useTransition();

  const link = askShareUrl(username, typeof window !== "undefined" ? window.location.origin : undefined);
  const publicLink = askShareUrl(username);

  useEffect(() => {
    if (isNew) toast.success("Your anonymous link is ready. Share it on your story.");
  }, [isNew]);

  function save(patch: { enabled?: boolean; promptId?: string }, undo: () => void) {
    startTransition(async () => {
      const res = await updateAskSettings(patch).catch(() => OFFLINE);
      if (res.ok) return;
      undo();
      toast.error(res.error);
    });
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(publicLink);
      setCopied(true);
      toast.success("Link copied");
      trackShare("copy_link", "ask_link", username);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Could not copy. Press and hold the link to copy it.");
    }
  }

  async function shareLink() {
    if (typeof navigator.share !== "function") return copyLink();
    try {
      await navigator.share({ title: askPrompt(prompt).text, text: `${askPrompt(prompt).text}:`, url: publicLink });
      trackShare("native", "ask_link", username);
    } catch {
      // The sheet was closed.
    }
  }

  async function shareStory() {
    setMakingStory(true);
    try {
      const blob = await buildAskLinkStoryImage({
        name: displayName,
        promptText: askPrompt(prompt).text,
        displayUrl: askDisplayUrl(username),
      });
      if (!blob) throw new Error("no image");
      await navigator.clipboard?.writeText(publicLink).catch(() => undefined);
      const how = await shareOrDownloadImage(blob, `campusloop-ask-${username}.png`);
      toast.success(
        how === "shared"
          ? "Link copied. Add it to your story with the link sticker."
          : "Image saved and link copied. Post it to your story and add the link sticker."
      );
      trackShare("instagram_story", "ask_link", username);
    } catch (err) {
      if (!isClosedSheet(err)) toast.error("Couldn't make the story image. Try Copy link instead.");
    } finally {
      setMakingStory(false);
    }
  }

  function act(fn: () => Promise<{ ok: boolean; error?: string }>, done: string) {
    startTransition(async () => {
      const res = await fn().catch(() => OFFLINE);
      if (!res.ok) return void toast.error(res.error || "That didn't work. Try again.");
      toast.success(done);
      setConfirm(null);
      router.refresh();
    });
  }

  return (
    <BoardPage
      title="Anonymous messages"
      description="Share your link. Anyone can send you a message without their name. Only you see them."
    >
      <section aria-labelledby="ask-link-title" className="space-y-4 board-sheet p-4 sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id="ask-link-title" className="text-lg text-fg">
              Your link
            </h2>
            <p className="truncate text-sm text-brand-text">{askDisplayUrl(username)}</p>
          </div>
          <label className="flex shrink-0 items-center gap-2 text-sm text-fg-muted">
            {on ? "On" : "Off"}
            <Switch
              checked={on}
              onCheckedChange={(v: boolean) => {
                setOn(v);
                save({ enabled: v }, () => setOn(!v));
              }}
              aria-label="Accept anonymous messages"
            />
          </label>
        </div>

        <fieldset className="space-y-2">
          <legend className="text-sm font-medium text-fg">Prompt on your page</legend>
          <div className="flex flex-wrap gap-2">
            {ASK_PROMPTS.map((p) => (
              <Chip
                key={p.id}
                selected={prompt === p.id}
                onClick={() => {
                  setPrompt(p.id);
                  save({ promptId: p.id }, () => setPrompt(prompt));
                }}
              >
                {p.text}
              </Chip>
            ))}
          </div>
        </fieldset>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <Button onClick={shareStory} loading={makingStory} disabled={!on} className="font-semibold">
            <InstagramIcon className="size-4" />
            Share to story
          </Button>
          <Button variant="outline" onClick={shareLink} disabled={!on}>
            <Share2 className="size-4" aria-hidden="true" />
            Share link
          </Button>
          <Button variant="outline" onClick={copyLink} disabled={!on}>
            {copied ? <Check className="size-4 text-success" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />}
            {copied ? "Copied" : "Copy link"}
          </Button>
        </div>
        {!on && <p className="text-sm text-fg-muted">Your link is off. People who open it can't send anything.</p>}
        {link !== publicLink && (
          <p className="text-xs text-fg-subtle">
            Testing here? Your page is at{" "}
            <a href={link} className="underline">
              {link}
            </a>
          </p>
        )}
      </section>

      <section aria-labelledby="ask-inbox-title" className="space-y-3 pt-6">
        <h2 id="ask-inbox-title" className="px-4 text-lg text-fg sm:px-1">
          Inbox <span className="text-fg-subtle tabular-nums">{messages.length}</span>
        </h2>

        {messages.length === 0 ? (
          <EmptyState
            icon={Inbox}
            title="No messages yet"
            description="Post your link on your Instagram story. Messages show up here, and you get a notification for each one."
            bordered
          />
        ) : (
          <ul className="board-stack">
            {messages.map((m) => (
              <li key={m.id} className="board-sheet">
                <div className="space-y-2 p-4">
                  <div className="flex items-center justify-between gap-2 text-xs text-fg-muted">
                    <span>
                      {askPrompt(m.promptId).text} · {formatTimeAgo(m.createdAt)}
                    </span>
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        className="-m-2 flex size-11 items-center justify-center rounded-full text-fg-muted transition-ui hover:bg-surface-muted hover:text-fg focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                        aria-label="Message options"
                      >
                        <MoreHorizontal className="size-5" aria-hidden="true" />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => act(() => hideAskMessage(m.id), "Message hidden")}>
                          <EyeOff aria-hidden="true" />
                          Hide
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => setConfirm({ kind: "report", message: m })}>
                          <Flag aria-hidden="true" />
                          Report
                        </DropdownMenuItem>
                        <DropdownMenuItem variant="danger" onClick={() => setConfirm({ kind: "block", message: m })}>
                          <Ban aria-hidden="true" />
                          Block this sender
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                  <p className="text-base whitespace-pre-wrap break-words text-fg">{m.body}</p>
                  {m.answer && (
                    <p className="rounded-lg bg-surface-muted px-3 py-2 text-sm whitespace-pre-wrap break-words text-fg">
                      <span className="font-semibold">You: </span>
                      {m.answer}
                    </p>
                  )}
                </div>
                <div className="flex gap-2 border-t border-border px-4 py-3">
                  <Button size="sm" variant={m.answer ? "outline" : "primary"} onClick={() => setReplying(m)}>
                    {m.answer ? <Share2 aria-hidden="true" /> : <MessageSquareReply aria-hidden="true" />}
                    {m.answer ? "Share answer" : "Reply"}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => act(() => hideAskMessage(m.id), "Message hidden")}>
                    <EyeOff aria-hidden="true" />
                    Hide
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}

        <p className="px-4 text-xs leading-5 text-fg-muted sm:px-1">
          Every message here was written by a real person. We never add fake or bot messages. Messages with threats or
          bullying are filtered out before they reach you.
        </p>
      </section>

      {replying && (
        <ReplyDialog
          message={replying}
          username={username}
          onClose={() => {
            setReplying(null);
            router.refresh();
          }}
        />
      )}

      <ConfirmDialog
        isOpen={confirm !== null}
        title={confirm?.kind === "block" ? "Block this sender?" : "Report this message?"}
        description={
          confirm?.kind === "block"
            ? "They won't be able to send you more messages, and everything they sent is hidden. You still won't know who they are."
            : "It will be hidden from your inbox and sent to the CampusLoop safety team."
        }
        confirmText={confirm?.kind === "block" ? "Block" : "Report"}
        variant="danger"
        isLoading={pending}
        onClose={() => setConfirm(null)}
        onConfirm={() => {
          if (!confirm) return;
          const id = confirm.message.id;
          if (confirm.kind === "block") act(() => blockAskSender(id), "Sender blocked");
          else act(() => reportAskMessage(id, "Abusive anonymous message"), "Reported. Thanks for telling us.");
        }}
      />
    </BoardPage>
  );
}

function ReplyDialog({ message, username, onClose }: { message: InboxMessage; username: string; onClose: () => void }) {
  const [answer, setAnswer] = useState(message.answer ?? "");
  const [step, setStep] = useState<"write" | "share">(message.answer ? "share" : "write");
  const [saving, setSaving] = useState(false);
  const [posting, setPosting] = useState(false);
  const [posted, setPosted] = useState(Boolean(message.answerPostId));
  const [image, setImage] = useState<{ blob: Blob; url: string } | null>(null);

  useEffect(() => {
    if (step !== "share" || !answer.trim()) return;
    let url: string | null = null;
    let cancelled = false;
    buildAskAnswerImage({ question: message.body, answer, displayUrl: askDisplayUrl(username) }).then((blob) => {
      if (!blob || cancelled) return;
      url = URL.createObjectURL(blob);
      setImage({ blob, url });
    });
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [step, answer, message.body, username]);

  async function saveAnswer() {
    setSaving(true);
    const res = await answerAskMessage(message.id, answer).catch(() => OFFLINE);
    setSaving(false);
    if (!res.ok) return void toast.error(res.error);
    setStep("share");
  }

  async function shareImage() {
    if (!image) return;
    try {
      await navigator.clipboard?.writeText(askShareUrl(username)).catch(() => undefined);
      const how = await shareOrDownloadImage(image.blob, `campusloop-answer-${message.id.slice(0, 8)}.png`);
      toast.success(
        how === "shared" ? "Link copied for your link sticker." : "Image saved and link copied for your link sticker."
      );
      trackShare("instagram_story", "ask_answer", message.id);
    } catch (err) {
      if (!isClosedSheet(err)) toast.error("Couldn't share the card. Try again.");
    }
  }

  async function postToFeed() {
    setPosting(true);
    try {
      const res = await fetch("/api/posts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body: askAnswerPostBody(message.body, answer), type: "NORMAL", scope: "GLOBAL" }),
      });
      const data = (await res.json().catch(() => ({}))) as { id?: string; error?: string };
      if (!res.ok || !data.id) return void toast.error(data.error || "Couldn't post. Try again.");
      // The post is live by now, so a failed link back to this message must not invite a second post.
      await attachAnswerPost(message.id, data.id).catch(() => undefined);
      setPosted(true);
      toast.success("Posted to your feed");
    } catch {
      toast.error(OFFLINE.error);
    } finally {
      setPosting(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{step === "write" ? "Reply" : "Share your answer"}</DialogTitle>
          <DialogDescription>
            {step === "write"
              ? "Your reply is saved here. You choose if anyone else sees it."
              : "Post the card to your story. The sender stays anonymous."}
          </DialogDescription>
        </DialogHeader>

        <p className="rounded-lg bg-surface-muted px-3 py-2 text-sm whitespace-pre-wrap break-words text-fg">{message.body}</p>

        {step === "write" ? (
          <div className="space-y-3">
            <label htmlFor="ask-answer" className="sr-only">
              Your reply
            </label>
            <textarea
              id="ask-answer"
              value={answer}
              onChange={(e) => setAnswer(e.target.value.slice(0, ASK_ANSWER_MAX))}
              rows={4}
              maxLength={ASK_ANSWER_MAX}
              placeholder="Write your reply..."
              className="block min-h-28 w-full resize-none rounded-lg border border-border bg-surface px-3 py-2.5 text-base leading-6 text-fg placeholder:text-fg-subtle focus:border-brand focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={onClose}>
                Cancel
              </Button>
              <Button onClick={saveAnswer} loading={saving} disabled={!answer.trim()}>
                <Send className="size-4" aria-hidden="true" />
                Save reply
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex justify-center rounded-lg bg-surface-muted p-3">
              {image ? (
                // biome-ignore lint/performance/noImgElement: local blob preview
                <img src={image.url} alt="Answer card preview" className="h-72 w-auto rounded-md shadow-sm" />
              ) : (
                <div className="h-72 w-40 animate-pulse rounded-md bg-surface-sunken" />
              )}
            </div>
            <div className="grid grid-cols-1 gap-2">
              <Button onClick={shareImage} disabled={!image}>
                <InstagramIcon className="size-4" />
                Share to story
              </Button>
              <Button variant="outline" onClick={postToFeed} loading={posting} disabled={posted}>
                {posted ? <Check className="size-4 text-success" aria-hidden="true" /> : <Send className="size-4" aria-hidden="true" />}
                {posted ? "Posted to your feed" : "Also post to my feed"}
              </Button>
              <div className="flex justify-between">
                <Button variant="ghost" size="sm" onClick={() => setStep("write")}>
                  Edit reply
                </Button>
                <Button variant="ghost" size="sm" onClick={onClose}>
                  Done
                </Button>
              </div>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

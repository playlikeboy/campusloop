"use client";

import { Check, Heart, RotateCw } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { MentionTag, QuestionSticker, Sticker } from "@/components/ui/stickers";
import { cn } from "@/lib/utils";

/**
 * The things to press in the landing day. All of them are examples: nothing is
 * sent or saved, and every number is labelled as one.
 */

const REPLIES = [
  { who: "Front row", text: "His car is in the parking" },
  { who: "Also front row", text: "Wait. That is not his car" },
  { who: "Class rep", text: "Cancelled. Go back to sleep" },
] as const;

function Initial({ name }: { name: string }) {
  return (
    <span
      aria-hidden="true"
      className="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-subtle font-display text-sm font-bold text-brand-text"
    >
      {name.charAt(0)}
    </span>
  );
}

/** 8:56 am: keep pressing Refresh, the way everybody does. */
export function RefreshDemo() {
  const [shown, setShown] = useState(0);
  const done = shown === REPLIES.length;
  return (
    <Sticker className="border border-sticker-border p-5 shadow-none sm:p-6">
      <div className="flex gap-3">
        <Initial name="Second year" />
        <div className="min-w-0">
          <p className="text-sm font-semibold">Second year</p>
          <p className="sticker-caption mt-1 text-2xl text-balance sm:text-3xl">Is the 9 am on or not? I am not dressed</p>
        </div>
      </div>
      <ul aria-live="polite" className="mt-4 flex flex-col gap-3 empty:hidden">
        {REPLIES.slice(0, shown).map(({ who, text }) => (
          <li key={who} className="sticker-pop flex gap-3 [--pop-from:2deg]">
            <Initial name={who} />
            <p className="min-w-0 rounded-lg bg-surface-muted px-4 py-2.5">
              <span className="block text-sm font-semibold">{who}</span>
              {text}
            </p>
          </li>
        ))}
      </ul>
      <Button variant="secondary" className="mt-5" onClick={() => setShown(done ? 0 : shown + 1)}>
        <RotateCw aria-hidden="true" />
        {done ? "Ask again tomorrow" : "Refresh"}
      </Button>
    </Sticker>
  );
}

const CAPTIONS = [
  { id: "paneer", text: "Paneer, allegedly", share: 46 },
  { id: "soup", text: "Yesterday, but as a soup", share: 54 },
] as const;

/** 1:10 pm: two entries for one theme, pick the funnier one. */
export function MemeWarDemo() {
  const [pick, setPick] = useState<string | null>(null);
  return (
    <div>
      <p className="text-base font-semibold text-fg">This week's theme: your canteen in one line</p>
      <ul className="mt-4 grid grid-cols-2 gap-3 sm:gap-5">
        {CAPTIONS.map(({ id, text, share }, i) => {
          const chosen = pick === id;
          return (
            <li key={id} className="min-w-0">
              <button
                type="button"
                aria-pressed={chosen}
                onClick={() => setPick(id)}
                className={cn(
                  "flex aspect-[4/5] w-full cursor-pointer flex-col justify-between rounded-sticker bg-sticker p-4 text-left text-sticker-fg shadow-sticker outline-none transition-ui sm:aspect-square sm:p-6",
                  "hover:rotate-0 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-brand-subtle",
                  i === 0 ? "-rotate-3" : "rotate-2",
                  chosen && "rotate-0 bg-brand text-brand-fg",
                  pick && !chosen && "scale-95 opacity-80"
                )}
              >
                <span className="sticker-caption text-2xl text-balance sm:text-4xl">{text}</span>
                <span className="flex items-center gap-1.5 text-sm font-semibold tabular-nums">
                  {chosen && <Check aria-hidden="true" className="size-4" />}
                  {pick ? `${share}% picked this` : "Pick this one"}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <p className="mt-4 min-h-5 text-sm text-fg-muted" aria-live="polite">
        {pick ? "Example votes. In the app, your college decides." : ""}
      </p>
    </div>
  );
}

/** 5:40 pm: join the game. */
export function PlanDemo() {
  const [joined, setJoined] = useState(false);
  return (
    <Sticker className="rotate-2 p-5 sm:p-6">
      <p className="text-sm font-semibold text-fg-muted">Basketball club</p>
      <p className="sticker-caption mt-2 text-3xl text-balance sm:text-4xl">3-on-3 at 6. Losers buy dinner</p>
      <p className="mt-4 flex flex-wrap items-center gap-2 text-sm text-fg-muted" aria-live="polite">
        In so far:
        {["the_tall_one", "ankle.injury", "ref_probably"].map((name) => (
          <MentionTag key={name} username={name} size="sm" />
        ))}
        {joined && <MentionTag username="you" size="sm" className="sticker-pop bg-brand text-brand-fg" />}
      </p>
      <Button
        variant={joined ? "primary" : "outline"}
        aria-pressed={joined}
        onClick={() => setJoined((value) => !value)}
        className="mt-5"
      >
        {joined && <Check aria-hidden="true" />}
        {joined ? "You're in" : "Count me in"}
      </Button>
    </Sticker>
  );
}

const CHAT = [
  { id: "ask", text: "who has the notes" },
  { id: "which", text: "which unit" },
  { id: "yes", text: "yes" },
] as const;

const ANSWERS = [
  { id: "same", mine: "same", back: "great. now there are four of us" },
  { id: "send", mine: "sending them now", back: "best person on this campus" },
] as const;

const BUBBLE = "max-w-[85%] rounded-2xl px-4 py-2.5";

/** 9:30 pm: answer the group. */
export function GroupChatDemo() {
  const [answerId, setAnswerId] = useState<string | null>(null);
  const answer = ANSWERS.find(({ id }) => id === answerId);
  return (
    <Sticker className="-rotate-2 p-5">
      <p className="sticker-caption border-b border-border pb-3 text-xl">Unit 4 survivors</p>
      <div className="mt-4 flex flex-col items-start gap-2 text-base" aria-live="polite">
        {CHAT.map(({ id, text }) => (
          <p key={id} className={cn(BUBBLE, "bg-surface-muted text-fg")}>
            {text}
          </p>
        ))}
        {answer && (
          <>
            <p className={cn(BUBBLE, "chat-message-send self-end bg-brand text-brand-fg")}>{answer.mine}</p>
            <p className={cn(BUBBLE, "bg-surface-muted text-fg")}>{answer.back}</p>
          </>
        )}
      </div>
      <div className="mt-4 flex min-h-11 flex-wrap gap-2">
        {answer ? (
          <Button variant="ghost" onClick={() => setAnswerId(null)}>
            Unsend that
          </Button>
        ) : (
          ANSWERS.map(({ id, mine }) => (
            <Button key={id} variant="outline" onClick={() => setAnswerId(id)}>
              {mine}
            </Button>
          ))
        )}
      </div>
    </Sticker>
  );
}

/** 11:48 pm: write one, see how it looks with no name on it. Nothing leaves the page. */
export function ConfessDemo() {
  const [text, setText] = useState("");
  const [posted, setPosted] = useState("");
  if (!posted) {
    return (
      <QuestionSticker
        prompt="Confess something"
        value={text}
        onChange={setText}
        onSubmit={setPosted}
        placeholder="I still don't know my roommate's name"
        submitLabel="See it anonymous"
        maxLength={160}
        className="-rotate-1"
      />
    );
  }
  return (
    <div>
      <QuestionSticker prompt="Someone on campus" className="sticker-pop rotate-1">
        <p className="sticker-caption text-2xl break-words sm:text-3xl">{posted}</p>
      </QuestionSticker>
      <p className="mt-5 text-base text-story-field-muted" role="status">
        That is all anyone would see. It wasn't posted.
      </p>
      <Button
        variant="secondary"
        className="mt-3"
        onClick={() => {
          setPosted("");
          setText("");
        }}
      >
        Write another
      </Button>
    </div>
  );
}

/** 1:07 am: like them, find out they already liked you. */
export function MatchDemo() {
  const [liked, setLiked] = useState(false);
  return (
    <Sticker className="-rotate-2 p-6 sm:p-8" aria-live="polite">
      <p className="sticker-caption text-4xl text-balance sm:text-5xl">
        {liked ? "It's a match" : "Someone from the library, third floor"}
      </p>
      <p className="mt-3 text-base text-fg-muted">
        {liked ? "They liked you on Tuesday. You could have known on Tuesday." : "Final year. Always has a charger. Hates group projects."}
      </p>
      <Button variant="crush" aria-pressed={liked} onClick={() => setLiked((value) => !value)} className="mt-6" size="lg">
        <Heart aria-hidden="true" className={cn(liked && "fill-current")} />
        {liked ? "Liked" : "Like"}
      </Button>
    </Sticker>
  );
}

"use client";

import { Heart } from "lucide-react";
import { type CSSProperties, type PointerEvent, type ReactNode, useRef, useState } from "react";
import { LoopPointsSticker, MentionTag, PollSticker, QuestionSticker, Sticker } from "@/components/ui/stickers";
import { cn } from "@/lib/utils";
import { ExampleCountdown } from "./landing-example-countdown";

const STAGGER_MS = 70;
/** Stickers in use keep their own clicks: only the paper around a control drags. */
const CONTROLS = "a, button, input, textarea";

interface PileItemProps {
  /** Order in which it lands, bottom sticker first. */
  order: number;
  className: string;
  children: ReactNode;
}

/**
 * One sticker lying in the pile. Drag it with a mouse, or sideways with a
 * finger (an up or down swipe still scrolls the page). It cannot leave the pile.
 */
function PileItem({ order, className, children }: PileItemProps) {
  const ref = useRef<HTMLDivElement>(null);
  const grab = useRef<{ startX: number; startY: number; minX: number; maxX: number; minY: number; maxY: number } | null>(null);
  const [held, setHeld] = useState(false);

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    const el = ref.current;
    const pile = el?.parentElement;
    if (!el || !pile || event.button !== 0 || (event.target as HTMLElement).closest(CONTROLS)) return;
    const box = el.getBoundingClientRect();
    const area = pile.getBoundingClientRect();
    const x = Number.parseFloat(el.style.getPropertyValue("--dx")) || 0;
    const y = Number.parseFloat(el.style.getPropertyValue("--dy")) || 0;
    grab.current = {
      startX: event.clientX - x,
      startY: event.clientY - y,
      minX: x + area.left - box.left - box.width / 3,
      maxX: x + area.right - box.right + box.width / 3,
      minY: y + area.top - box.top - box.height / 4,
      maxY: y + area.bottom - box.bottom + box.height / 4,
    };
    el.setPointerCapture(event.pointerId);
    const top = Math.max(...Array.from(pile.children, (child) => Number((child as HTMLElement).style.zIndex) || 0));
    el.style.zIndex = String(top + 1);
    setHeld(true);
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const el = ref.current;
    const from = grab.current;
    if (!el || !from) return;
    const x = Math.min(from.maxX, Math.max(from.minX, event.clientX - from.startX));
    const y = Math.min(from.maxY, Math.max(from.minY, event.clientY - from.startY));
    el.style.setProperty("--dx", `${x}px`);
    el.style.setProperty("--dy", `${y}px`);
  };

  const letGo = () => {
    grab.current = null;
    setHeld(false);
  };

  return (
    <div
      ref={ref}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={letGo}
      onPointerCancel={letGo}
      style={{ zIndex: order } as CSSProperties}
      className={cn("pile-item absolute select-none", held ? "cursor-grabbing" : "cursor-grab", className)}
    >
      <div className="sticker-pop" style={{ animationDelay: `${order * STAGGER_MS}ms` }}>
        {children}
      </div>
    </div>
  );
}

const POLL_OPTIONS = [
  { id: "food", label: "Free food, every day", votes: 52 },
  { id: "eight", label: "No class before 11", votes: 71 },
  { id: "wifi", label: "Wi-Fi that works", votes: 38 },
] as const;

function ForeverPoll() {
  const [choice, setChoice] = useState<string | null>(null);
  return (
    <PollSticker
      question="Pick one, forever"
      options={POLL_OPTIONS.map((option) => ({
        ...option,
        votes: option.votes + (choice === option.id ? 1 : 0),
        chosen: choice === option.id,
      }))}
      showResults={choice !== null}
      onVote={setChoice}
      footer={choice ? "Example votes" : "Tap to vote"}
    />
  );
}

/** A handful of campus life, dropped on the hero. */
export function LandingPile() {
  return (
    <div className="relative h-[31rem] sm:h-[34rem] lg:h-[37rem]">
      <PileItem order={1} className="top-[2%] right-[2%] w-56 rotate-6 sm:right-[8%] sm:w-64 lg:right-0">
        <ExampleCountdown title="Fest starts in" />
      </PileItem>
      <PileItem order={2} className="top-[62%] left-[2%] w-64 -rotate-5 sm:left-[10%] sm:w-72 lg:top-[60%] lg:left-[4%]">
        <QuestionSticker prompt="Confess something">
          <p>I've had the library's only copy since first year. I'm in my final year.</p>
        </QuestionSticker>
      </PileItem>
      <PileItem order={3} className="top-[45%] right-0 w-52 rotate-3 sm:right-[6%] sm:w-60 lg:top-[36%] lg:-right-2">
        <Sticker className="flex flex-col items-start gap-1.5 p-4 text-sm">
          <span className="rounded-2xl bg-surface-muted px-3 py-2 text-fg">where are you</span>
          <span className="self-end rounded-2xl bg-brand px-3 py-2 text-brand-fg">5 min away</span>
          <span className="rounded-2xl bg-surface-muted px-3 py-2 text-fg">you said that an hour ago</span>
        </Sticker>
      </PileItem>
      <PileItem order={4} className="top-[13%] left-0 w-64 -rotate-3 sm:left-[6%] sm:w-72 lg:top-[8%] lg:left-0 lg:w-80">
        <ForeverPoll />
      </PileItem>
      <PileItem order={5} className="right-[4%] bottom-[2%] rotate-8 sm:right-[14%] lg:right-[6%] lg:bottom-[4%]">
        <Sticker tone="crush" className="flex items-center gap-3 px-5 py-4">
          <Heart className="size-7 shrink-0 fill-current" aria-hidden="true" />
          <span className="sticker-caption text-2xl sm:text-3xl">It's a match</span>
        </Sticker>
      </PileItem>
      <PileItem order={6} className="top-0 left-[6%] rotate-2 sm:left-[24%] lg:top-[1%] lg:left-[22%]">
        <MentionTag username="you get in here" className="h-10 px-4 text-base shadow-sticker" />
      </PileItem>
      <PileItem order={7} className="top-[56%] left-[34%] hidden -rotate-6 sm:block lg:top-[55%] lg:left-[30%]">
        <LoopPointsSticker points={75} label="for winning Meme War" />
      </PileItem>
    </div>
  );
}

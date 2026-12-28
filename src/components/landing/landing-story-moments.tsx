"use client";

import { Check } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { MentionTag, PollSticker, QuestionSticker, Sticker } from "@/components/ui/stickers";
import { ExampleCountdown } from "./landing-example-countdown";
import type { StoryPlace } from "./landing-places";

interface MomentBase {
  /** The campus city this example is set in. */
  place: StoryPlace["id"];
  who: string;
  when: string;
  caption: string;
  /** Story field behind the moment. Pink is reserved for Campus Match moments. */
  field: "ink" | "deep" | "paper";
}

/** Example campus moments shown in the landing story frame. All of them are labelled examples. */
export type StoryMoment = MomentBase &
  (
    | { kind: "poll"; options: ReadonlyArray<{ id: string; label: string; votes: number }> }
    | { kind: "question"; prompt: string }
    | { kind: "countdown"; event: string }
    | { kind: "mention"; plan: string; going: readonly string[] }
  );

/** One per place, in the order of STORY_PLACES. */
export const STORY_MOMENTS: readonly StoryMoment[] = [
  {
    place: "pune",
    who: "Hostel 7",
    when: "2h",
    caption: "What's for dinner tonight?",
    field: "ink",
    kind: "poll",
    options: [
      { id: "mess", label: "Mess food", votes: 18 },
      { id: "maggi", label: "Maggi at the gate", votes: 41 },
      { id: "order", label: "Order in", votes: 27 },
    ],
  },
  {
    place: "lagos",
    who: "Hall 3",
    when: "35m",
    caption: "Who makes better jollof?",
    field: "paper",
    kind: "poll",
    options: [
      { id: "nigeria", label: "Nigeria, obviously", votes: 46 },
      { id: "ghana", label: "Ghana, sorry", votes: 31 },
      { id: "free", label: "Whoever is sharing", votes: 58 },
    ],
  },
  {
    place: "manchester",
    who: "Second years",
    when: "5h",
    caption: "Ask us before you sign a lease",
    field: "deep",
    kind: "question",
    prompt: "Ask me about student houses",
  },
  {
    place: "manila",
    who: "Basketball club",
    when: "20m",
    caption: "Need 2 players for tonight",
    field: "ink",
    kind: "mention",
    plan: "3-on-3 at 6 on the covered court. Losers buy dinner.",
    going: ["miggy_r", "bea.santos"],
  },
  {
    place: "austin",
    who: "Student radio",
    when: "1d",
    caption: "Open mic is almost here",
    field: "paper",
    kind: "countdown",
    event: "Open mic night",
  },
];

type MomentOf<K extends StoryMoment["kind"]> = Extract<StoryMoment, { kind: K }>;

function PollMoment({ options }: Pick<MomentOf<"poll">, "options">) {
  const [choice, setChoice] = useState<string | null>(null);
  return (
    <PollSticker
      options={options.map((o) => ({
        ...o,
        votes: o.votes + (choice === o.id ? 1 : 0),
        chosen: choice === o.id,
      }))}
      showResults={choice !== null}
      onVote={setChoice}
      footer={choice ? "Example votes. Your college's polls show real ones." : "Tap to vote"}
    />
  );
}

function QuestionMoment({ prompt }: Pick<MomentOf<"question">, "prompt">) {
  const [value, setValue] = useState("");
  const [sent, setSent] = useState(false);
  if (sent) {
    return (
      <QuestionSticker prompt={prompt}>
        <p className="flex items-start gap-2 font-semibold">
          <Check className="mt-0.5 size-4.5 shrink-0 text-brand-text" aria-hidden="true" />
          Example sent. Join to ask people at your own college.
        </p>
      </QuestionSticker>
    );
  }
  return (
    <QuestionSticker
      prompt={prompt}
      value={value}
      onChange={setValue}
      onSubmit={() => setSent(true)}
      placeholder="Type your question"
      maxLength={140}
    />
  );
}

function CountdownMoment({ event }: Pick<MomentOf<"countdown">, "event">) {
  const [going, setGoing] = useState(false);
  return (
    <div className="flex flex-col gap-3">
      <ExampleCountdown title={event} />
      <Button
        variant={going ? "primary" : "outline"}
        aria-pressed={going}
        onClick={() => setGoing((g) => !g)}
        className="self-start"
      >
        {going && <Check aria-hidden="true" />}
        {going ? "You're going" : "I'm going"}
      </Button>
    </div>
  );
}

function MentionMoment({ plan, going }: Pick<MomentOf<"mention">, "plan" | "going">) {
  const [joined, setJoined] = useState(false);
  return (
    <Sticker className="flex flex-col gap-3 p-4">
      <p className="text-base">{plan}</p>
      <p className="flex flex-wrap items-center gap-2 text-sm text-fg-muted">
        In so far:
        {going.map((username) => (
          <MentionTag key={username} username={username} size="sm" />
        ))}
        {joined && <MentionTag username="you" size="sm" />}
      </p>
      <Button
        variant={joined ? "primary" : "outline"}
        aria-pressed={joined}
        onClick={() => setJoined((j) => !j)}
        className="self-start"
      >
        {joined && <Check aria-hidden="true" />}
        {joined ? "You're in" : "Count me in"}
      </Button>
    </Sticker>
  );
}

export function StoryMomentSticker({ moment }: { moment: StoryMoment }) {
  switch (moment.kind) {
    case "poll":
      return <PollMoment options={moment.options} />;
    case "question":
      return <QuestionMoment prompt={moment.prompt} />;
    case "countdown":
      return <CountdownMoment event={moment.event} />;
    case "mention":
      return <MentionMoment plan={moment.plan} going={moment.going} />;
  }
}

"use client";

import { BarChart3, Plus, Swords, Trash2 } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import dynamic from "next/dynamic";
import { useRef } from "react";
import { Chip } from "@/components/ui/chip";
import { Skeleton } from "@/components/ui/skeleton";
import { EMPTY_VERSUS, type VersusPair } from "@/lib/polls/college-versus";
import { cn } from "@/lib/utils";

const CollegeVersusPicker = dynamic(
  () => import("@/components/polls/college-versus-picker").then((mod) => mod.CollegeVersusPicker),
  { ssr: false, loading: () => <Skeleton className="h-28 w-full rounded-md" /> }
);

interface PollOptionsEditorProps {
  options: string[];
  onChange: (index: number, value: string) => void;
  onAdd: () => void;
  onRemove: (index: number) => void;
  /** The two colleges of a "College vs college" poll, or null for a normal poll. */
  versus: VersusPair | null;
  /** Leave out to hide "College vs college", e.g. when the poll must stay in one community. */
  onVersusChange?: (versus: VersusPair | null) => void;
}

export function PollOptionsEditor({
  options,
  onChange,
  onAdd,
  onRemove,
  versus,
  onVersusChange,
}: PollOptionsEditorProps) {
  // Switching to a normal poll and back brings the picked colleges back.
  const lastPair = useRef<VersusPair>(EMPTY_VERSUS);

  function toggleVersus(on: boolean) {
    if (versus) lastPair.current = versus;
    onVersusChange?.(on ? lastPair.current : null);
  }

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0, height: 0 }}
        animate={{ opacity: 1, height: "auto" }}
        exit={{ opacity: 0, height: 0 }}
        transition={{ duration: 0.25, ease: "easeOut" }}
        // The college list drops below this box, so it must not be cut off.
        className={cn(!versus && "overflow-hidden")}
      >
        <div className="mx-4 sm:mx-5 mb-4 rounded-lg border border-success/20 bg-success/5 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-xs font-bold text-fg">
              <BarChart3 className="size-4 text-success" /> Voting Options
            </span>
            {!versus && options.length < 6 && (
              <button
                type="button"
                onClick={onAdd}
                className="flex items-center gap-1 rounded-xl border border-success/30 bg-success/10 px-2.5 py-1 text-xs font-bold text-success transition-transform hover:bg-success/20 active:scale-95 cursor-pointer"
              >
                <Plus className="size-3" /> Add Option
              </button>
            )}
          </div>

          {onVersusChange && (
            <Chip
              size="sm"
              selected={versus !== null}
              onSelectedChange={toggleVersus}
              icon={<Swords aria-hidden />}
            >
              College vs college
            </Chip>
          )}

          {versus && onVersusChange ? (
            <CollegeVersusPicker pair={versus} onChange={onVersusChange} />
          ) : (
            <>
              <div className="space-y-2">
                {options.map((option, index) => (
                  <motion.div
                    key={index}
                    initial={{ opacity: 0, x: -8 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: index * 0.03 }}
                    className="flex items-center gap-2"
                  >
                    <span className="flex size-7 shrink-0 items-center justify-center rounded-xl bg-success/15 text-xs font-bold text-success border border-success/20 shadow-xs">
                      {String.fromCharCode(65 + index)}
                    </span>
                    <input
                      type="text"
                      placeholder={`Option ${index + 1}`}
                      value={option}
                      required={index < 2}
                      maxLength={80}
                      onChange={(e) => onChange(index, e.target.value)}
                      className="h-11 min-w-0 flex-1 rounded-md border border-border bg-surface px-3.5 text-base sm:text-sm font-medium outline-none transition-colors placeholder:text-fg-subtle focus:border-success/50 focus:ring-1 focus:ring-success/20 shadow-xs"
                    />
                    {options.length > 2 && (
                      <button
                        type="button"
                        onClick={() => onRemove(index)}
                        aria-label={`Remove option ${index + 1}`}
                        className="rounded-xl p-2 text-fg-muted transition-colors hover:bg-danger/10 hover:text-danger cursor-pointer active:scale-95"
                      >
                        <Trash2 className="size-4" />
                      </button>
                    )}
                  </motion.div>
                ))}
              </div>

              <p className="text-xs font-semibold text-fg-muted flex items-center justify-between">
                <span>Add at least 2 options</span>
                <span className="tabular-nums font-bold">{options.filter((o) => o.trim()).length}/6 options</span>
              </p>
            </>
          )}
        </div>
      </motion.div>
    </AnimatePresence>
  );
}

"use client";

import { Search } from "lucide-react";
import { useMemo, useState } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { Chip } from "@/components/ui/chip";
import { Input } from "@/components/ui/input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import type { SegmentSpec } from "@/lib/email-campaigns/segment-spec";

/**
 * The audience filters for Admin -> Emails, shared with Admin -> Nudges.
 * Every filter combines with AND; the caller shows the live count.
 */
export interface SegmentBuilderProps {
  segment: SegmentSpec;
  onChange: (patch: Partial<SegmentSpec>) => void;
  colleges: { id: string; name: string; students: number }[];
  branches: { value: string; students: number }[];
}

const labelCls = "text-sm font-semibold text-fg";
const hintCls = "text-xs text-fg-muted";

function Field({ id, label, hint, children }: { id: string; label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className={labelCls}>
        {label}
      </label>
      {children}
      {hint && <p className={hintCls}>{hint}</p>}
    </div>
  );
}

export function SegmentBuilder({ segment, onChange: setSeg, colleges, branches }: SegmentBuilderProps) {
  const [collegeQuery, setCollegeQuery] = useState("");
  const filteredColleges = useMemo(() => {
    const q = collegeQuery.trim().toLowerCase();
    const list = q ? colleges.filter((c) => c.name.toLowerCase().includes(q)) : colleges;
    return list.slice(0, 40);
  }, [colleges, collegeQuery]);
  const collegeName = useMemo(() => new Map(colleges.map((c) => [c.id, c.name])), [colleges]);

  return (
    <>
      <div className="space-y-2">
        <p className={labelCls}>College verification</p>
        <SegmentedControl
          size="sm"
          aria-label="College verification"
          value={segment.verification}
          onChange={(v) => setSeg({ verification: v })}
          options={[
            { value: "all", label: "Everyone" },
            { value: "verified", label: "Verified" },
            { value: "unverified", label: "Not verified" },
          ]}
        />
      </div>

      <div className="space-y-2">
        <p className={labelCls}>Onboarding</p>
        <SegmentedControl
          size="sm"
          aria-label="Onboarding"
          value={segment.onboarding}
          onChange={(v) => setSeg({ onboarding: v })}
          options={[
            { value: "any", label: "Any" },
            { value: "finished", label: "Finished" },
            { value: "not_finished", label: "Not finished" },
          ]}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="seg-inactive" label="Inactive for at least (days)" hint="Not seen in the app for this long.">
          <Input
            id="seg-inactive"
            type="number"
            inputMode="numeric"
            min={1}
            placeholder="Any"
            value={segment.inactiveDays ?? ""}
            onChange={(e) => setSeg({ inactiveDays: e.target.value ? Math.max(1, Number(e.target.value)) : null })}
          />
        </Field>
        <Field id="seg-joined" label="Joined in the last (days)">
          <Input
            id="seg-joined"
            type="number"
            inputMode="numeric"
            min={1}
            placeholder="Any"
            value={segment.joinedWithinDays ?? ""}
            onChange={(e) => setSeg({ joinedWithinDays: e.target.value ? Math.max(1, Number(e.target.value)) : null })}
          />
        </Field>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <p className={labelCls}>Android app</p>
          <SegmentedControl
            size="sm"
            aria-label="Android app"
            value={segment.androidApp}
            onChange={(v) => setSeg({ androidApp: v })}
            options={[
              { value: "any", label: "Any" },
              { value: "with", label: "Has it" },
              { value: "without", label: "Does not" },
            ]}
          />
        </div>
        <div className="space-y-2">
          <p className={labelCls}>Play</p>
          <SegmentedControl
            size="sm"
            aria-label="Play players"
            value={segment.play}
            onChange={(v) => setSeg({ play: v })}
            options={[
              { value: "any", label: "Any" },
              { value: "players", label: "Played" },
              { value: "non_players", label: "Never" },
            ]}
          />
        </div>
      </div>

      <div className="space-y-2">
        <p className={labelCls}>Year</p>
        <div className="flex flex-wrap gap-2">
          {[1, 2, 3, 4, 5].map((y) => (
            <Chip
              key={y}
              size="sm"
              selected={segment.years.includes(y)}
              onSelectedChange={(on) =>
                setSeg({ years: on ? [...segment.years, y].sort() : segment.years.filter((v) => v !== y) })
              }
            >
              Year {y}
            </Chip>
          ))}
        </div>
      </div>

      {branches.length > 0 && (
        <div className="space-y-2">
          <p className={labelCls}>Branch</p>
          <div className="flex max-h-40 flex-wrap gap-2 overflow-y-auto">
            {branches.map((b) => (
              <Chip
                key={b.value}
                size="sm"
                count={b.students}
                selected={segment.branches.includes(b.value)}
                onSelectedChange={(on) =>
                  setSeg({
                    branches: on ? [...segment.branches, b.value] : segment.branches.filter((v) => v !== b.value),
                  })
                }
              >
                {b.value}
              </Chip>
            ))}
          </div>
        </div>
      )}

      <div className="space-y-2">
        <p className={labelCls}>Colleges</p>
        {segment.institutionIds.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {segment.institutionIds.map((id) => (
              <Chip
                key={id}
                size="sm"
                selected
                onRemove={() => setSeg({ institutionIds: segment.institutionIds.filter((v) => v !== id) })}
              >
                {collegeName.get(id) ?? "College"}
              </Chip>
            ))}
          </div>
        )}
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-fg-subtle" aria-hidden />
          <Input
            aria-label="Search colleges"
            placeholder="Search colleges with students"
            value={collegeQuery}
            onChange={(e) => setCollegeQuery(e.target.value)}
            className="pl-9"
          />
        </div>
        <ul className="max-h-56 divide-y divide-border overflow-y-auto rounded-md border border-border">
          {filteredColleges.map((c) => {
            const checked = segment.institutionIds.includes(c.id);
            return (
              <li key={c.id}>
                <label className="flex min-h-11 cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-surface-muted">
                  <Checkbox
                    checked={checked}
                    onCheckedChange={(on) =>
                      setSeg({
                        institutionIds: on
                          ? [...segment.institutionIds, c.id]
                          : segment.institutionIds.filter((v) => v !== c.id),
                      })
                    }
                  />
                  <span className="min-w-0 flex-1 truncate text-fg">{c.name}</span>
                  <span className="shrink-0 text-xs text-fg-muted">{c.students.toLocaleString("en-IN")}</span>
                </label>
              </li>
            );
          })}
          {filteredColleges.length === 0 && <li className="px-3 py-4 text-center text-sm text-fg-muted">No colleges match.</li>}
        </ul>
      </div>
    </>
  );
}

"use client";

import { School } from "lucide-react";
import { useCallback, useRef } from "react";
import { type ComboboxOption, SearchableCombobox } from "@/components/ui/searchable-combobox";
import { fetcher } from "@/lib/api";
import { collegePlace, countryName, isForeignCountry } from "@/lib/country";
import { type VersusCollege, type VersusPair, versusLabels } from "@/lib/polls/college-versus";

interface CollegeResult {
  id: string;
  name: string;
  state?: string | null;
  district?: string | null;
  country?: string | null;
  countryCode?: string | null;
}

function toCollege(result: CollegeResult): VersusCollege {
  return { id: result.id, name: result.name, place: collegePlace(result), countryCode: result.countryCode };
}

function toOption(college: VersusCollege): ComboboxOption {
  return {
    value: college.id,
    label: college.name,
    subtitle: college.place ?? undefined,
    badge: isForeignCountry(college.countryCode) ? countryName(college.countryCode) : undefined,
    icon: <School className="size-3.5 shrink-0 text-brand-text" aria-hidden />,
  };
}

/** One side of the poll: searches the whole directory and hands back the picked college. */
function CollegeField({
  label,
  id,
  value,
  exclude,
  onPick,
}: {
  label: string;
  id: string;
  value: VersusCollege | null;
  /** The other side, so the same college cannot be picked twice. */
  exclude: string | undefined;
  onPick: (college: VersusCollege | null) => void;
}) {
  // The combobox reports only an id, so keep what each search returned.
  const found = useRef(new Map<string, VersusCollege>());

  const search = useCallback(
    async (query: string) => {
      const { colleges = [] } = await fetcher<{ colleges?: CollegeResult[] }>(
        `/api/colleges?q=${encodeURIComponent(query)}&limit=25`
      );
      const picks = colleges.filter((college) => college.id !== exclude).map(toCollege);
      for (const college of picks) found.current.set(college.id, college);
      return picks.map(toOption);
    },
    [exclude]
  );

  return (
    <div className="min-w-0 flex-1 space-y-1.5">
      <label htmlFor={id} className="block text-xs font-medium text-fg-muted">
        {label}
      </label>
      <SearchableCombobox
        id={id}
        value={value?.id ?? ""}
        options={value ? [toOption(value)] : []}
        onSearchAsync={search}
        onChange={(collegeId) => onPick(found.current.get(collegeId) ?? null)}
        placeholder="Pick a college"
        searchPlaceholder="College name or city"
        emptyText="No college matches this search. Try its city or full name."
      />
    </div>
  );
}

/** Picks the two colleges of a "College vs college" poll and shows what voters will see. */
export function CollegeVersusPicker({ pair, onChange }: { pair: VersusPair; onChange: (pair: VersusPair) => void }) {
  const [first, second] = pair;
  const labels = versusLabels(pair);
  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-3 sm:flex-row">
        <CollegeField
          id="versus-first"
          label="First college"
          value={first}
          exclude={second?.id}
          onPick={(college) => onChange([college, second])}
        />
        <CollegeField
          id="versus-second"
          label="Second college"
          value={second}
          exclude={first?.id}
          onPick={(college) => onChange([first, college])}
        />
      </div>
      <p className="text-xs text-fg-muted" aria-live="polite">
        {labels ? (
          <>
            People vote for <span className="font-semibold text-fg">{labels[0]}</span> or{" "}
            <span className="font-semibold text-fg">{labels[1]}</span>.{" "}
          </>
        ) : first && second ? (
          "These two have the same name and place, so voters could not tell them apart. "
        ) : null}
        This poll goes out to all colleges.
      </p>
    </div>
  );
}

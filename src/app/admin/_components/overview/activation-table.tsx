import { ACTIVATION_STEPS, type ActivationFunnel, activationPct } from "@/server/admin/activation";
import { cn } from "@/lib/utils";
import { EmptyNote } from "@/features/admin/components/overview/blocks";

/**
 * New-member activation table: one row per segment, one column per step.
 * Each cell shows the count and its share of the segment's signups (D1 and D7
 * use only members old enough to have reached that day).
 */
export function ActivationTable({ data }: { data: ActivationFunnel }) {
  const all = data.rows.find((r) => r.key === "all");
  if (!all || all.counts.signed_up === 0) return <EmptyNote>No new members in the last {data.windowDays} days.</EmptyNote>;

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-sm">
        <caption className="sr-only">New-member activation by segment</caption>
        <thead>
          <tr className="border-b border-border text-left text-xs text-fg-muted">
            <th scope="col" className="py-2 pr-3 font-medium">
              Segment
            </th>
            {ACTIVATION_STEPS.map((s) => (
              <th key={s.key} scope="col" className="px-2 py-2 text-right font-medium">
                {s.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.rows.map((row) => {
            const c = row.counts;
            const base = (key: string) => (key === "d1" ? c.d1_eligible : key === "d7" ? c.d7_eligible : c.signed_up);
            return (
              <tr key={row.key} className={cn("border-b border-border last:border-0", row.key === "all" && "font-semibold")}>
                <th scope="row" className="py-2 pr-3 text-left font-medium text-fg">
                  {row.label}
                </th>
                {ACTIVATION_STEPS.map((s) => {
                  const n = c[s.key];
                  const pct = s.key === "signed_up" ? null : activationPct(n, base(s.key));
                  return (
                    <td key={s.key} className="px-2 py-2 text-right tabular-nums text-fg">
                      {n.toLocaleString("en-IN")}
                      {s.key === "signed_up" ? null : (
                        <span className="ml-1 text-xs font-normal text-fg-muted">{pct === null ? "–" : `${pct}%`}</span>
                      )}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

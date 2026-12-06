import { getInviterStats } from "@/lib/referrals/admin-stats";

/** Invite clicks, joins and credited joins per member. Server component. */
export async function InviteStatsTable() {
  const rows = await getInviterStats().catch(() => null);
  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-base font-semibold text-fg">Member invites</h2>
        <p className="text-sm text-fg-muted">
          Clicks on /join?invite=, ?ref= and member short links. Joined counts members who named this inviter; credited
          counts joins that passed the anti-abuse checks and paid Loop Points.
        </p>
      </div>
      {rows === null ? (
        <p className="text-sm text-danger">Couldn&apos;t load invite stats.</p>
      ) : rows.length === 0 ? (
        <p className="text-sm text-fg-muted">No member invite clicks or joins yet.</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full min-w-[560px] text-left text-xs">
            <thead className="border-b border-border bg-surface-muted font-bold text-fg-muted">
              <tr>
                <th className="p-3">Member</th>
                <th className="p-3 text-right">Clicks</th>
                <th className="p-3 text-right">Joined</th>
                <th className="p-3 text-right">Credited</th>
                <th className="p-3">Last click</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.username} className="border-b border-border last:border-0">
                  <td className="p-3">
                    <a href={`/@${r.username}`} className="font-semibold text-fg hover:underline">
                      @{r.username}
                    </a>
                    <span className="ml-2 text-fg-muted">{r.displayName}</span>
                  </td>
                  <td className="p-3 text-right tabular-nums">{r.clicks}</td>
                  <td className="p-3 text-right tabular-nums">{r.joins}</td>
                  <td className="p-3 text-right tabular-nums">{r.credited}</td>
                  <td className="p-3 text-fg-muted">
                    {r.lastClickAt ?? "-"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

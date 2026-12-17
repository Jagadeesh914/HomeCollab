import { ErrorState, LoadingBlock, PageHeader, Panel, InlineAlert } from "../components/ui";
import { BarList, Ring, Stars } from "../components/widgets";
import { api } from "../lib/api";
import { timeAgo } from "../lib/format";
import { useAsync } from "../lib/hooks";

function Metric({ label, value, unit, note }: { label: string; value: number | null; unit: string; note: string }) {
  return (
    <div className="rounded-2xl border border-line bg-white p-5">
      <p className="text-sm font-semibold text-ink-soft">{label}</p>
      <p className="mt-1 font-display text-4xl font-bold tabular-nums">{value === null ? "N/A" : value}{value !== null ? <span className="ml-1 text-base font-semibold text-ink-faint">{unit}</span> : null}</p>
      <p className="mt-1 text-xs text-ink-faint">{value === null ? "Not enough data yet" : note}</p>
    </div>
  );
}

export function Analytics() {
  const load = useAsync(async () => (await api.analytics()).analytics, []);
  if (load.loading && !load.data) return <LoadingBlock label="Calculating your analytics" />;
  if (load.error || !load.data) return <ErrorState error={load.error ?? "Could not load analytics"} onRetry={load.reload} />;
  const a = load.data;
  const noData = a.requestsSent.total === 0 && a.requestsReceived.total === 0 && a.orders.total === 0;
  const dist = (["5", "4", "3", "2", "1"] as const).map((k) => ({ label: `${k} star${k === "1" ? "" : "s"}`, value: a.ratingDistribution[k], color: "#e0a010" }));

  return (
    <div className="space-y-6">
      <PageHeader title="Analytics" subtitle="Everything here is calculated from your real activity on the platform. Nothing is estimated." />
      {noData ? <InlineAlert tone="info">There is no activity yet, so most figures show N/A. They fill in as you create orders and send or receive requests.</InlineAlert> : null}

      <div className="grid gap-4 sm:grid-cols-3">
        <Panel><Ring value={a.acceptanceRate} label="Acceptance rate" /><p className="mt-3 text-xs text-ink-faint">Requests ever accepted ÷ requests you sent (paper Eq. 14).</p></Panel>
        <Metric label="Average collaboration distance" value={a.averageCollaborationDistanceKm} unit="km" note="Mean distance of accepted collaborations (paper Eq. 15)." />
        <Metric label="Average matching time" value={a.averageMatchingTimeMs} unit="ms" note="Engine time per recommendation run on this server (paper Eq. 16)." />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Your orders">
          <BarList rows={[
            { label: "Open", value: a.orders.open, color: "#3340a8" }, { label: "Matched", value: a.orders.matched, color: "#e0a010" },
            { label: "Fulfilled", value: a.orders.fulfilled, color: "#23805a" }, { label: "Cancelled", value: a.orders.cancelled, color: "#8c8576" },
          ]} />
          <p className="mt-4 text-sm text-ink-soft"><span className="font-bold text-ink">{a.unitsOutsourced}</span> units delivered by partners across completed orders.</p>
        </Panel>
        <Panel title="Requests you sent">
          <BarList rows={[
            { label: "Pending", value: a.requestsSent.pending, color: "#e0a010" }, { label: "Accepted", value: a.requestsSent.accepted, color: "#3340a8" },
            { label: "Completed", value: a.requestsSent.completed, color: "#23805a" }, { label: "Declined", value: a.requestsSent.rejected, color: "#b42318" },
            { label: "Cancelled", value: a.requestsSent.cancelled, color: "#8c8576" },
          ]} />
        </Panel>
        <Panel title="Requests you received">
          <BarList rows={[
            { label: "Pending", value: a.requestsReceived.pending, color: "#e0a010" }, { label: "Accepted", value: a.requestsReceived.accepted, color: "#3340a8" },
            { label: "Completed", value: a.requestsReceived.completed, color: "#23805a" }, { label: "Declined", value: a.requestsReceived.rejected, color: "#b42318" },
          ]} />
          <p className="mt-4 text-sm text-ink-soft"><span className="font-bold text-ink">{a.unitsFulfilledAsPartner}</span> units fulfilled for others.</p>
        </Panel>
        <Panel title="Ratings you received">
          <div className="mb-4 flex items-center gap-3">
            <span className="font-display text-4xl font-bold tabular-nums">{a.reliability.averageStars === null ? "N/A" : a.reliability.averageStars.toFixed(1)}</span>
            {a.reliability.averageStars !== null ? <Stars value={a.reliability.averageStars} size="h-5 w-5" /> : null}
            <span className="text-sm text-ink-soft">{a.reliability.ratingCount} rating{a.reliability.ratingCount === 1 ? "" : "s"}</span>
          </div>
          <BarList rows={dist} />
          <p className="mt-4 text-xs text-ink-faint">Reliability score used in rankings: {Math.round(a.reliability.score * 100)}/100 (smoothed toward 75 when you have few ratings).</p>
        </Panel>
      </div>

      <Panel title="Recent activity">
        {a.recentActivity.length === 0 ? <p className="text-sm text-ink-soft">Nothing yet.</p> : (
          <ul className="divide-y divide-line">{a.recentActivity.map((r, i) => <li key={i} className="flex items-center justify-between gap-3 py-2.5 text-sm"><span>{r.text}</span><span className="text-ink-faint">{timeAgo(r.at)}</span></li>)}</ul>
        )}
      </Panel>
    </div>
  );
}

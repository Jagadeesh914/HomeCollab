import { Icon } from "../components/icons";
import { DemoBadge, EmptyState, ErrorState, LoadingBlock, PageHeader, StatusBadge } from "../components/ui";
import { api } from "../lib/api";
import { formatWindow } from "../lib/format";
import { useAsync } from "../lib/hooks";
import { Link } from "../lib/router";

export function Orders() {
  const load = useAsync(() => api.orders(), []);
  const newButton = (
    <Link to="/app/orders/new" className="inline-flex h-10 items-center gap-2 rounded-lg bg-brand-700 px-4 text-sm font-semibold text-white hover:bg-brand-800"><Icon name="plus" className="h-4 w-4" />New excess order</Link>
  );
  return (
    <div>
      <PageHeader title="Excess orders" subtitle="Orders that are bigger than your own capacity. Open one to find collaborators." actions={newButton} />
      {load.loading && !load.data ? <LoadingBlock label="Loading orders" /> : load.error || !load.data ? <ErrorState error={load.error ?? "Could not load orders"} onRetry={load.reload} /> : load.data.orders.length === 0 ? (
        <EmptyState icon="orders" title="No orders yet" action={newButton}>When demand is higher than you can handle, log the order here and the platform will look for suitable partners.</EmptyState>
      ) : (
        <ul className="space-y-3">
          {load.data.orders.map((o) => (
            <li key={o.id}>
              <Link to={`/app/orders/${o.id}`} className="flex flex-col gap-3 rounded-2xl border border-line bg-white p-5 transition-colors hover:border-brand-200 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="truncate text-base font-bold">{o.title}</h2>
                    {o.isSynthetic ? <DemoBadge /> : null}
                  </div>
                  <p className="mt-1 text-sm text-ink-soft">{formatWindow(o.windowStart, o.windowEnd)}</p>
                  <p className="mt-1 flex flex-wrap gap-1.5">{o.skills.map((s) => <span key={s} className="rounded-full bg-mist px-2 py-0.5 text-xs font-semibold capitalize text-ink-soft">{s}</span>)}</p>
                </div>
                <div className="flex items-center gap-5 sm:text-right">
                  <div>
                    <p className="font-display text-2xl font-bold tabular-nums">{o.excessUnits}</p>
                    <p className="text-xs text-ink-faint">
                      {o.allocatedUnits > 0 ? `${o.allocatedUnits}/${o.excessUnits} allocated` : "extra units needed"}
                    </p>
                  </div>
                  <StatusBadge status={o.status} />
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

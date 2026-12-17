import type { CollaborationDto, OrderDto } from "@homecollab/shared";
import { Icon } from "../components/icons";
import { Badge, Button, EmptyState, ErrorState, LoadingBlock, PageHeader, Panel, StatusBadge } from "../components/ui";
import { useAuth } from "../lib/auth";
import { api } from "../lib/api";
import { formatWindow, timeAgo } from "../lib/format";
import { useAsync } from "../lib/hooks";
import { Link } from "../lib/router";

function Tile({ label, value, note, tone = "brand" }: { label: string; value: string | number; note?: string; tone?: "brand" | "saffron" | "leaf" }) {
  const bar = { brand: "bg-brand-700", saffron: "bg-saffron-400", leaf: "bg-leaf-600" }[tone];
  return (
    <div className="relative overflow-hidden rounded-2xl border border-line bg-white p-5">
      <span className={`absolute inset-y-0 left-0 w-1.5 ${bar}`} />
      <p className="text-sm font-semibold text-ink-soft">{label}</p>
      <p className="mt-1 font-display text-4xl font-bold tabular-nums">{value}</p>
      {note ? <p className="mt-1 text-xs text-ink-faint">{note}</p> : null}
    </div>
  );
}

export function Dashboard() {
  const { state } = useAuth();
  const me = state.status === "authed" ? state.me : null;
  const load = useAsync(async () => {
    const [profile, orders, incoming, analytics, slots] = await Promise.all([
      api.profile(), api.orders(), api.collaborations("partner"), api.analytics(), api.availability(),
    ]);
    return { profile: profile.profile, orders: orders.orders, incoming: incoming.collaborations, analytics: analytics.analytics, slots: slots.slots };
  }, []);

  if (load.loading && !load.data) return <LoadingBlock label="Loading your dashboard" />;
  if (load.error || !load.data) return <ErrorState error={load.error ?? "Could not load the dashboard"} onRetry={load.reload} />;
  const { profile, orders, incoming, analytics, slots } = load.data;

  const openOrders: OrderDto[] = orders.filter((o) => o.status === "open" || o.status === "matched");
  const pending: CollaborationDto[] = incoming.filter((c) => c.status === "pending");
  const missing: string[] = [];
  if (profile.skills.length === 0) missing.push("add your skills");
  if (slots.length === 0) missing.push("set your weekly hours");
  if (profile.capacityUnits === 0) missing.push("enter your capacity");
  const usedPct = profile.capacityUnits > 0 ? Math.round((profile.committedUnits / profile.capacityUnits) * 100) : 0;

  return (
    <div>
      <PageHeader
        title={`Hello, ${me?.ownerName.split(" ")[0] ?? "there"}`}
        subtitle="Here is where your kitchen and your collaborations stand."
        actions={<Link to="/app/orders/new" className="inline-flex h-10 items-center gap-2 rounded-lg bg-brand-700 px-4 text-sm font-semibold text-white hover:bg-brand-800"><Icon name="plus" className="h-4 w-4" />New excess order</Link>}
      />

      {missing.length > 0 ? (
        <div className="mb-6 flex flex-col gap-3 rounded-2xl border border-saffron-100 bg-saffron-50 p-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-saffron-700"><span className="font-bold">Finish your profile.</span> Other entrepreneurs can only find you once you {missing.join(", ")}.</p>
          <Link to="/app/profile" className="inline-flex h-9 shrink-0 items-center rounded-lg bg-saffron-400 px-4 text-sm font-semibold text-ink hover:bg-saffron-500">Go to profile</Link>
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-3">
        <Tile label="Free capacity" value={profile.availableCapacity} note={`${profile.committedUnits} of ${profile.capacityUnits} units committed (${usedPct}%)`} tone="leaf" />
        <Tile label="Active orders" value={openOrders.length} note="Open or matched with a partner" />
        <Tile label="Requests for you" value={pending.length} note={pending.length ? "Waiting for your answer" : "Nothing waiting"} tone="saffron" />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Panel title="Orders that need a partner" action={<Link to="/app/orders" className="text-sm font-semibold text-brand-700 hover:underline">All orders</Link>}>
          {openOrders.length === 0 ? (
            <EmptyState icon="orders" title="No active orders" action={<Link to="/app/orders/new" className="inline-flex h-10 items-center rounded-lg bg-brand-700 px-4 text-sm font-semibold text-white hover:bg-brand-800">Log an excess order</Link>}>
              When demand is higher than what you can make, log it here to find a partner.
            </EmptyState>
          ) : (
            <ul className="-my-2 divide-y divide-line">
              {openOrders.slice(0, 4).map((o) => (
                <li key={o.id}>
                  <Link to={`/app/orders/${o.id}`} className="flex items-center justify-between gap-3 py-3 hover:text-brand-700">
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold">{o.title}</span>
                      <span className="block truncate text-xs text-ink-soft">{o.excessUnits} units overflow · {formatWindow(o.windowStart, o.windowEnd)}</span>
                    </span>
                    <StatusBadge status={o.status} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="Requests waiting for you" action={<Link to="/app/collaborations" className="text-sm font-semibold text-brand-700 hover:underline">All collaborations</Link>}>
          {pending.length === 0 ? (
            <EmptyState icon="people" title="No requests right now">Requests from other entrepreneurs will appear here once your profile is complete.</EmptyState>
          ) : (
            <ul className="-my-2 divide-y divide-line">
              {pending.slice(0, 4).map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-3 py-3">
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold">{c.counterpart.businessName}</span>
                    <span className="block truncate text-xs text-ink-soft">{c.quantityUnits} units · {c.orderTitle}</span>
                  </span>
                  <Link to="/app/collaborations" className="shrink-0 text-sm font-semibold text-brand-700 hover:underline">Respond</Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <Panel title="Recent activity" className="mt-6">
        {analytics.recentActivity.length === 0 ? (
          <p className="text-sm text-ink-soft">No activity yet. Requests you send and receive will show up here.</p>
        ) : (
          <ul className="space-y-3">
            {analytics.recentActivity.map((a, i) => (
              <li key={i} className="flex items-center justify-between gap-3 text-sm">
                <span>{a.text}</span>
                <Badge>{timeAgo(a.at)}</Badge>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <p className="mt-6 text-center text-xs text-ink-faint">
        <Button variant="ghost" size="sm" onClick={load.reload}>Refresh</Button>
      </p>
    </div>
  );
}

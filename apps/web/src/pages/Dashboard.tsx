import { useState } from "react";
import type { CollaborationDto, OrderDto } from "@homecollab/shared";
import { Icon } from "../components/icons";
import { Badge, Button, DemoBadge, EmptyState, ErrorState, LoadingBlock, PageHeader, Panel, StatusBadge, useToast } from "../components/ui";
import { useAuth } from "../lib/auth";
import { api } from "../lib/api";
import { formatWindow, timeAgo } from "../lib/format";
import { useAsync } from "../lib/hooks";
import { Link } from "../lib/router";

function Tile({ label, value, note, tone = "brand" }: { label: string; value: string | number; note?: string; tone?: "brand" | "saffron" | "leaf" }) {
  const bar = { brand: "bg-brand-700", saffron: "bg-saffron-400", leaf: "bg-leaf-600" }[tone];
  return (
    <div className="relative overflow-hidden rounded-2xl border border-line bg-white p-4 shadow-xs transition-shadow hover:shadow-sm">
      <span className={`absolute inset-y-0 left-0 w-1.5 ${bar}`} />
      <p className="text-xs font-semibold uppercase tracking-wide text-ink-soft">{label}</p>
      <p className="mt-1 font-display text-3xl font-bold tabular-nums">{value}</p>
      {note ? <p className="mt-1 text-xs text-ink-faint">{note}</p> : null}
    </div>
  );
}

export function Dashboard() {
  const { state } = useAuth();
  const toast = useToast();
  const [resending, setResending] = useState(false);
  const me = state.status === "authed" ? state.me : null;
  const load = useAsync(async () => {
    const [profile, orders, allCollabs, analytics, slots] = await Promise.all([
      api.profile(), api.orders(), api.collaborations("all"), api.analytics(), api.availability(),
    ]);
    return {
      profile: profile.profile,
      orders: orders.orders,
      collabs: allCollabs.collaborations,
      analytics: analytics.analytics,
      slots: slots.slots,
    };
  }, []);

  if (load.loading && !load.data) return <LoadingBlock label="Loading your dashboard" />;
  if (load.error || !load.data) return <ErrorState error={load.error ?? "Could not load the dashboard"} onRetry={load.reload} />;
  const { profile, orders, collabs, analytics, slots } = load.data;

  const resendVerification = async () => {
    setResending(true);
    try {
      const res = await api.resendVerification();
      toast("success", res.message);
    } catch (err) {
      toast("error", err instanceof Error ? err.message : "Could not send verification link");
    } finally {
      setResending(false);
    }
  };

  // Deduplicate collaborations by id and classify mutually exclusive lists
  const uniqueCollabs = [...new Map(collabs.map((c) => [c.id, c])).values()];
  const ordersNeedingPartners: OrderDto[] = orders.filter((o) => o.status === "open" && o.remainingUnits > 0);
  const pendingIncoming: CollaborationDto[] = uniqueCollabs.filter((c) => c.role === "partner" && c.status === "pending");
  const pendingOutgoing: CollaborationDto[] = uniqueCollabs.filter((c) => c.role === "requester" && c.status === "pending");
  const activeCollabs: CollaborationDto[] = uniqueCollabs.filter((c) => c.status === "accepted" || c.status === "in_progress");
  const completedCollabs: CollaborationDto[] = uniqueCollabs.filter((c) => c.status === "completed");

  const missing: string[] = [];
  if (profile.skills.length === 0) missing.push("add your skills");
  if (slots.length === 0) missing.push("set your weekly hours");
  if (profile.capacityUnits === 0) missing.push("enter your capacity");
  const usedPct = profile.capacityUnits > 0 ? Math.round((profile.committedUnits / profile.capacityUnits) * 100) : 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Hello, ${me?.ownerName.split(" ")[0] ?? "there"}`}
        subtitle="Here is where your kitchen, available capacity, and collaborations stand."
        actions={<Link to="/app/orders/new" className="inline-flex h-10 items-center gap-2 rounded-lg bg-brand-700 px-4 text-sm font-semibold text-white transition-colors hover:bg-brand-800"><Icon name="plus" className="h-4 w-4" />New excess order</Link>}
      />

      {me && !me.emailVerified ? (
        <div className="flex flex-col gap-3 rounded-2xl border border-brand-100 bg-brand-50 p-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-brand-800"><span className="font-bold">Verify your email address.</span> Check your inbox or server verification link for <span className="font-semibold">{me.email}</span>.</p>
          <div className="flex shrink-0 items-center gap-2">
            <Button size="sm" variant="secondary" loading={resending} onClick={resendVerification}>Resend verification</Button>
            <Link to="/verify-email" className="text-sm font-semibold text-brand-700 hover:underline">Enter token</Link>
          </div>
        </div>
      ) : null}

      {missing.length > 0 ? (
        <div className="flex flex-col gap-3 rounded-2xl border border-saffron-100 bg-saffron-50 p-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-saffron-700"><span className="font-bold">Finish your profile.</span> Other entrepreneurs can only find you once you {missing.join(", ")}.</p>
          <Link to="/app/profile" className="inline-flex h-9 shrink-0 items-center rounded-lg bg-saffron-400 px-4 text-sm font-semibold text-ink hover:bg-saffron-500">Go to profile</Link>
        </div>
      ) : null}

      {/* 1. Overview statistics */}
      <section aria-label="Overview statistics" className="space-y-3">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Tile label="Available capacity" value={profile.availableCapacity} note={`Total ${profile.capacityUnits} − Committed ${profile.committedUnits} (${usedPct}% used)`} tone="leaf" />
          <Tile label="Committed capacity" value={profile.committedUnits} note="Units currently reserved on active collaborations" tone="brand" />
          <Tile label="Orders created" value={orders.length} note={`${ordersNeedingPartners.length} needing collaborator${ordersNeedingPartners.length === 1 ? "" : "s"}`} tone="brand" />
          <Tile label="Active collaborations" value={activeCollabs.length} note={`${completedCollabs.length} completed · ${pendingIncoming.length} incoming pending`} tone="saffron" />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-mist/70 px-4 py-2.5 text-xs text-ink-soft">
          <span>
            <strong>Capacity formula:</strong> Available capacity ({profile.availableCapacity}) = Total capacity ({profile.capacityUnits}) − Committed capacity ({profile.committedUnits}).
          </span>
          <div className="flex gap-4 font-semibold text-brand-700">
            <span>Incoming requests: {pendingIncoming.length}</span>
            <span>Outgoing requests: {pendingOutgoing.length}</span>
            <Link to="/app/profile" className="underline">Adjust capacity</Link>
          </div>
        </div>
      </section>

      {/* 2. Orders needing collaborators + 3. Active collaborations */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Orders needing collaborators" action={<Link to="/app/orders" className="text-sm font-semibold text-brand-700 hover:underline">All orders ({orders.length})</Link>}>
          {ordersNeedingPartners.length === 0 ? (
            <EmptyState icon="orders" title="No unallocated orders" action={<Link to="/app/orders/new" className="inline-flex h-10 items-center rounded-lg bg-brand-700 px-4 text-sm font-semibold text-white hover:bg-brand-800">Log an excess order</Link>}>
              Orders that still need extra units covered by a collaborator appear here. Fully allocated and completed orders are excluded.
            </EmptyState>
          ) : (
            <ul className="-my-2 divide-y divide-line">
              {ordersNeedingPartners.slice(0, 5).map((o) => (
                <li key={o.id}>
                  <Link to={`/app/orders/${o.id}`} className="flex items-center justify-between gap-3 py-3 transition-colors hover:text-brand-700">
                    <span className="min-w-0">
                      <span className="flex items-center gap-2">
                        <span className="truncate text-sm font-semibold">{o.title}</span>
                        {o.isSynthetic ? <DemoBadge /> : null}
                      </span>
                      <span className="block truncate text-xs text-ink-soft">
                        {o.remainingUnits} of {o.excessUnits} extra units needed · {formatWindow(o.windowStart, o.windowEnd)}
                      </span>
                    </span>
                    <StatusBadge status={o.status} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="Active collaborations" action={<Link to="/app/collaborations" className="text-sm font-semibold text-brand-700 hover:underline">Manage all</Link>}>
          {activeCollabs.length === 0 ? (
            <EmptyState icon="people" title="No active collaborations">Accepted or in-progress partner work for your own orders and partner commitments will show up here.</EmptyState>
          ) : (
            <ul className="-my-2 divide-y divide-line">
              {activeCollabs.slice(0, 5).map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-3 py-3">
                  <span className="min-w-0">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-semibold">{c.orderTitle}</span>
                      <Badge tone={c.role === "requester" ? "brand" : "leaf"}>{c.role === "requester" ? "Your order" : "You are partner"}</Badge>
                    </span>
                    <span className="block truncate text-xs text-ink-soft">
                      {c.counterpart.businessName} · {c.quantityUnits} units allocated
                    </span>
                  </span>
                  <div className="flex shrink-0 items-center gap-2">
                    <StatusBadge status={c.status} />
                    <Link to="/app/collaborations" className="text-xs font-semibold text-brand-700 hover:underline">Open</Link>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      {/* 4. Incoming collaboration requests + 5. Outgoing collaboration requests */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Incoming collaboration requests" action={<Link to="/app/collaborations" className="text-sm font-semibold text-brand-700 hover:underline">Review ({pendingIncoming.length})</Link>}>
          {pendingIncoming.length === 0 ? (
            <EmptyState icon="people" title="No incoming requests">Pending requests sent to you by other entrepreneurs will appear here.</EmptyState>
          ) : (
            <ul className="-my-2 divide-y divide-line">
              {pendingIncoming.slice(0, 4).map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-3 py-3">
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold">{c.counterpart.businessName}</span>
                    <span className="block truncate text-xs text-ink-soft">{c.quantityUnits} extra units requested · {c.orderTitle}</span>
                  </span>
                  <Link to="/app/collaborations" className="shrink-0 text-sm font-semibold text-brand-700 hover:underline">Respond</Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="Outgoing collaboration requests" action={<Link to="/app/collaborations" className="text-sm font-semibold text-brand-700 hover:underline">Track ({pendingOutgoing.length})</Link>}>
          {pendingOutgoing.length === 0 ? (
            <EmptyState icon="orders" title="No outgoing requests pending">Requests you have sent to collaborators that are waiting for a reply appear here.</EmptyState>
          ) : (
            <ul className="-my-2 divide-y divide-line">
              {pendingOutgoing.slice(0, 4).map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-3 py-3">
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold">{c.counterpart.businessName}</span>
                    <span className="block truncate text-xs text-ink-soft">{c.quantityUnits} units allocated · {c.orderTitle}</span>
                  </span>
                  <Link to={`/app/orders/${c.orderId}`} className="shrink-0 text-sm font-semibold text-brand-700 hover:underline">View order</Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      {/* 6. Recent completed collaborations + 7. Recent activity */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Recent completed collaborations" action={<Link to="/app/collaborations" className="text-sm font-semibold text-brand-700 hover:underline">All ({completedCollabs.length})</Link>}>
          {completedCollabs.length === 0 ? (
            <p className="text-sm text-ink-soft">No completed collaborations yet. Once deliveries are marked complete, you can review and rate partners.</p>
          ) : (
            <ul className="-my-2 divide-y divide-line">
              {completedCollabs.slice(0, 4).map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{c.orderTitle} · {c.counterpart.businessName}</span>
                    <span className="block text-xs text-ink-soft">{c.quantityUnits} units · {c.myRating ? `Rated ${c.myRating.stars}/5` : "Ready to rate"}</span>
                  </span>
                  <StatusBadge status={c.status} />
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="Recent activity" action={<Link to="/app/analytics" className="text-sm font-semibold text-brand-700 hover:underline">Analytics</Link>}>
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
      </div>

      <p className="text-center text-xs text-ink-faint">
        <Button variant="ghost" size="sm" onClick={load.reload}>Refresh dashboard</Button>
      </p>
    </div>
  );
}

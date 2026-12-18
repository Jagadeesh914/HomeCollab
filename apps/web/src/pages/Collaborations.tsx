import { useState } from "react";
import type { CollaborationDto } from "@homecollab/shared";
import { Icon } from "../components/icons";
import { Button, ConfirmButton, DemoBadge, EmptyState, ErrorState, LoadingBlock, PageHeader, StatusBadge, TextArea, cx, useToast } from "../components/ui";
import { Stars, StarPicker } from "../components/widgets";
import { ApiError, api } from "../lib/api";
import { formatDate, formatWindow, pct } from "../lib/format";
import { useAsync } from "../lib/hooks";
import { Link } from "../lib/router";

const LIFECYCLE_STEPS = ["Requested", "Accepted", "In Progress", "Completed", "Rated"] as const;

function LifecycleTimeline({ c }: { c: CollaborationDto }) {
  if (c.status === "rejected" || c.status === "cancelled") {
    return (
      <div className="mt-3 rounded-xl border border-line bg-mist/70 px-3 py-2 text-xs text-ink-soft">
        <span className="font-semibold text-ink">Status timeline:</span> Requested {formatDate(c.createdAt)} →{" "}
        <span className="font-semibold capitalize">{c.status}</span>
        {c.respondedAt ? ` (${formatDate(c.respondedAt)})` : ""}
      </div>
    );
  }
  const doneCount = c.myRating ? 5 : c.status === "completed" ? 4 : c.status === "in_progress" ? 3 : c.status === "accepted" ? 2 : 1;
  return (
    <ol aria-label="Collaboration progress" className="mt-3 grid grid-cols-5 gap-1.5 rounded-xl bg-mist/70 p-2.5">
      {LIFECYCLE_STEPS.map((label, idx) => {
        const done = idx < doneCount;
        const current = idx + 1 === doneCount && c.status !== "completed";
        return (
          <li key={label} className="flex flex-col items-center text-center">
            <span
              className={cx(
                "grid h-5 w-5 place-items-center rounded-full text-[10px] font-bold",
                done ? "bg-leaf-600 text-white" : current ? "bg-brand-700 text-white" : "bg-white text-ink-faint border border-line",
              )}
            >
              {done ? <Icon name="check" className="h-3 w-3" /> : idx + 1}
            </span>
            <span className={cx("mt-1 text-[10px] font-semibold leading-tight", done ? "text-ink" : "text-ink-faint")}>{label}</span>
          </li>
        );
      })}
    </ol>
  );
}

function RatingForm({ collab, onDone }: { collab: CollaborationDto; onDone: () => void }) {
  const toast = useToast();
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    try {
      await api.rate(collab.id, stars, comment);
      toast("success", "Thanks for your feedback");
      onDone();
    } catch (err) { toast("error", err instanceof ApiError ? err.message : "Could not save your rating"); } finally { setBusy(false); }
  };
  return (
    <div className="rounded-xl bg-mist p-4">
      <p className="mb-2 text-sm font-semibold">How was working with {collab.counterpart.businessName}?</p>
      <StarPicker value={stars} onChange={setStars} />
      <div className="mt-3"><TextArea label="Comment (optional)" rows={2} maxLength={500} value={comment} onChange={(e) => setComment(e.target.value)} /></div>
      <div className="mt-3"><Button onClick={submit} loading={busy} disabled={stars === 0}>Submit rating</Button></div>
    </div>
  );
}

function CollabCard({ c, onChanged }: { c: CollaborationDto; onChanged: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const act = async (action: "accept" | "reject" | "start" | "cancel" | "complete") => {
    setBusy(action);
    try {
      await api.collabAction(c.id, action);
      toast("success", {
        accept: "Request accepted. Your capacity is now reserved.",
        reject: "Request declined",
        start: "Work marked as in progress",
        cancel: "Cancelled",
        complete: "Marked as completed",
      }[action]);
      onChanged();
    } catch (err) { toast("error", err instanceof ApiError ? err.message : "That did not work. Please try again."); } finally { setBusy(null); }
  };
  const has = (a: string) => c.allowedActions.includes(a as never);
  const who = c.role === "requester" ? "Assigned partner (accepts / fulfills)" : "Requester (created order & confirms)";

  return (
    <li className="rounded-2xl border border-line bg-white p-5 shadow-xs transition-shadow hover:shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-ink-faint">{who}</p>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-lg font-bold">{c.counterpart.businessName}</h3>
            {c.counterpart.isSynthetic ? <DemoBadge /> : null}
          </div>
          <p className="mt-0.5 flex flex-wrap items-center gap-2 text-sm text-ink-soft">
            {c.counterpart.city}
            {c.counterpart.reliability.averageStars !== null ? <span className="inline-flex items-center gap-1"><Stars value={c.counterpart.reliability.averageStars} size="h-3.5 w-3.5" />({c.counterpart.reliability.ratingCount})</span> : <span>No ratings yet</span>}
          </p>
        </div>
        <StatusBadge status={c.status} />
      </div>

      <LifecycleTimeline c={c} />

      <dl className="mt-4 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
        <div><dt className="text-ink-faint">Order</dt><dd className="font-semibold">{c.role === "requester" ? <Link to={`/app/orders/${c.orderId}`} className="text-brand-700 hover:underline">{c.orderTitle}</Link> : c.orderTitle}</dd></div>
        <div><dt className="text-ink-faint">Order creator</dt><dd className="font-semibold">{c.orderCreatorName ?? (c.role === "requester" ? "You" : c.counterpart.businessName)}</dd></div>
        <div><dt className="text-ink-faint">Allocated vs total extra units</dt><dd className="font-semibold">{c.quantityUnits} units allocated ({c.orderExcessUnits ?? c.quantityUnits} extra needed)</dd></div>
        <div><dt className="text-ink-faint">When</dt><dd className="font-semibold">{formatWindow(c.windowStart, c.windowEnd)}</dd></div>
        <div><dt className="text-ink-faint">Skills</dt><dd className="font-semibold capitalize">{c.orderSkills.join(", ")}</dd></div>
        {c.matchScore !== null ? <div><dt className="text-ink-faint">At request time</dt><dd className="font-semibold">Rank #{c.matchRank}, score {pct(c.matchScore)}{c.distanceKm !== null ? `, ${c.distanceKm} km` : ""}</dd></div> : null}
        <div>
          <dt className="text-ink-faint">Timestamps</dt>
          <dd className="text-xs font-medium text-ink-soft">
            Requested {formatDate(c.createdAt)}
            {c.acceptedAt ? ` · Accepted ${formatDate(c.acceptedAt)}` : ""}
            {c.startedAt ? ` · Started ${formatDate(c.startedAt)}` : ""}
            {c.completedAt ? ` · Completed ${formatDate(c.completedAt)}` : ""}
          </dd>
        </div>
      </dl>
      {c.message ? <p className="mt-3 rounded-lg bg-mist px-3 py-2 text-sm text-ink-soft">"{c.message}"</p> : null}
      {c.status === "cancelled" && c.cancelledBy ? <p className="mt-3 text-sm text-ink-soft">Cancelled by {c.cancelledBy === "system" ? "the platform (the order was matched with someone else or cancelled)" : c.cancelledBy === c.role ? "you" : "the other party"}.</p> : null}

      {c.allowedActions.length > 0 && !has("rate") ? (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {has("accept") ? <Button size="sm" icon="check" loading={busy === "accept"} onClick={() => act("accept")}>Accept</Button> : null}
          {has("start") ? <Button size="sm" icon="clock" loading={busy === "start"} onClick={() => act("start")}>Start work</Button> : null}
          {has("reject") ? <ConfirmButton label="Decline" confirmLabel="Yes, decline" onConfirm={() => act("reject")} /> : null}
          {has("complete") ? <Button size="sm" icon="check" loading={busy === "complete"} onClick={() => act("complete")}>Mark as completed</Button> : null}
          {has("cancel") ? (
            <ConfirmButton
              label={(c.status === "accepted" || c.status === "in_progress") && c.role === "partner" ? "Withdraw" : "Cancel"}
              confirmLabel={(c.status === "accepted" || c.status === "in_progress") && c.role === "partner" ? "Yes, withdraw (affects your rating)" : "Yes, cancel"}
              onConfirm={() => act("cancel")}
            />
          ) : null}
        </div>
      ) : null}

      {c.status === "completed" ? (
        <div className="mt-4 space-y-3">
          {c.myRating ? <p className="flex items-center gap-2 text-sm"><span className="text-ink-faint">Your rating</span><Stars value={c.myRating.stars} />{c.myRating.comment ? <span className="text-ink-soft">"{c.myRating.comment}"</span> : null}</p> : has("rate") ? <RatingForm collab={c} onDone={onChanged} /> : null}
          {c.theirRating ? <p className="flex items-center gap-2 text-sm"><span className="text-ink-faint">They rated you</span><Stars value={c.theirRating.stars} />{c.theirRating.comment ? <span className="text-ink-soft">"{c.theirRating.comment}"</span> : null}</p> : null}
        </div>
      ) : null}
    </li>
  );
}

type StatusFilter = "all" | "pending" | "accepted" | "in_progress" | "completed" | "closed";

export function Collaborations() {
  const load = useAsync(async () => (await api.collaborations("all")).collaborations, []);
  const [tab, setTab] = useState<"partner" | "requester">("partner");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  if (load.loading && !load.data) return <LoadingBlock label="Loading collaborations" />;
  if (load.error || !load.data) return <ErrorState error={load.error ?? "Could not load collaborations"} onRetry={load.reload} />;

  const incoming = load.data.filter((c) => c.role === "partner");
  const outgoing = load.data.filter((c) => c.role === "requester");
  const baseList = tab === "partner" ? incoming : outgoing;
  const list = baseList.filter((c) => {
    if (statusFilter === "all") return true;
    if (statusFilter === "closed") return c.status === "rejected" || c.status === "cancelled";
    return c.status === statusFilter;
  });
  const waiting = incoming.filter((c) => c.status === "pending").length;

  return (
    <div>
      <PageHeader title="Collaborations" subtitle="Track incoming requests, outgoing allocations, progress stages, and ratings." />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" aria-label="Collaboration direction" className="inline-flex rounded-xl border border-line bg-white p-1">
          {([["partner", `Requests to me (${incoming.length})`], ["requester", `My requests (${outgoing.length})`]] as const).map(([key, label]) => (
            <button key={key} role="tab" aria-selected={tab === key} onClick={() => setTab(key)} className={cx("rounded-lg px-4 py-2 text-sm font-semibold transition-colors", tab === key ? "bg-brand-700 text-white" : "text-ink-soft hover:bg-mist")}>
              {label}{key === "partner" && waiting > 0 ? <span className="ml-2 rounded-full bg-saffron-400 px-1.5 text-xs text-ink">{waiting}</span> : null}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by status">
          {([
            ["all", "All"],
            ["pending", "Pending"],
            ["accepted", "Accepted"],
            ["in_progress", "In progress"],
            ["completed", "Completed"],
            ["closed", "Declined / cancelled"],
          ] as const).map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              onClick={() => setStatusFilter(k)}
              className={cx("rounded-full border px-3 py-1 text-xs font-semibold transition-colors", statusFilter === k ? "border-brand-700 bg-brand-50 text-brand-700" : "border-line bg-white text-ink-soft hover:bg-mist")}
            >
              {lbl}
            </button>
          ))}
        </div>
      </div>

      {list.length === 0 ? (
        <EmptyState icon="people" title={statusFilter !== "all" ? "No matching collaborations" : tab === "partner" ? "No requests received yet" : "You have not sent any requests"}
          action={statusFilter !== "all" ? <Button size="sm" variant="secondary" onClick={() => setStatusFilter("all")}>Show all statuses</Button> : tab === "requester" ? <Link to="/app/orders" className="inline-flex h-10 items-center rounded-lg bg-brand-700 px-4 text-sm font-semibold text-white hover:bg-brand-800">Go to orders</Link> : undefined}>
          {statusFilter !== "all" ? "Try clearing the status filter to see all records in this tab." : tab === "partner" ? "Complete your profile and keep your free capacity up to date so you appear in other entrepreneurs' recommendations." : "Open an order and choose a recommended collaborator to send your first request."}
        </EmptyState>
      ) : <ul className="space-y-4">{list.map((c) => <CollabCard key={c.id} c={c} onChanged={load.reload} />)}</ul>}
    </div>
  );
}

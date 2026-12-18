import { useEffect, useState, type ReactNode } from "react";
import type { CollaborationDto, FeasibilityReason, OrderDto, RecommendationDto, RecommendationRunDto, SplitAllocationDto, SplitPlanDto } from "@homecollab/shared";
import { Icon } from "../components/icons";
import { Badge, Button, ConfirmButton, DemoBadge, EmptyState, ErrorState, InlineAlert, LoadingBlock, PageHeader, Panel, StatusBadge, TextArea, useToast } from "../components/ui";
import { CapacityBar, ScoreBreakdown, Stars } from "../components/widgets";
import { ApiError, api } from "../lib/api";
import { formatWindow, pct } from "../lib/format";
import { useAsync } from "../lib/hooks";
import { Link, navigate } from "../lib/router";

const REASON_TEXT: Record<FeasibilityReason, string> = {
  CAPACITY: "did not have enough free capacity for the overflow",
  WORKLOAD: "were too busy",
  SKILLS: "did not have enough of the required skills",
  AVAILABILITY: "were not available for enough of the window",
  PREPARATION_TIME: "did not have enough free hours to prepare",
  LOCATION: "were farther than the maximum distance",
  SELF: "",
};

function Fact({ icon, children }: { icon: "pin" | "clock" | "star" | "shield"; children: ReactNode }) {
  return <span className="inline-flex items-center gap-1.5 text-sm text-ink-soft"><Icon name={icon} className="h-4 w-4 text-ink-faint" />{children}</span>;
}

function RecommendationCard({ rec, order, runId, onSent, defaultOpen }: { rec: RecommendationDto; order: OrderDto; runId: string; onSent: () => void; defaultOpen: boolean }) {
  const toast = useToast();
  const [open, setOpen] = useState(defaultOpen);
  const [composing, setComposing] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const canRequest = order.status === "open" && rec.requestStatus === null;

  const send = async () => {
    setBusy(true);
    try {
      await api.sendRequest(order.id, { partnerId: rec.entrepreneurId, runId, message });
      toast("success", `Request sent to ${rec.businessName}`);
      setComposing(false);
      onSent();
    } catch (err) {
      toast("error", err instanceof ApiError ? err.message : "Could not send the request");
    } finally { setBusy(false); }
  };

  return (
    <li className="rounded-2xl border border-line bg-white">
      <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 gap-4">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-brand-50 font-display text-lg font-bold text-brand-700" aria-label={`Rank ${rec.rank}`}>{rec.rank}</span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-lg font-bold">{rec.businessName}</h3>
              {rec.isSynthetic ? <DemoBadge /> : null}
              {rec.requestStatus ? <StatusBadge status={rec.requestStatus} /> : null}
            </div>
            <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1">
              <Fact icon="pin">{rec.city}, about {rec.distanceKm} km away</Fact>
              <Fact icon="clock">{rec.overlapHours} h free in the window</Fact>
              <Fact icon="shield">{rec.availableCapacity ?? "—"} free units capacity</Fact>
              <Fact icon="star">
                {rec.ratingCount > 0 ? `${rec.ratingCount} rating${rec.ratingCount > 1 ? "s" : ""}` : "No ratings yet"}
                {rec.completedCollaborations !== undefined ? ` · ${rec.completedCollaborations} done` : ""}
              </Fact>
            </div>
            {(rec.matchedSkills?.length || rec.missingSkills?.length) ? (
              <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-xs">
                {rec.matchedSkills?.map((s) => (
                  <span key={`m-${s}`} className="inline-flex items-center gap-1 rounded-full bg-leaf-50 px-2.5 py-0.5 font-semibold capitalize text-leaf-700">
                    <Icon name="check" className="h-3 w-3" />{s}
                  </span>
                ))}
                {rec.missingSkills?.map((s) => (
                  <span key={`x-${s}`} className="inline-flex items-center gap-1 rounded-full bg-mist px-2.5 py-0.5 font-medium capitalize text-ink-faint line-through">
                    {s}
                  </span>
                ))}
              </div>
            ) : null}
            {rec.explanation.flags.length > 0 ? <div className="mt-2 flex flex-wrap gap-1.5">{rec.explanation.flags.map((f) => <Badge key={f} tone="saffron">{f}</Badge>)}</div> : null}
          </div>
        </div>
        <div className="flex items-center justify-between gap-4 sm:flex-col sm:items-end">
          <div className="text-right">
            <p className="font-display text-4xl font-bold tabular-nums leading-none">{(rec.score * 100).toFixed(0)}<span className="text-base text-ink-faint">/100</span></p>
            <p className="mt-1 text-xs text-ink-faint" title="Deterministic weighted score across six factors, not a probability of outcome.">Weighted match score</p>
          </div>
          {canRequest ? <Button size="sm" onClick={() => setComposing((c) => !c)} icon="people">{composing ? "Close" : "Send request"}</Button> : null}
        </div>
      </div>

      {composing ? (
        <div className="border-t border-line bg-mist/60 p-5">
          <TextArea label={`Message to ${rec.businessName} (optional)`} rows={2} maxLength={500} value={message} onChange={(e) => setMessage(e.target.value)} hint={`They will be asked to take ${order.excessUnits} units for ${formatWindow(order.windowStart, order.windowEnd)}.`} />
          <div className="mt-3 flex gap-2">
            <Button onClick={send} loading={busy}>Send request</Button>
            <Button variant="ghost" onClick={() => setComposing(false)}>Cancel</Button>
          </div>
        </div>
      ) : null}

      <div className="border-t border-line">
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex w-full items-center justify-between px-5 py-3 text-sm font-semibold text-brand-700 hover:bg-brand-50/60">
          <span>Why this match?</span>
          <span className={`transition-transform ${open ? "rotate-90" : ""}`}><Icon name="arrow" className="h-4 w-4" /></span>
        </button>
        {open ? (
          <div className="space-y-4 px-5 pb-5">
            <p className="text-sm text-ink-soft">{rec.explanation.summary}</p>
            <ScoreBreakdown rec={rec} />
            <p className="text-[11px] text-ink-faint">
              Note: This weighted six-factor match score ranks eligible partners deterministically; it is not a probability of success.
            </p>
          </div>
        ) : null}
      </div>
    </li>
  );
}

function RunResults({ run, order, onSent }: { run: RecommendationRunDto; order: OrderDto; onSent: () => void }) {
  const d = run.diagnostics;
  if (run.status === "NO_SUITABLE_COLLABORATOR") {
    const reasons = (Object.entries(d.rejectedByReason) as Array<[FeasibilityReason, number]>).filter(([k, n]) => n > 0 && REASON_TEXT[k]);
    return (
      <EmptyState icon="search" title="No suitable collaborator available">
        {d.evaluated === 0 ? "Nobody is registered within your distance limit yet." : `We checked ${d.evaluated} nearby entrepreneur${d.evaluated > 1 ? "s" : ""} and none could take this order. Rather than force a poor match, we recommend nobody.`}
        {reasons.length > 0 ? (
          <span className="mt-3 block text-left">
            <span className="mb-1 block font-semibold text-ink">What ruled people out</span>
            <span className="block">{reasons.map(([k, n]) => <span key={k} className="block">· {n} {REASON_TEXT[k]}</span>)}</span>
            <span className="mt-1 block text-xs text-ink-faint">One person can fail more than one check.</span>
          </span>
        ) : null}
        <span className="mt-3 block text-xs">You could try a longer window, a larger distance, or fewer required skills (order settings can be changed by creating a new order).</span>
      </EmptyState>
    );
  }
  return (
    <div>
      <p className="mb-4 text-sm text-ink-soft">
        {d.feasible} of {d.evaluated} nearby entrepreneur{d.evaluated > 1 ? "s" : ""} could take this order. They are ranked by a weighted score of six factors. Matched in {run.durationMs.toFixed(1)} ms.
      </p>
      <ul className="space-y-4">
        {run.recommendations.map((r, i) => <RecommendationCard key={r.entrepreneurId} rec={r} order={order} runId={run.runId} onSent={onSent} defaultOpen={i === 0} />)}
      </ul>
    </div>
  );
}

function SplitPlanView({
  plan,
  order,
  onDispatched,
}: {
  plan: SplitPlanDto;
  order: OrderDto;
  onDispatched: () => void;
}) {
  const toast = useToast();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [openId, setOpenId] = useState<string | null>(plan.allocations[0]?.entrepreneurId ?? null);

  const sendAll = async () => {
    const actionable = plan.allocations.filter((a) => a.requestStatus === null);
    if (actionable.length === 0) return;
    setBusy(true);
    try {
      await api.allocateSplit(order.id, {
        runId: plan.runId,
        message,
        allocations: actionable.map((a) => ({ partnerId: a.entrepreneurId, quantityUnits: a.allocatedUnits })),
      });
      toast("success", `Sent ${actionable.length} split allocation request${actionable.length > 1 ? "s" : ""}`);
      onDispatched();
    } catch (err) {
      toast("error", err instanceof ApiError ? err.message : "Could not dispatch split allocations");
    } finally {
      setBusy(false);
    }
  };

  const actionableCount = plan.allocations.filter((a) => a.requestStatus === null).length;

  return (
    <div className="space-y-4">
      {plan.status === "PARTIAL_ALLOCATION" || plan.status === "NO_SUITABLE_COLLABORATOR" ? (
        <InlineAlert tone="warn">
          {plan.shortfallReason ?? "Eligible partners could not cover the entire remaining quantity."}
        </InlineAlert>
      ) : (
        <InlineAlert tone="success">
          Full allocation plan ready: {plan.allocatedUnits} units split across {plan.allocations.length} partner{plan.allocations.length > 1 ? "s" : ""}.
        </InlineAlert>
      )}
      <p className="text-sm text-ink-soft">
        Evaluated {plan.diagnostics.evaluated} candidate{plan.diagnostics.evaluated === 1 ? "" : "s"} ({plan.diagnostics.feasible} feasible, combined capacity {plan.totalEligibleCapacity} units). Matched in {plan.durationMs.toFixed(1)} ms.
      </p>
      {plan.allocations.length > 0 ? (
        <>
          <ul className="space-y-3">
            {plan.allocations.map((a: SplitAllocationDto) => {
              const expanded = openId === a.entrepreneurId;
              return (
                <li key={a.entrepreneurId} className="rounded-2xl border border-line bg-white">
                  <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex min-w-0 items-start gap-3">
                      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand-50 font-display text-base font-bold text-brand-700">{a.rank}</span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-bold">{a.businessName}</h3>
                          {a.isSynthetic ? <DemoBadge /> : null}
                          {a.requestStatus ? <StatusBadge status={a.requestStatus} /> : null}
                        </div>
                        <p className="mt-1 text-sm text-ink-soft">
                          {a.city}, {a.distanceKm} km away · {a.overlapHours} h free · {a.availableCapacity} free units
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-5 sm:text-right">
                      <div>
                        <p className="font-display text-2xl font-bold tabular-nums text-brand-700">{a.allocatedUnits}</p>
                        <p className="text-xs text-ink-faint">allocated units</p>
                      </div>
                      <div>
                        <p className="font-display text-2xl font-bold tabular-nums">{(a.score * 100).toFixed(0)}<span className="text-sm text-ink-faint">/100</span></p>
                        <p className="text-xs text-ink-faint">score</p>
                      </div>
                    </div>
                  </div>
                  <div className="border-t border-line">
                    <button type="button" onClick={() => setOpenId(expanded ? null : a.entrepreneurId)} className="flex w-full items-center justify-between px-4 py-2.5 text-xs font-semibold text-brand-700 hover:bg-brand-50/60">
                      <span>Why this allocation?</span>
                      <Icon name="arrow" className={`h-3.5 w-3.5 transition-transform ${expanded ? "rotate-90" : ""}`} />
                    </button>
                    {expanded ? (
                      <div className="space-y-3 px-4 pb-4">
                        <p className="text-xs text-ink-soft">{a.explanation.summary}</p>
                        <ScoreBreakdown rec={a} />
                      </div>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
          {order.status === "open" && actionableCount > 0 ? (
            <div className="rounded-2xl border border-line bg-mist/60 p-4">
              <TextArea label="Message to split partners (optional)" rows={2} maxLength={500} value={message} onChange={(e) => setMessage(e.target.value)} />
              <div className="mt-3">
                <Button onClick={sendAll} loading={busy} icon="people">Send {actionableCount} split allocation request{actionableCount > 1 ? "s" : ""}</Button>
              </div>
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

export function OrderDetail({ id }: { id: string }) {
  const toast = useToast();
  const load = useAsync(async () => {
    const [o, c] = await Promise.all([api.order(id), api.collaborations("requester")]);
    let run: RecommendationRunDto | null = null;
    try {
      run = (await api.latestRecommendations(id)).run;
    } catch (err) {
      if (!(err instanceof ApiError && err.status === 404)) throw err;
    }
    return { order: o.order, collabs: c.collaborations.filter((x) => x.orderId === id), run };
  }, [id]);
  const [run, setRun] = useState<RecommendationRunDto | null>(null);
  const [splitPlan, setSplitPlan] = useState<SplitPlanDto | null>(null);
  const [running, setRunning] = useState(false);
  const [planningSplit, setPlanningSplit] = useState(false);
  const [reassigning, setReassigning] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);
  useEffect(() => { if (load.data) setRun(load.data.run); }, [load.data]);

  if (load.loading && !load.data) return <LoadingBlock label="Loading order" />;
  if (load.error || !load.data) return <ErrorState error={load.error ?? "Could not load this order"} onRetry={load.reload} />;
  const { order, collabs } = load.data;

  const find = async () => {
    setRunning(true);
    setRunError(null);
    setSplitPlan(null);
    try {
      setRun((await api.runRecommendations(id)).run);
    } catch (err) {
      setRunError(err instanceof ApiError ? err.message : "Could not find collaborators. Please try again.");
    } finally { setRunning(false); }
  };
  const planMulti = async () => {
    setPlanningSplit(true);
    setRunError(null);
    try {
      setSplitPlan((await api.planSplit(id)).plan);
    } catch (err) {
      setRunError(err instanceof ApiError ? err.message : "Could not plan multi-partner split.");
    } finally { setPlanningSplit(false); }
  };
  const reassign = async () => {
    setReassigning(true);
    setRunError(null);
    try {
      const res = await api.reassignOrder(id);
      setSplitPlan(res.plan);
      if (res.created.length > 0) {
        toast("success", `Reassigned remaining units across ${res.created.length} partner${res.created.length > 1 ? "s" : ""}`);
      } else {
        toast("error", res.plan.shortfallReason ?? "No eligible partners available to reassign");
      }
      load.reload();
    } catch (err) {
      setRunError(err instanceof ApiError ? err.message : "Could not reassign remaining units.");
    } finally { setReassigning(false); }
  };
  const cancel = async () => {
    try { await api.cancelOrder(id); toast("success", "Order cancelled"); load.reload(); } catch (err) { toast("error", err instanceof Error ? err.message : "Could not cancel"); }
  };
  const activeList: CollaborationDto[] = collabs.filter((c) => c.status === "accepted" || c.status === "in_progress" || c.status === "completed");
  const hasRejectedOrWithdrawn = collabs.some((c) => c.status === "rejected" || (c.status === "cancelled" && c.cancelledBy === "partner"));
  const completionPct = order.excessUnits > 0 ? Math.round((order.completedUnits / order.excessUnits) * 100) : 0;

  return (
    <div className="space-y-6">
      <p className="text-sm"><Link to="/app/orders" className="font-semibold text-brand-700 hover:underline">All orders</Link></p>
      <PageHeader
        title={order.title}
        subtitle={<span className="flex flex-wrap items-center gap-2"><StatusBadge status={order.status} />{order.isSynthetic ? <DemoBadge /> : null}<span>{formatWindow(order.windowStart, order.windowEnd)}</span></span>}
        actions={order.status === "open" && order.allocatedUnits === 0 ? <ConfirmButton label="Cancel order" confirmLabel="Yes, cancel this order" onConfirm={cancel} /> : null}
      />

      <Panel>
        <div className="grid gap-6 md:grid-cols-[1.2fr_1fr]">
          <div>
            <CapacityBar demand={order.demandUnits} own={order.ownCapacityUnits} />
            <div className="mt-4 grid grid-cols-4 gap-2 rounded-xl bg-mist p-3 text-center text-xs">
              <div><p className="text-ink-faint">Extra needed</p><p className="font-display text-lg font-bold tabular-nums">{order.excessUnits}</p></div>
              <div><p className="text-ink-faint">Allocated</p><p className="font-display text-lg font-bold tabular-nums text-brand-700">{order.allocatedUnits}</p></div>
              <div><p className="text-ink-faint">Remaining</p><p className="font-display text-lg font-bold tabular-nums text-saffron-700">{order.remainingUnits}</p></div>
              <div><p className="text-ink-faint">Completed</p><p className="font-display text-lg font-bold tabular-nums text-leaf-700">{order.completedUnits} ({completionPct}%)</p></div>
            </div>
            {order.description ? <p className="mt-4 whitespace-pre-line text-sm text-ink-soft">{order.description}</p> : null}
          </div>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
            <div><dt className="text-ink-faint">Extra units needed</dt><dd className="font-bold">{order.excessUnits} units</dd></div>
            <div><dt className="text-ink-faint">Preparation</dt><dd className="font-bold">{order.preparationHours} h</dd></div>
            <div><dt className="text-ink-faint">Max distance</dt><dd className="font-bold">{order.maxDistanceKm} km</dd></div>
            <div><dt className="text-ink-faint">Pending requests</dt><dd className="font-bold">{order.pendingUnits} units</dd></div>
            <div className="col-span-2"><dt className="text-ink-faint">Required skills</dt><dd className="mt-1 flex flex-wrap gap-1.5">{order.skills.map((s) => <span key={s} className="rounded-full bg-mist px-2 py-0.5 text-xs font-semibold capitalize">{s}</span>)}</dd></div>
          </dl>
        </div>
      </Panel>

      {activeList.length > 0 ? (
        <InlineAlert tone="success">
          {order.status === "fulfilled"
            ? `All ${order.excessUnits} extra units completed across ${activeList.length} partner${activeList.length > 1 ? "s" : ""}. `
            : `${order.allocatedUnits} of ${order.excessUnits} extra units allocated across ${activeList.length} partner${activeList.length > 1 ? "s" : ""}${order.remainingUnits > 0 ? ` (${order.remainingUnits} remaining)` : ""}. `}
          <Link to="/app/collaborations" className="font-semibold underline">Go to collaborations</Link>
          {order.status === "fulfilled" ? " to leave ratings." : " to track progress."}
        </InlineAlert>
      ) : null}

      {order.status === "open" && order.remainingUnits > 0 ? (
        <section aria-labelledby="rec-h">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 id="rec-h" className="text-xl font-bold">Recommended collaborators</h2>
            <div className="flex flex-wrap gap-2">
              <Button onClick={find} loading={running} icon="search">{run ? "Find collaborators again" : "Find collaborators"}</Button>
              <Button variant="secondary" onClick={planMulti} loading={planningSplit} icon="people">Split across partners</Button>
              {hasRejectedOrWithdrawn ? (
                <Button variant="secondary" onClick={reassign} loading={reassigning}>Reassign remaining ({order.remainingUnits})</Button>
              ) : null}
            </div>
          </div>
          {runError ? <div className="mb-4"><InlineAlert tone="error">{runError}</InlineAlert></div> : null}
          {splitPlan ? (
            <SplitPlanView plan={splitPlan} order={order} onDispatched={() => { setSplitPlan(null); load.reload(); }} />
          ) : running && !run ? <LoadingBlock label="Filtering and ranking candidates" /> : run ? <RunResults run={run} order={order} onSent={load.reload} /> : (
            <EmptyState icon="search" title="No search yet" action={<div className="flex flex-wrap gap-2"><Button onClick={find} loading={running}>Find collaborators</Button><Button variant="secondary" onClick={planMulti} loading={planningSplit}>Split across partners</Button></div>}>
              We first remove anyone who cannot take the order, then rank the rest on six factors and show you why.
            </EmptyState>
          )}
        </section>
      ) : null}

      {collabs.length > 0 ? (
        <Panel title="Requests for this order" action={<Link to="/app/collaborations" className="text-sm font-semibold text-brand-700 hover:underline">Manage</Link>}>
          <ul className="-my-2 divide-y divide-line">
            {collabs.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{c.counterpart.businessName} · {c.quantityUnits} units</span>
                  {c.matchScore !== null ? <span className="text-xs text-ink-soft">Ranked #{c.matchRank} · score {pct(c.matchScore)}</span> : null}
                </span>
                <span className="flex items-center gap-2">
                  {c.counterpart.reliability.averageStars !== null ? <Stars value={c.counterpart.reliability.averageStars} size="h-3.5 w-3.5" /> : null}
                  <StatusBadge status={c.status} />
                </span>
              </li>
            ))}
          </ul>
        </Panel>
      ) : null}
      <p className="text-xs text-ink-faint"><button className="underline" onClick={() => navigate("/app/orders/new")}>Create another order</button></p>
    </div>
  );
}

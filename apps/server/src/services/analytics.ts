import type { AnalyticsDto } from "@homecollab/shared";
import type { Actor, ServiceDeps } from "./context";
import { iso, toReliabilityDto } from "./mappers";

const pct = (a: number, b: number) => (b === 0 ? null : Math.round((a / b) * 1000) / 10);

export class AnalyticsService {
  constructor(private readonly deps: ServiceDeps) {}

  /** Everything here is computed from real records; nothing is estimated. */
  async summary(actor: Actor): Promise<AnalyticsDto> {
    const { repo } = this.deps;
    const id = actor.entrepreneurId;
    const [orders, sent, received, ratings, aggs, avgMs] = await Promise.all([
      repo.listOrdersByRequester(id, 1000),
      repo.listRequestsForEntrepreneur(id, "requester"),
      repo.listRequestsForEntrepreneur(id, "partner"),
      repo.listRatingsReceived(id),
      repo.getReliabilityAggregates([id]),
      repo.averageRunDurationMs(id),
    ]);

    const activeStates = new Set(["accepted", "in_progress", "completed"]);
    const count = (xs: { status: string }[], s: string) => xs.filter((x) => x.status === s).length;
    const everAccepted = (xs: typeof sent) => xs.filter((r) => r.acceptedAt !== null);
    const sentAccepted = everAccepted(sent);
    const receivedAccepted = everAccepted(received);
    const distances = sentAccepted.map((r) => r.distanceKm).filter((d): d is number => d !== null);

    const distribution = { "1": 0, "2": 0, "3": 0, "4": 0, "5": 0 } as AnalyticsDto["ratingDistribution"];
    for (const r of ratings) distribution[String(r.stars) as keyof typeof distribution]++;

    const activity: Array<{ at: Date; text: string }> = [];
    for (const r of sent) {
      activity.push({ at: r.createdAt, text: `You sent a collaboration request (${r.quantityUnits} units)` });
      if (r.acceptedAt) activity.push({ at: r.acceptedAt, text: "A partner accepted your request" });
      if (r.startedAt) activity.push({ at: r.startedAt, text: "A partner started work on your order" });
      if (r.status === "rejected" && r.respondedAt) activity.push({ at: r.respondedAt, text: "A partner declined your request" });
      if (r.completedAt) activity.push({ at: r.completedAt, text: "You marked a collaboration as completed" });
    }
    for (const r of received) {
      activity.push({ at: r.createdAt, text: `You received a collaboration request (${r.quantityUnits} units)` });
      if (r.acceptedAt) activity.push({ at: r.acceptedAt, text: "You accepted a collaboration request" });
      if (r.startedAt) activity.push({ at: r.startedAt, text: "You marked a collaboration in progress" });
      if (r.status === "rejected" && r.respondedAt) activity.push({ at: r.respondedAt, text: "You declined a collaboration request" });
    }
    activity.sort((a, b) => b.at.getTime() - a.at.getTime());

    const completedSent = count(sent, "completed");
    void activeStates;

    return {
      orders: {
        total: orders.length,
        open: count(orders, "open"),
        matched: count(orders, "matched"),
        fulfilled: count(orders, "fulfilled"),
        cancelled: count(orders, "cancelled"),
      },
      requestsSent: {
        total: sent.length,
        pending: count(sent, "pending"),
        accepted: sentAccepted.length,
        inProgress: count(sent, "in_progress"),
        rejected: count(sent, "rejected"),
        cancelled: count(sent, "cancelled"),
        completed: completedSent,
      },
      requestsReceived: {
        total: received.length,
        pending: count(received, "pending"),
        accepted: receivedAccepted.length,
        inProgress: count(received, "in_progress"),
        rejected: count(received, "rejected"),
        completed: count(received, "completed"),
      },
      acceptanceRate: pct(sentAccepted.length, sent.length), // paper Eq. 14
      completionRate: pct(completedSent, sentAccepted.length),
      averageCollaborationDistanceKm: distances.length ? Math.round((distances.reduce((a, b) => a + b, 0) / distances.length) * 10) / 10 : null, // Eq. 15
      averageMatchingTimeMs: avgMs === null ? null : Math.round(avgMs * 100) / 100, // Eq. 16
      unitsOutsourced: sent.filter((r) => r.status === "completed").reduce((s, r) => s + r.quantityUnits, 0),
      unitsFulfilledAsPartner: received.filter((r) => r.status === "completed").reduce((s, r) => s + r.quantityUnits, 0),
      reliability: toReliabilityDto(aggs.get(id)),
      ratingDistribution: distribution,
      recentActivity: activity.slice(0, 8).map((a) => ({ at: iso(a.at), text: a.text })),
    };
  }
}

import { randomUUID } from "node:crypto";
import { performance } from "node:perf_hooks";
import { ENGINE_VERSION, matchCollaborators, type CollaborationRequirement } from "@homecollab/matching-engine";
import type { RecommendationRunDto, RequestStatus } from "@homecollab/shared";
import { boundingBox, toCandidateProfile } from "../domain/candidates";
import { conflict, notFound } from "../domain/errors";
import type { RunRecord, StoredRecommendation } from "../domain/types";
import type { Actor, ServiceDeps } from "./context";
import { round1, toRunDto } from "./mappers";
import type { OrderService } from "./orders";

export class RecommendationService {
  constructor(
    private readonly deps: ServiceDeps,
    private readonly orders: OrderService,
  ) {}

  /** Paper Algorithm 1 for one order: load candidates, run the matching engine, log and return the result. */
  async run(actor: Actor, orderId: string): Promise<RecommendationRunDto> {
    const { repo, clock } = this.deps;
    const now = clock();
    const order = await this.orders.getOwned(actor, orderId);
    if (order.status !== "open") throw conflict("Recommendations can only be generated for open orders");
    if (order.windowEnd.getTime() <= now.getTime()) throw conflict("The order's collaboration window has already ended");

    const bundles = await repo.listCandidateBundles({
      excludeId: actor.entrepreneurId,
      bbox: boundingBox(order.lat, order.lng, order.maxDistanceKm),
    });
    const ids = bundles.map((b) => b.entrepreneur.id);
    const [aggregates, completed] = await Promise.all([repo.getReliabilityAggregates(ids), repo.getCompletedCounts(ids)]);
    const candidates = bundles.map((b) => toCandidateProfile(b, order, aggregates.get(b.entrepreneur.id), completed.get(b.entrepreneur.id) ?? 0));
    const byId = new Map(bundles.map((b) => [b.entrepreneur.id, b]));

    const requirement: CollaborationRequirement = {
      requestId: order.id,
      requesterId: actor.entrepreneurId,
      demand: order.demandUnits,
      ownCapacity: order.ownCapacityUnits,
      requiredSkills: order.skills,
      location: { lat: order.lat, lng: order.lng },
      window: { start: order.windowStart.getTime(), end: order.windowEnd.getTime() },
      preparationHours: order.preparationHours,
      maxDistanceKm: order.maxDistanceKm,
    };

    const t0 = performance.now();
    const result = matchCollaborators(requirement, candidates);
    const durationMs = performance.now() - t0;

    const candidateById = new Map(candidates.map((c) => [c.id, c]));
    const recommendations: StoredRecommendation[] = result.ranked.map((r) => {
      const bundle = byId.get(r.candidateId)!;
      const cand = candidateById.get(r.candidateId)!;
      return {
        rank: r.rank,
        entrepreneurId: r.candidateId,
        businessName: bundle.entrepreneur.businessName,
        city: bundle.entrepreneur.city,
        isSynthetic: bundle.entrepreneur.isSynthetic,
        score: r.score,
        factors: { ...r.factors },
        contributions: { ...r.contributions },
        explanation: r.explanation,
        distanceKm: round1(r.metrics.distanceKm),
        overlapHours: round1(r.metrics.overlapHours),
        ratingCount: cand.ratingCount ?? 0,
        reliabilityScore: cand.reliability,
      };
    });

    const run: RunRecord = {
      id: randomUUID(),
      orderId: order.id,
      createdAt: now,
      engineVersion: ENGINE_VERSION,
      status: result.status,
      excessUnits: result.excessWorkload,
      evaluated: result.diagnostics.evaluated,
      feasible: result.diagnostics.feasible,
      durationMs,
      result: {
        engineVersion: ENGINE_VERSION,
        status: result.status,
        excessUnits: result.excessWorkload,
        diagnostics: { ...result.diagnostics, rejectedByReason: { ...result.diagnostics.rejectedByReason } },
        recommendations,
      },
    };
    await repo.createRun(run);
    return toRunDto(run, await this.requestStatuses(order.id));
  }

  async latest(actor: Actor, orderId: string): Promise<RecommendationRunDto> {
    const order = await this.orders.getOwned(actor, orderId);
    const run = await this.deps.repo.getLatestRun(order.id);
    if (!run) throw notFound("No recommendations have been generated for this order yet");
    return toRunDto(run, await this.requestStatuses(order.id));
  }

  private async requestStatuses(orderId: string): Promise<Map<string, RequestStatus>> {
    const requests = await this.deps.repo.listRequestsForOrder(orderId);
    const map = new Map<string, RequestStatus>();
    // Newest first; keep the most relevant (active) status per partner.
    for (const r of requests) {
      const existing = map.get(r.partnerId);
      if (!existing || r.status === "pending" || r.status === "accepted" || r.status === "completed") map.set(r.partnerId, r.status);
    }
    return map;
  }
}

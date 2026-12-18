import { randomUUID } from "node:crypto";
import { performance } from "node:perf_hooks";
import {
  ENGINE_VERSION,
  SPLIT_ENGINE_VERSION,
  matchCollaborators,
  planOrderSplit,
  type CollaborationRequirement,
} from "@homecollab/matching-engine";
import type { RecommendationRunDto, RequestStatus, SplitPlanDto } from "@homecollab/shared";
import { boundingBox, toCandidateProfile } from "../domain/candidates";
import { conflict, notFound } from "../domain/errors";
import type { OrderRecord, RunRecord, StoredRecommendation } from "../domain/types";
import type { Actor, ServiceDeps } from "./context";
import { round1, summarizeAllocations, toRunDto } from "./mappers";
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

    const { candidates, byId, candidateById, completedMap, requirement } = await this.prepareInputs(actor, order);

    const t0 = performance.now();
    const result = matchCollaborators(requirement, candidates);
    const durationMs = performance.now() - t0;

    const recommendations: StoredRecommendation[] = result.ranked.map((r) =>
      this.toStored(r, order, byId.get(r.candidateId)!, candidateById.get(r.candidateId)!, completedMap.get(r.candidateId) ?? 0),
    );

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

  /** Multi-partner allocation plan for the order's remaining unallocated units. */
  async planSplit(actor: Actor, orderId: string, opts: { excludeRejected?: boolean } = {}): Promise<SplitPlanDto> {
    const { repo, clock } = this.deps;
    const now = clock();
    const order = await this.orders.getOwned(actor, orderId);
    if (order.status !== "open") throw conflict("Split allocations can only be planned for open orders");
    if (order.windowEnd.getTime() <= now.getTime()) throw conflict("The order's collaboration window has already ended");

    const requests = await repo.listRequestsForOrder(order.id);
    const summary = summarizeAllocations(order.excessUnits, requests);
    if (summary.remainingUnits <= 0) {
      throw conflict("This order is already fully allocated");
    }

    const excludeSet = new Set<string>();
    for (const r of requests) {
      if (r.status === "pending" || r.status === "accepted" || r.status === "in_progress" || r.status === "completed") {
        excludeSet.add(r.partnerId);
      }
      if (opts.excludeRejected !== false && r.status === "rejected") excludeSet.add(r.partnerId);
    }

    const { candidates, byId, candidateById, completedMap, requirement } = await this.prepareInputs(actor, order);
    const t0 = performance.now();
    const result = planOrderSplit(requirement, candidates, {
      targetUnits: summary.remainingUnits,
      excludeCandidateIds: [...excludeSet],
    });
    const durationMs = performance.now() - t0;

    const recommendations: StoredRecommendation[] = result.allocations.map((a) =>
      this.toStored(a, order, byId.get(a.candidateId)!, candidateById.get(a.candidateId)!, completedMap.get(a.candidateId) ?? 0),
    );

    const runId = randomUUID();
    const run: RunRecord = {
      id: runId,
      orderId: order.id,
      createdAt: now,
      engineVersion: SPLIT_ENGINE_VERSION,
      status: result.status,
      excessUnits: result.targetUnits,
      evaluated: result.diagnostics.evaluated,
      feasible: result.diagnostics.feasible,
      durationMs,
      result: {
        engineVersion: SPLIT_ENGINE_VERSION,
        status: result.status,
        excessUnits: result.targetUnits,
        diagnostics: { ...result.diagnostics, rejectedByReason: { ...result.diagnostics.rejectedByReason } },
        recommendations,
      },
    };
    await repo.createRun(run);
    const statuses = await this.requestStatuses(order.id);

    return {
      runId,
      orderId: order.id,
      createdAt: now.toISOString(),
      engineVersion: SPLIT_ENGINE_VERSION,
      status: result.status,
      excessUnits: order.excessUnits,
      targetUnits: result.targetUnits,
      allocatedUnits: result.allocatedUnits,
      remainingUnits: result.remainingUnits,
      totalEligibleCapacity: result.totalEligibleCapacity,
      shortfallReason: result.shortfallReason,
      diagnostics: result.diagnostics,
      durationMs,
      allocations: result.allocations.map((a, idx) => {
        const rec = recommendations[idx]!;
        return {
          ...rec,
          allocatedUnits: a.allocatedUnits,
          availableCapacity: a.availableCapacity,
          factors: a.factors,
          contributions: a.contributions,
          explanation: a.explanation,
          requestStatus: statuses.get(a.candidateId) ?? null,
        };
      }),
    };
  }

  async latest(actor: Actor, orderId: string): Promise<RecommendationRunDto> {
    const order = await this.orders.getOwned(actor, orderId);
    const run = await this.deps.repo.getLatestRun(order.id);
    if (!run) throw notFound("No recommendations have been generated for this order yet");
    return toRunDto(run, await this.requestStatuses(order.id));
  }

  private async prepareInputs(actor: Actor, order: OrderRecord) {
    const { repo } = this.deps;
    const requester = await repo.getEntrepreneur(actor.entrepreneurId);
    const bundles = await repo.listCandidateBundles({
      excludeId: actor.entrepreneurId,
      bbox: boundingBox(order.lat, order.lng, order.maxDistanceKm),
      isSynthetic: requester?.isSynthetic,
    });
    const ids = bundles.map((b) => b.entrepreneur.id);
    const [aggregates, completed] = await Promise.all([repo.getReliabilityAggregates(ids), repo.getCompletedCounts(ids)]);
    const candidates = bundles.map((b) => toCandidateProfile(b, order, aggregates.get(b.entrepreneur.id), completed.get(b.entrepreneur.id) ?? 0));
    const byId = new Map(bundles.map((b) => [b.entrepreneur.id, b]));
    const candidateById = new Map(candidates.map((c) => [c.id, c]));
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
    return { candidates, byId, candidateById, completedMap: completed, requirement };
  }

  private toStored(
    item: {
      rank: number;
      candidateId: string;
      score: number;
      factors: Record<string, number>;
      contributions: Record<string, number>;
      explanation: unknown;
      metrics: { distanceKm: number; overlapHours: number };
    },
    order: OrderRecord,
    bundle: { entrepreneur: { businessName: string; city: string; isSynthetic: boolean; capacityUnits: number; committedUnits: number }; skills: string[] },
    cand: { ratingCount?: number; reliability: number; availableCapacity: number; experience: number },
    completedCollaborations: number,
  ): StoredRecommendation {
    const candidateSkills = new Set(bundle.skills.map((s) => s.toLowerCase()));
    const matchedSkills = order.skills.filter((s) => candidateSkills.has(s.toLowerCase()));
    const missingSkills = order.skills.filter((s) => !candidateSkills.has(s.toLowerCase()));
    return {
      rank: item.rank,
      entrepreneurId: item.candidateId,
      businessName: bundle.entrepreneur.businessName,
      city: bundle.entrepreneur.city,
      isSynthetic: bundle.entrepreneur.isSynthetic,
      score: item.score,
      factors: { ...item.factors },
      contributions: { ...item.contributions },
      explanation: item.explanation,
      distanceKm: round1(item.metrics.distanceKm),
      overlapHours: round1(item.metrics.overlapHours),
      ratingCount: cand.ratingCount ?? 0,
      reliabilityScore: cand.reliability,
      availableCapacity: cand.availableCapacity,
      matchedSkills,
      missingSkills,
      completedCollaborations,
      experienceScore: cand.experience,
    };
  }

  private async requestStatuses(orderId: string): Promise<Map<string, RequestStatus>> {
    const requests = await this.deps.repo.listRequestsForOrder(orderId);
    const map = new Map<string, RequestStatus>();
    // Newest first; keep the most relevant (active) status per partner.
    for (const r of requests) {
      const existing = map.get(r.partnerId);
      if (!existing || r.status === "pending" || r.status === "accepted" || r.status === "in_progress" || r.status === "completed") {
        map.set(r.partnerId, r.status);
      }
    }
    return map;
  }
}

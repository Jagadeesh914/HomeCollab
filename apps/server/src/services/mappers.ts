import type {
  CollaborationAction,
  OrderDto,
  RatingDto,
  RecommendationRunDto,
  RecommendationDto,
  ReliabilityDto,
  RequestStatus,
  Explanation,
  FactorScores,
  MatchStatus,
  FeasibilityReason,
} from "@homecollab/shared";
import { reliabilityOf } from "../domain/candidates";
import type { OrderRecord, RatingRecord, ReliabilityAggregate, RunRecord } from "../domain/types";

export const iso = (d: Date) => d.toISOString();
export const round1 = (n: number) => Math.round(n * 10) / 10;

export function toOrderDto(o: OrderRecord): OrderDto {
  return {
    id: o.id,
    title: o.title,
    description: o.description,
    demandUnits: o.demandUnits,
    ownCapacityUnits: o.ownCapacityUnits,
    excessUnits: o.excessUnits,
    windowStart: iso(o.windowStart),
    windowEnd: iso(o.windowEnd),
    preparationHours: o.preparationHours,
    maxDistanceKm: o.maxDistanceKm,
    skills: o.skills,
    status: o.status,
    createdAt: iso(o.createdAt),
    isSynthetic: o.isSynthetic,
  };
}

export function toReliabilityDto(agg: ReliabilityAggregate | undefined): ReliabilityDto {
  const count = agg?.count ?? 0;
  return {
    score: reliabilityOf(agg),
    ratingCount: count,
    averageStars: count > 0 ? Math.round(((agg?.sumStars ?? 0) / count) * 100) / 100 : null,
  };
}

export function toRatingDto(r: RatingRecord | undefined): RatingDto | null {
  return r ? { stars: r.stars, comment: r.comment, createdAt: iso(r.createdAt) } : null;
}

export function toRunDto(run: RunRecord, requestStatusByPartner: Map<string, RequestStatus>): RecommendationRunDto {
  const recommendations: RecommendationDto[] = run.result.recommendations.map((r) => ({
    rank: r.rank,
    entrepreneurId: r.entrepreneurId,
    businessName: r.businessName,
    city: r.city,
    isSynthetic: r.isSynthetic,
    score: r.score,
    factors: r.factors as FactorScores,
    contributions: r.contributions as FactorScores,
    explanation: r.explanation as Explanation,
    distanceKm: r.distanceKm,
    overlapHours: r.overlapHours,
    ratingCount: r.ratingCount,
    reliabilityScore: r.reliabilityScore,
    requestStatus: requestStatusByPartner.get(r.entrepreneurId) ?? null,
  }));
  return {
    runId: run.id,
    orderId: run.orderId,
    createdAt: iso(run.createdAt),
    engineVersion: run.engineVersion,
    status: run.status as MatchStatus,
    excessUnits: run.excessUnits,
    diagnostics: {
      evaluated: run.evaluated,
      feasible: run.feasible,
      rejectedByReason: run.result.diagnostics.rejectedByReason as Record<FeasibilityReason, number>,
    },
    durationMs: run.durationMs,
    recommendations,
  };
}

export function allowedActions(
  role: "requester" | "partner",
  status: RequestStatus,
  alreadyRated: boolean,
): CollaborationAction[] {
  if (status === "pending") return role === "partner" ? ["accept", "reject"] : ["cancel"];
  if (status === "accepted") return role === "requester" ? ["complete", "cancel"] : ["cancel"];
  if (status === "completed") return alreadyRated ? [] : ["rate"];
  return [];
}

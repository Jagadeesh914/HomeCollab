import {
  normalizeExperience,
  smoothedReliabilityFromSums,
  type CandidateProfile,
} from "@homecollab/matching-engine";
import { expandWeeklySlots } from "./availability";
import type { BoundingBox, CandidateBundle, OrderRecord, ReliabilityAggregate } from "./types";

export function freeCapacity(e: { capacityUnits: number; committedUnits: number }): number {
  return Math.max(0, e.capacityUnits - e.committedUnits);
}

export function workloadRatio(e: { capacityUnits: number; committedUnits: number }): number {
  return e.capacityUnits > 0 ? Math.min(1, e.committedUnits / e.capacityUnits) : 1;
}

export function reliabilityOf(agg: ReliabilityAggregate | undefined): number {
  return smoothedReliabilityFromSums(agg?.count ?? 0, agg?.sumStars ?? 0);
}

/** Turns stored data into the engine's CandidateProfile for one order. */
export function toCandidateProfile(
  bundle: CandidateBundle,
  order: Pick<OrderRecord, "windowStart" | "windowEnd">,
  aggregate: ReliabilityAggregate | undefined,
  completedCollaborations: number,
): CandidateProfile {
  const e = bundle.entrepreneur;
  return {
    id: e.id,
    name: e.businessName,
    skills: bundle.skills,
    availableCapacity: freeCapacity(e),
    workloadRatio: workloadRatio(e),
    availability: expandWeeklySlots(bundle.slots, e.utcOffsetMinutes, {
      start: order.windowStart.getTime(),
      end: order.windowEnd.getTime(),
    }),
    location: { lat: e.lat, lng: e.lng },
    reliability: reliabilityOf(aggregate),
    experience: normalizeExperience(e.declaredExperienceOrders + completedCollaborations),
    ratingCount: aggregate?.count ?? 0,
  };
}

/** Bounding box (degrees) that contains every point within `radiusKm` of the centre. */
export function boundingBox(lat: number, lng: number, radiusKm: number): BoundingBox {
  const dLat = radiusKm / 111.195;
  const cos = Math.max(0.01, Math.cos((lat * Math.PI) / 180));
  const dLng = radiusKm / (111.195 * cos);
  return { minLat: lat - dLat, maxLat: lat + dLat, minLng: lng - dLng, maxLng: lng + dLng };
}

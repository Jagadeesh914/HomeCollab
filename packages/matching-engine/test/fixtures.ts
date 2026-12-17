/**
 * SYNTHETIC TEST DATA. Invented for unit tests only: not real entrepreneurs and
 * not the data behind the presented paper's results.
 */
import type { CandidateProfile, CollaborationRequirement, GeoPoint } from "../src";

export const H = 3_600_000;
export const T0 = Date.UTC(2026, 11, 7, 8, 0, 0); // 2026-12-07 08:00 UTC
export const GUNTUR: GeoPoint = { lat: 16.3067, lng: 80.4365 };

/** Moves a point roughly `northKm` north and `eastKm` east (small distances only). */
export function offsetKm(p: GeoPoint, northKm: number, eastKm = 0): GeoPoint {
  const kmPerDegLat = 111.195;
  return {
    lat: p.lat + northKm / kmPerDegLat,
    lng: p.lng + eastKm / (kmPerDegLat * Math.cos((p.lat * Math.PI) / 180)),
  };
}

export const SKILLS = ["cake baking", "decoration", "eggless"];

export function makeRequirement(o: Partial<CollaborationRequirement> = {}): CollaborationRequirement {
  return {
    requestId: "req-1",
    requesterId: "requester",
    demand: 100,
    ownCapacity: 40, // E = 60
    requiredSkills: SKILLS,
    location: GUNTUR,
    window: { start: T0, end: T0 + 12 * H },
    preparationHours: 6,
    maxDistanceKm: 15,
    ...o,
  };
}

export function makeCandidate(id: string, o: Partial<CandidateProfile> = {}): CandidateProfile {
  return {
    id,
    skills: SKILLS,
    availableCapacity: 70,
    workloadRatio: 0.4,
    availability: [{ start: T0, end: T0 + 12 * H }],
    location: offsetKm(GUNTUR, 3),
    reliability: 0.8,
    experience: 0.5,
    ratingCount: 10,
    ...o,
  };
}

/** Deterministic permutations for order-independence tests. */
export function permutations<T>(items: T[], count: number): T[][] {
  const out: T[][] = [];
  let seed = 12345;
  for (let n = 0; n < count; n++) {
    const a = [...items];
    for (let i = a.length - 1; i > 0; i--) {
      seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
      const j = seed % (i + 1);
      [a[i], a[j]] = [a[j]!, a[i]!];
    }
    out.push(a);
  }
  return out;
}

import { ValidationError } from "./errors";
import { normalizeSkillSet } from "./factors";
import type { CandidateProfile, CollaborationRequirement, GeoPoint, TimeInterval } from "./types";

const finite = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
const geoOk = (g: GeoPoint) =>
  finite(g?.lat) && finite(g?.lng) && g.lat >= -90 && g.lat <= 90 && g.lng >= -180 && g.lng <= 180;
const intervalOk = (i: TimeInterval) => finite(i?.start) && finite(i?.end) && i.end > i.start;

export function validateRequirement(r: CollaborationRequirement): string[] {
  const issues: string[] = [];
  if (!r.requestId) issues.push("requirement.requestId is required");
  if (!r.requesterId) issues.push("requirement.requesterId is required");
  if (!finite(r.demand) || r.demand < 0) issues.push("requirement.demand must be a number >= 0");
  if (!finite(r.ownCapacity) || r.ownCapacity < 0) issues.push("requirement.ownCapacity must be a number >= 0");
  if (normalizeSkillSet(r.requiredSkills ?? []).size === 0) issues.push("requirement.requiredSkills must contain at least one skill");
  if (!geoOk(r.location)) issues.push("requirement.location must be a valid lat/lng");
  if (!intervalOk(r.window)) issues.push("requirement.window must have end > start");
  if (!finite(r.preparationHours) || r.preparationHours < 0) issues.push("requirement.preparationHours must be >= 0");
  if (r.maxDistanceKm !== undefined && (!finite(r.maxDistanceKm) || r.maxDistanceKm <= 0))
    issues.push("requirement.maxDistanceKm must be > 0");
  return issues;
}

export function validateCandidate(c: CandidateProfile): string[] {
  const issues: string[] = [];
  const p = `candidate[${c.id}]`;
  if (!c.id) issues.push("candidate.id is required");
  if (!finite(c.availableCapacity) || c.availableCapacity < 0) issues.push(`${p}.availableCapacity must be >= 0`);
  if (!finite(c.workloadRatio) || c.workloadRatio < 0 || c.workloadRatio > 1) issues.push(`${p}.workloadRatio must be in [0,1]`);
  if (!finite(c.reliability) || c.reliability < 0 || c.reliability > 1) issues.push(`${p}.reliability must be in [0,1]`);
  if (!finite(c.experience) || c.experience < 0 || c.experience > 1) issues.push(`${p}.experience must be in [0,1]`);
  if (!geoOk(c.location)) issues.push(`${p}.location must be a valid lat/lng`);
  if (!Array.isArray(c.availability) || c.availability.some((i) => !intervalOk(i)))
    issues.push(`${p}.availability intervals must have end > start`);
  return issues;
}

export function assertValid(requirement: CollaborationRequirement, candidates: readonly CandidateProfile[]): void {
  const issues = validateRequirement(requirement);
  const seen = new Set<string>();
  for (const c of candidates) {
    issues.push(...validateCandidate(c));
    if (seen.has(c.id)) issues.push(`duplicate candidate id: ${c.id}`);
    seen.add(c.id);
  }
  if (issues.length) throw new ValidationError(issues);
}

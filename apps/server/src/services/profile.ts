import type { AvailabilitySlotDto, ProfileDto } from "@homecollab/shared";
import { freeCapacity, workloadRatio } from "../domain/candidates";
import { badRequest, notFound } from "../domain/errors";
import type { EntrepreneurPatch } from "../domain/repo";
import type { Actor, ServiceDeps } from "./context";
import { toReliabilityDto } from "./mappers";

export interface ProfilePatch {
  businessName?: string;
  ownerName?: string;
  bio?: string;
  city?: string;
  lat?: number;
  lng?: number;
  utcOffsetMinutes?: number;
  capacityUnits?: number;
  committedUnits?: number;
  openToCollab?: boolean;
  declaredExperienceOrders?: number;
}

export function normalizeSkillName(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

export class ProfileService {
  constructor(private readonly deps: ServiceDeps) {}

  async get(actor: Actor): Promise<ProfileDto> {
    const { repo } = this.deps;
    const e = await repo.getEntrepreneur(actor.entrepreneurId);
    const user = await repo.getUserById(actor.userId);
    if (!e || !user) throw notFound("Profile not found");
    const [skills, aggs, completed] = await Promise.all([
      repo.getSkills(e.id),
      repo.getReliabilityAggregates([e.id]),
      repo.getCompletedCounts([e.id]),
    ]);
    return {
      id: e.id,
      email: user.email,
      businessName: e.businessName,
      ownerName: e.ownerName,
      bio: e.bio,
      city: e.city,
      lat: e.lat,
      lng: e.lng,
      utcOffsetMinutes: e.utcOffsetMinutes,
      capacityUnits: e.capacityUnits,
      committedUnits: e.committedUnits,
      availableCapacity: freeCapacity(e),
      workloadRatio: workloadRatio(e),
      openToCollab: e.openToCollab,
      declaredExperienceOrders: e.declaredExperienceOrders,
      completedCollaborations: completed.get(e.id) ?? 0,
      skills,
      reliability: toReliabilityDto(aggs.get(e.id)),
      isSynthetic: e.isSynthetic,
    };
  }

  async update(actor: Actor, patch: ProfilePatch): Promise<ProfileDto> {
    const { repo, clock } = this.deps;
    const current = await repo.getEntrepreneur(actor.entrepreneurId);
    if (!current) throw notFound("Profile not found");
    const capacity = patch.capacityUnits ?? current.capacityUnits;
    const committed = patch.committedUnits ?? current.committedUnits;
    if (committed > capacity) {
      throw badRequest("Committed units cannot exceed your production capacity", [
        { path: "committedUnits", message: "Must be less than or equal to capacity" },
      ]);
    }
    const clean: EntrepreneurPatch = {};
    for (const [k, v] of Object.entries(patch)) if (v !== undefined) (clean as Record<string, unknown>)[k] = v;
    await repo.updateEntrepreneur(actor.entrepreneurId, clean, clock());
    return this.get(actor);
  }

  async setSkills(actor: Actor, names: string[]): Promise<string[]> {
    const unique = [...new Set(names.map(normalizeSkillName).filter((n) => n.length > 0))];
    if (unique.length > 20) throw badRequest("You can list at most 20 skills");
    await this.deps.repo.setSkills(actor.entrepreneurId, unique);
    return this.deps.repo.getSkills(actor.entrepreneurId);
  }

  async skillCatalog(): Promise<string[]> {
    return this.deps.repo.listSkillCatalog();
  }

  async getAvailability(actor: Actor): Promise<AvailabilitySlotDto[]> {
    const slots = await this.deps.repo.getSlots(actor.entrepreneurId);
    return slots.sort((a, b) => a.weekday - b.weekday || a.startMinute - b.startMinute);
  }

  async setAvailability(actor: Actor, slots: AvailabilitySlotDto[]): Promise<AvailabilitySlotDto[]> {
    const sorted = [...slots].sort((a, b) => a.weekday - b.weekday || a.startMinute - b.startMinute);
    for (let i = 1; i < sorted.length; i++) {
      const prev = sorted[i - 1]!;
      const cur = sorted[i]!;
      if (prev.weekday === cur.weekday && cur.startMinute < prev.endMinute) {
        throw badRequest("Availability slots on the same day cannot overlap");
      }
    }
    await this.deps.repo.replaceSlots(actor.entrepreneurId, sorted);
    return sorted;
  }
}

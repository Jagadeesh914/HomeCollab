import { createMailer, type EmailMessage } from "../src/auth/mailer";
import { MemoryRepo } from "../src/domain/memoryRepo";
import { createServices, type Actor, type Services } from "../src/services";

export const NOW = new Date("2026-12-04T10:00:00Z"); // a Friday
/** Next Tuesday 09:00-19:00 IST (03:30-13:30 UTC). */
export const WINDOW = { start: new Date("2026-12-08T03:30:00Z"), end: new Date("2026-12-08T13:30:00Z") };
export const SKILLS = ["cake baking", "decoration", "eggless baking"];
export const GUNTUR = { lat: 16.3067, lng: 80.4365 };

export interface Harness {
  repo: MemoryRepo;
  services: Services;
  outbox: EmailMessage[];
  setNow(d: Date): void;
  now(): Date;
}

export function createHarness(): Harness {
  const repo = new MemoryRepo();
  const outbox: EmailMessage[] = [];
  let current = NOW;
  const services = createServices({
    repo,
    clock: () => current,
    jwtSecret: "test-secret-test-secret-test-secret-123",
    tokenTtlSeconds: 3600,
    mailer: createMailer({ nodeEnv: "test", log: () => {}, devOutbox: outbox }),
    appUrl: "http://localhost:5173",
  });
  return { repo, services, outbox, setNow: (d) => (current = d), now: () => current };
}

export interface MakeUserOptions {
  capacity?: number;
  committed?: number;
  lat?: number;
  lng?: number;
  skills?: string[];
  /** Weekly slots; default Tuesday 08:00-20:00. Pass [] for none. */
  slots?: Array<{ weekday: number; startMinute: number; endMinute: number }>;
  declaredExperience?: number;
}

let counter = 0;

/** Registers a user and fills in capacity, skills and availability. Returns the actor. */
export async function makeUser(h: Harness, name: string, o: MakeUserOptions = {}): Promise<Actor & { email: string }> {
  counter++;
  const email = `${name.toLowerCase().replace(/\W+/g, ".")}.${counter}@test.example`;
  const { me } = await h.services.auth.register({
    email,
    password: "Password123",
    businessName: `${name} Kitchen`,
    ownerName: name,
    city: "Guntur",
    lat: o.lat ?? GUNTUR.lat,
    lng: o.lng ?? GUNTUR.lng,
    capacityUnits: o.capacity ?? 100,
  });
  const actor = { userId: me.userId, entrepreneurId: me.entrepreneurId };
  await h.services.profile.update(actor, {
    committedUnits: o.committed ?? 0,
    declaredExperienceOrders: o.declaredExperience ?? 0,
  });
  await h.services.profile.setSkills(actor, o.skills ?? SKILLS);
  await h.services.profile.setAvailability(actor, o.slots ?? [{ weekday: 1, startMinute: 480, endMinute: 1200 }]);
  return { ...actor, email };
}

export function orderInput(o: Partial<Parameters<Services["orders"]["create"]>[1]> = {}) {
  return {
    title: "Wedding cakes",
    description: "100 cakes for a wedding",
    demandUnits: 100,
    ownCapacityUnits: 40,
    windowStart: WINDOW.start,
    windowEnd: WINDOW.end,
    preparationHours: 6,
    maxDistanceKm: 15,
    skills: SKILLS,
    ...o,
  };
}

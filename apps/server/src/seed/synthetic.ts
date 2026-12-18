/**
 * SYNTHETIC DEMO DATA. Every entrepreneur, order and rating created here is fictional and generated
 * for testing and demonstration. Nothing here comes from the research paper's data or from real people.
 * All rows are flagged is_synthetic = true and use the reserved .test e-mail domain.
 */
import { randomUUID } from "node:crypto";
import { mulberry32 } from "@homecollab/matching-engine";
import { CITY_PRESETS } from "@homecollab/shared";
import { hashPassword } from "../auth/password";
import { localWeekday } from "../domain/availability";
import type { Repo } from "../domain/repo";
import type { EntrepreneurRecord, OrderRecord, RatingRecord, RequestRecord, SlotRecord, UserRecord } from "../domain/types";

export const DEMO_EMAIL_DOMAIN = "demo.homecollab.test";
export const DEMO_PASSWORD = "Demo@12345";
export const DEMO_ACCOUNTS = {
  requester: `demo.requester@${DEMO_EMAIL_DOMAIN}`,
  partner: `demo.partner@${DEMO_EMAIL_DOMAIN}`,
  partner2: `demo.partner2@${DEMO_EMAIL_DOMAIN}`,
} as const;

const CAKE_SKILLS = ["cake baking", "decoration", "eggless baking"];
const OTHER_SKILLS = ["cookies", "sweets", "savouries", "tiffin meals", "catering", "pickles", "chocolates"];
const FIRST = ["Asha", "Bhavana", "Chandana", "Deepthi", "Eswari", "Farida", "Gayatri", "Harini", "Indira", "Jyothi", "Kavya", "Lavanya", "Madhavi", "Nirmala", "Padma", "Radhika", "Sailaja", "Tulasi", "Usha", "Vasundhara", "Yamini", "Anitha", "Bindu", "Charitha", "Divya", "Esha", "Geetha", "Hema", "Isha", "Kiranmayi"];
const SUFFIX = ["Home Bakes", "Cake Studio", "Sweet Corner", "Kitchen", "Bakehouse", "Treats", "Tiffins", "Cakery"];
const BIO = "SYNTHETIC DEMO PROFILE: a fictional business generated for testing.";
const DAY_MS = 86_400_000;

const everyDay = (from: number, to: number, days: number[]): SlotRecord[] => days.map((weekday) => ({ weekday, startMinute: from, endMinute: to }));
const PATTERNS: Array<() => SlotRecord[]> = [
  () => everyDay(480, 1200, [0, 1, 2, 3, 4, 5]), // Mon-Sat 08:00-20:00
  () => everyDay(540, 1080, [0, 1, 2, 3, 4]), // Mon-Fri 09:00-18:00
  () => everyDay(1020, 1320, [0, 1, 2, 3, 4, 5]), // evenings 17:00-22:00
  () => everyDay(480, 1200, [5, 6]), // weekends only
  () => everyDay(600, 960, [0, 2, 4]), // Mon/Wed/Fri 10:00-16:00
];

/** Next local `weekday` (Monday = 0) strictly after today, 09:00-19:00 at the given UTC offset. */
export function nextWindow(now: Date, weekday = 1, utcOffsetMinutes = 330): { start: Date; end: Date } {
  const today = Math.floor((now.getTime() + utcOffsetMinutes * 60_000) / DAY_MS);
  let d = today + 1;
  while (localWeekday(d * DAY_MS - utcOffsetMinutes * 60_000 + 12 * 3_600_000, utcOffsetMinutes) !== weekday) d++;
  const start = d * DAY_MS - utcOffsetMinutes * 60_000 + 9 * 3_600_000;
  return { start: new Date(start), end: new Date(start + 10 * 3_600_000) };
}

export interface SeedOptions {
  now: Date;
  seed?: number;
  /** Number of generated (non-demo-account) entrepreneurs. */
  count?: number;
}

export interface SeedSummary {
  entrepreneurs: number;
  demoOrders: number;
  completedCollaborations: number;
  ratings: number;
  demoAccounts: typeof DEMO_ACCOUNTS;
  demoPassword: string;
}

export async function seedSyntheticData(repo: Repo, opts: SeedOptions): Promise<SeedSummary> {
  const { now } = opts;
  const rng = mulberry32(opts.seed ?? 2026);
  const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(rng() * xs.length)]!;
  const int = (lo: number, hi: number) => lo + Math.floor(rng() * (hi - lo + 1));

  await repo.deleteUsersByEmailSuffix(`@${DEMO_EMAIL_DOMAIN}`);
  const passwordHash = await hashPassword(DEMO_PASSWORD); // one shared demo password for all synthetic accounts
  const guntur = CITY_PRESETS[0];

  const people: Array<{ e: EntrepreneurRecord; skills: string[]; slots: SlotRecord[] }> = [];
  const add = async (email: string, e: Omit<EntrepreneurRecord, "id" | "userId" | "createdAt" | "updatedAt" | "isSynthetic" | "bio" | "utcOffsetMinutes" | "openToCollab"> & { openToCollab?: boolean }, skills: string[], slots: SlotRecord[]) => {
    const user: UserRecord = { id: randomUUID(), email, passwordHash, emailVerifiedAt: now, sessionVersion: 1, createdAt: now };
    const rec: EntrepreneurRecord = { id: randomUUID(), userId: user.id, bio: BIO, utcOffsetMinutes: 330, openToCollab: true, isSynthetic: true, createdAt: now, updatedAt: now, ...e };
    await repo.createUserWithProfile(user, rec);
    await repo.setSkills(rec.id, skills);
    await repo.replaceSlots(rec.id, slots);
    people.push({ e: rec, skills, slots });
    return rec;
  };

  // ----- demo accounts (fixed, predictable walkthrough) -----
  const requester = await add(DEMO_ACCOUNTS.requester, {
    businessName: "Meera's Cake Studio", ownerName: "Meera (demo)", city: "Guntur", lat: guntur.lat, lng: guntur.lng,
    capacityUnits: 40, committedUnits: 0, declaredExperienceOrders: 25,
  }, CAKE_SKILLS, everyDay(480, 1200, [0, 1, 2, 3, 4, 5]));
  const partner = await add(DEMO_ACCOUNTS.partner, {
    businessName: "Lakshmi's Home Kitchen", ownerName: "Lakshmi (demo)", city: "Guntur", lat: guntur.lat + 0.022, lng: guntur.lng + 0.01,
    capacityUnits: 120, committedUnits: 20, declaredExperienceOrders: 30,
  }, CAKE_SKILLS, everyDay(480, 1200, [0, 1, 2, 3, 4, 5, 6]));
  const partner2 = await add(DEMO_ACCOUNTS.partner2, {
    businessName: "Bhavana's Bakehouse", ownerName: "Bhavana (demo)", city: "Guntur", lat: guntur.lat - 0.05, lng: guntur.lng + 0.02,
    capacityUnits: 90, committedUnits: 30, declaredExperienceOrders: 12,
  }, CAKE_SKILLS, everyDay(540, 1080, [0, 1, 2, 3, 4, 5]));

  // ----- generated entrepreneurs -----
  const count = opts.count ?? 33;
  for (let i = 0; i < count; i++) {
    const city = rng() < 0.4 ? CITY_PRESETS[0] : pick(CITY_PRESETS);
    const cake = rng() < 0.55;
    const skills = cake
      ? [...CAKE_SKILLS.filter(() => rng() < 0.85), ...(rng() < 0.3 ? [pick(OTHER_SKILLS)] : [])]
      : [...new Set([pick(OTHER_SKILLS), pick(OTHER_SKILLS), ...(rng() < 0.2 ? [pick(CAKE_SKILLS)] : [])])];
    const capacity = int(20, 150);
    await add(`synthetic.${String(i + 1).padStart(2, "0")}@${DEMO_EMAIL_DOMAIN}`, {
      businessName: `${pick(FIRST)}'s ${pick(SUFFIX)}`, ownerName: `${pick(FIRST)} (synthetic)`, city: city.name,
      lat: city.lat + (rng() - 0.5) * 0.06, lng: city.lng + (rng() - 0.5) * 0.06,
      capacityUnits: capacity, committedUnits: Math.round(capacity * rng() * 0.75), declaredExperienceOrders: int(0, 60),
      openToCollab: rng() < 0.95,
    }, skills.length ? skills : [pick(OTHER_SKILLS)], pick(PATTERNS)());
  }

  // ----- synthetic history: completed collaborations with ratings -----
  let collaborations = 0;
  let ratings = 0;
  const makeHistory = async (requesterId: string, partnerId: string, starsFor: () => number, partnerRates: boolean) => {
    const start = new Date(now.getTime() - int(10, 150) * DAY_MS);
    const qty = int(10, 80);
    const order: OrderRecord = {
      id: randomUUID(), requesterId, title: "Past order (synthetic history)", description: "SYNTHETIC history record.",
      demandUnits: qty + 30, ownCapacityUnits: 30, excessUnits: qty, windowStart: start, windowEnd: new Date(start.getTime() + 10 * 3_600_000),
      preparationHours: 6, maxDistanceKm: 15, lat: guntur.lat, lng: guntur.lng, status: "fulfilled", skills: CAKE_SKILLS.slice(0, 1),
      isSynthetic: true, createdAt: new Date(start.getTime() - DAY_MS), updatedAt: start,
    };
    await repo.createOrder(order);
    const done = new Date(start.getTime() + 12 * 3_600_000);
    const request: RequestRecord = {
      id: randomUUID(), orderId: order.id, requesterId, partnerId, runId: null, quantityUnits: qty, message: "", status: "completed",
      matchScore: null, matchRank: null, distanceKm: Math.round((1 + rng() * 10) * 10) / 10, cancelledBy: null,
      createdAt: order.createdAt, respondedAt: start, acceptedAt: start, startedAt: start, completedAt: done, updatedAt: done,
    };
    await repo.createRequest(request);
    collaborations++;
    const rate = async (raterId: string, rateeId: string) => {
      const r: RatingRecord = { id: randomUUID(), requestId: request.id, raterId, rateeId, stars: starsFor(), comment: "", createdAt: done };
      await repo.createRating(r);
      ratings++;
    };
    await rate(requesterId, partnerId);
    if (partnerRates) await rate(partnerId, requesterId);
  };
  const skew = (centre: number) => () => Math.max(1, Math.min(5, Math.round(centre + (rng() - 0.5) * 2.2)));
  const others = people.filter((p) => ![requester.id, partner.id, partner2.id].includes(p.e.id));
  for (let i = 0; i < 9; i++) await makeHistory(pick(others).e.id, partner.id, skew(4.7), rng() < 0.7);
  for (let i = 0; i < 4; i++) await makeHistory(pick(others).e.id, partner2.id, skew(4.2), rng() < 0.7);
  for (let i = 0; i < 40; i++) {
    const a = pick(others);
    let b = pick(others);
    while (b.e.id === a.e.id) b = pick(others);
    await makeHistory(a.e.id, b.e.id, skew(4.1), rng() < 0.6);
  }

  // ----- demo orders for the demo requester -----
  const w = nextWindow(now);
  const base = { requesterId: requester.id, windowStart: w.start, windowEnd: w.end, lat: requester.lat, lng: requester.lng, status: "open" as const, isSynthetic: true, createdAt: now, updatedAt: now };
  const orders: OrderRecord[] = [
    { ...base, id: randomUUID(), title: "Wedding cakes (100 cakes)", description: "SYNTHETIC scenario: demand exceeds capacity; several nearby bakers qualify.", demandUnits: 100, ownCapacityUnits: 40, excessUnits: 60, preparationHours: 6, maxDistanceKm: 15, skills: CAKE_SKILLS },
    { ...base, id: randomUUID(), title: "Festival sweets rush (extreme demand)", description: "SYNTHETIC scenario: far too large for anyone, so the platform reports no suitable collaborator.", demandUnits: 600, ownCapacityUnits: 40, excessUnits: 560, preparationHours: 8, maxDistanceKm: 15, skills: ["sweets"] },
    { ...base, id: randomUUID(), title: "Birthday cupcakes (small overflow)", description: "SYNTHETIC scenario: small excess, many candidates qualify.", demandUnits: 50, ownCapacityUnits: 40, excessUnits: 10, preparationHours: 4, maxDistanceKm: 15, skills: ["cake baking"] },
  ];
  for (const o of orders) await repo.createOrder(o);

  return { entrepreneurs: people.length, demoOrders: orders.length, completedCollaborations: collaborations, ratings, demoAccounts: DEMO_ACCOUNTS, demoPassword: DEMO_PASSWORD };
}

/**
 * PostgreSQL implementation of the Repo port, using Drizzle ORM.
 * NOTE: written against the Drizzle 0.36 API; it has not been executed in the environment where
 * it was authored (no PostgreSQL available there). Run the contract tests against a real database:
 *   TEST_DATABASE_URL=postgres://... npm test -w @homecollab/server
 */
import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, gte, inArray, isNotNull, like, lte, ne, sql } from "drizzle-orm";
import type { OrderStatus } from "@homecollab/shared";
import {
  UniqueViolationError,
  type EntrepreneurPatch,
  type Repo,
  type RequestPatch,
} from "../domain/repo";
import type {
  BoundingBox,
  CandidateBundle,
  EntrepreneurRecord,
  OrderRecord,
  RatingRecord,
  ReliabilityAggregate,
  RequestRecord,
  RunRecord,
  SlotRecord,
  UserRecord,
} from "../domain/types";
import type { Db } from "./client";
import {
  availabilitySlots,
  collaborationRequests,
  entrepreneurSkills,
  entrepreneurs,
  orderSkills,
  orders,
  ratings,
  recommendationRuns,
  skills,
  users,
} from "./schema";

/** Returns the violated constraint name for a Postgres unique violation (23505), else null. */
function uniqueConstraint(err: unknown): string | null {
  const e = ((err as { cause?: unknown })?.cause ?? err) as { code?: string; constraint?: string } | undefined;
  return e?.code === "23505" ? (e.constraint ?? "") : null;
}

export class DrizzleRepo implements Repo {
  constructor(private readonly db: Db) {}

  async transaction<T>(fn: (tx: Repo) => Promise<T>): Promise<T> {
    return this.db.transaction(async (tx) => fn(new DrizzleRepo(tx as unknown as Db)));
  }

  // ----- users and profiles -----
  async createUserWithProfile(user: UserRecord, e: EntrepreneurRecord): Promise<void> {
    try {
      await this.db.transaction(async (tx) => {
        await tx.insert(users).values(user);
        await tx.insert(entrepreneurs).values(e);
      });
    } catch (err) {
      if (uniqueConstraint(err) === "users_email_unique") throw new UniqueViolationError("email");
      throw err;
    }
  }
  async findUserByEmail(email: string): Promise<UserRecord | null> {
    const [row] = await this.db.select().from(users).where(eq(users.email, email)).limit(1);
    return row ?? null;
  }
  async getUserById(id: string): Promise<UserRecord | null> {
    const [row] = await this.db.select().from(users).where(eq(users.id, id)).limit(1);
    return row ?? null;
  }
  async getEntrepreneur(id: string, opts?: { forUpdate?: boolean }): Promise<EntrepreneurRecord | null> {
    const q = this.db.select().from(entrepreneurs).where(eq(entrepreneurs.id, id)).limit(1);
    const [row] = opts?.forUpdate ? await q.for("update") : await q;
    return row ?? null;
  }
  async getEntrepreneurByUserId(userId: string): Promise<EntrepreneurRecord | null> {
    const [row] = await this.db.select().from(entrepreneurs).where(eq(entrepreneurs.userId, userId)).limit(1);
    return row ?? null;
  }
  async getEntrepreneursByIds(ids: string[]): Promise<EntrepreneurRecord[]> {
    if (ids.length === 0) return [];
    return this.db.select().from(entrepreneurs).where(inArray(entrepreneurs.id, ids));
  }
  async updateEntrepreneur(id: string, patch: EntrepreneurPatch, now: Date): Promise<EntrepreneurRecord> {
    const [row] = await this.db.update(entrepreneurs).set({ ...patch, updatedAt: now }).where(eq(entrepreneurs.id, id)).returning();
    if (!row) throw new Error(`entrepreneur not found: ${id}`);
    return row;
  }
  async listCandidateBundles({ excludeId, bbox }: { excludeId: string; bbox: BoundingBox }): Promise<CandidateBundle[]> {
    const rows = await this.db
      .select()
      .from(entrepreneurs)
      .where(
        and(
          eq(entrepreneurs.openToCollab, true),
          excludeId ? ne(entrepreneurs.id, excludeId) : undefined,
          gte(entrepreneurs.lat, bbox.minLat),
          lte(entrepreneurs.lat, bbox.maxLat),
          gte(entrepreneurs.lng, bbox.minLng),
          lte(entrepreneurs.lng, bbox.maxLng),
        ),
      );
    if (rows.length === 0) return [];
    const ids = rows.map((r) => r.id);
    const skillRows = await this.db
      .select({ entrepreneurId: entrepreneurSkills.entrepreneurId, name: skills.name })
      .from(entrepreneurSkills)
      .innerJoin(skills, eq(entrepreneurSkills.skillId, skills.id))
      .where(inArray(entrepreneurSkills.entrepreneurId, ids));
    const slotRows = await this.db.select().from(availabilitySlots).where(inArray(availabilitySlots.entrepreneurId, ids));
    return rows.map((entrepreneur) => ({
      entrepreneur,
      skills: skillRows.filter((s) => s.entrepreneurId === entrepreneur.id).map((s) => s.name),
      slots: slotRows
        .filter((s) => s.entrepreneurId === entrepreneur.id)
        .map((s) => ({ weekday: s.weekday, startMinute: s.startMinute, endMinute: s.endMinute })),
    }));
  }
  async deleteUsersByEmailSuffix(suffix: string): Promise<number> {
    const rows = await this.db.delete(users).where(like(users.email, `%${suffix}`)).returning({ id: users.id });
    return rows.length;
  }

  // ----- skills and availability -----
  async listSkillCatalog(): Promise<string[]> {
    const rows = await this.db.select({ name: skills.name }).from(skills).orderBy(asc(skills.name));
    return rows.map((r) => r.name);
  }
  async getSkills(entrepreneurId: string): Promise<string[]> {
    const rows = await this.db
      .select({ name: skills.name })
      .from(entrepreneurSkills)
      .innerJoin(skills, eq(entrepreneurSkills.skillId, skills.id))
      .where(eq(entrepreneurSkills.entrepreneurId, entrepreneurId))
      .orderBy(asc(skills.name));
    return rows.map((r) => r.name);
  }
  private async skillIds(names: string[]): Promise<string[]> {
    if (names.length === 0) return [];
    await this.db.insert(skills).values(names.map((name) => ({ id: randomUUID(), name }))).onConflictDoNothing({ target: skills.name });
    const rows = await this.db.select({ id: skills.id }).from(skills).where(inArray(skills.name, names));
    return rows.map((r) => r.id);
  }
  async setSkills(entrepreneurId: string, names: string[]): Promise<void> {
    await this.db.transaction(async (tx) => {
      const repo = new DrizzleRepo(tx as unknown as Db);
      const ids = await repo.skillIds(names);
      await tx.delete(entrepreneurSkills).where(eq(entrepreneurSkills.entrepreneurId, entrepreneurId));
      if (ids.length) await tx.insert(entrepreneurSkills).values(ids.map((skillId) => ({ entrepreneurId, skillId })));
    });
  }
  async getSlots(entrepreneurId: string): Promise<SlotRecord[]> {
    const rows = await this.db.select().from(availabilitySlots).where(eq(availabilitySlots.entrepreneurId, entrepreneurId));
    return rows.map((s) => ({ weekday: s.weekday, startMinute: s.startMinute, endMinute: s.endMinute }));
  }
  async replaceSlots(entrepreneurId: string, slots: SlotRecord[]): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx.delete(availabilitySlots).where(eq(availabilitySlots.entrepreneurId, entrepreneurId));
      if (slots.length) await tx.insert(availabilitySlots).values(slots.map((s) => ({ id: randomUUID(), entrepreneurId, ...s })));
    });
  }

  // ----- orders -----
  async createOrder(o: OrderRecord): Promise<void> {
    await this.db.transaction(async (tx) => {
      const { skills: skillNames, ...row } = o;
      await tx.insert(orders).values(row);
      const repo = new DrizzleRepo(tx as unknown as Db);
      const ids = await repo.skillIds(skillNames);
      if (ids.length) await tx.insert(orderSkills).values(ids.map((skillId) => ({ orderId: o.id, skillId })));
    });
  }
  private async withSkills(rows: Array<Omit<OrderRecord, "skills">>): Promise<OrderRecord[]> {
    if (rows.length === 0) return [];
    const skillRows = await this.db
      .select({ orderId: orderSkills.orderId, name: skills.name })
      .from(orderSkills)
      .innerJoin(skills, eq(orderSkills.skillId, skills.id))
      .where(inArray(orderSkills.orderId, rows.map((r) => r.id)));
    return rows.map((r) => ({ ...r, skills: skillRows.filter((s) => s.orderId === r.id).map((s) => s.name).sort() }));
  }
  async getOrder(id: string): Promise<OrderRecord | null> {
    const rows = await this.db.select().from(orders).where(eq(orders.id, id)).limit(1);
    return (await this.withSkills(rows))[0] ?? null;
  }
  async getOrdersByIds(ids: string[]): Promise<OrderRecord[]> {
    if (ids.length === 0) return [];
    return this.withSkills(await this.db.select().from(orders).where(inArray(orders.id, ids)));
  }
  async listOrdersByRequester(requesterId: string, limit: number): Promise<OrderRecord[]> {
    const rows = await this.db.select().from(orders).where(eq(orders.requesterId, requesterId)).orderBy(desc(orders.createdAt)).limit(limit);
    return this.withSkills(rows);
  }
  async updateOrderStatus(id: string, status: OrderStatus, now: Date): Promise<void> {
    await this.db.update(orders).set({ status, updatedAt: now }).where(eq(orders.id, id));
  }

  // ----- recommendation runs -----
  async createRun(run: RunRecord): Promise<void> {
    await this.db.insert(recommendationRuns).values(run);
  }
  async getRun(id: string): Promise<RunRecord | null> {
    const [row] = await this.db.select().from(recommendationRuns).where(eq(recommendationRuns.id, id)).limit(1);
    return row ?? null;
  }
  async getLatestRun(orderId: string): Promise<RunRecord | null> {
    const [row] = await this.db.select().from(recommendationRuns).where(eq(recommendationRuns.orderId, orderId)).orderBy(desc(recommendationRuns.createdAt)).limit(1);
    return row ?? null;
  }
  async averageRunDurationMs(requesterId: string): Promise<number | null> {
    const [row] = await this.db
      .select({ avg: sql<number | null>`avg(${recommendationRuns.durationMs})` })
      .from(recommendationRuns)
      .innerJoin(orders, eq(recommendationRuns.orderId, orders.id))
      .where(eq(orders.requesterId, requesterId));
    return row?.avg === null || row?.avg === undefined ? null : Number(row.avg);
  }

  // ----- collaboration requests -----
  async createRequest(r: RequestRecord): Promise<void> {
    try {
      await this.db.insert(collaborationRequests).values(r);
    } catch (err) {
      if (uniqueConstraint(err) === "uniq_active_request_per_partner") throw new UniqueViolationError("active_request");
      if (uniqueConstraint(err) === "uniq_one_accepted_per_order") throw new UniqueViolationError("order_accepted");
      throw err;
    }
  }
  async getRequest(id: string): Promise<RequestRecord | null> {
    const [row] = await this.db.select().from(collaborationRequests).where(eq(collaborationRequests.id, id)).limit(1);
    return row ?? null;
  }
  async listRequestsForOrder(orderId: string): Promise<RequestRecord[]> {
    return this.db.select().from(collaborationRequests).where(eq(collaborationRequests.orderId, orderId)).orderBy(desc(collaborationRequests.createdAt));
  }
  async listRequestsForEntrepreneur(id: string, role: "requester" | "partner"): Promise<RequestRecord[]> {
    const col = role === "requester" ? collaborationRequests.requesterId : collaborationRequests.partnerId;
    return this.db.select().from(collaborationRequests).where(eq(col, id)).orderBy(desc(collaborationRequests.createdAt));
  }
  async findActiveRequest(orderId: string, partnerId: string): Promise<RequestRecord | null> {
    const [row] = await this.db
      .select()
      .from(collaborationRequests)
      .where(and(eq(collaborationRequests.orderId, orderId), eq(collaborationRequests.partnerId, partnerId), inArray(collaborationRequests.status, ["pending", "accepted"])))
      .limit(1);
    return row ?? null;
  }
  async updateRequest(id: string, patch: RequestPatch): Promise<RequestRecord> {
    try {
      const [row] = await this.db.update(collaborationRequests).set(patch).where(eq(collaborationRequests.id, id)).returning();
      if (!row) throw new Error(`request not found: ${id}`);
      return row;
    } catch (err) {
      const c = uniqueConstraint(err);
      if (c === "uniq_one_accepted_per_order") throw new UniqueViolationError("order_accepted");
      if (c === "uniq_active_request_per_partner") throw new UniqueViolationError("active_request");
      throw err;
    }
  }
  async cancelOtherPendingRequests(orderId: string, exceptRequestId: string, now: Date): Promise<number> {
    const rows = await this.db
      .update(collaborationRequests)
      .set({ status: "cancelled", cancelledBy: "system", respondedAt: now, updatedAt: now })
      .where(and(eq(collaborationRequests.orderId, orderId), ne(collaborationRequests.id, exceptRequestId), eq(collaborationRequests.status, "pending")))
      .returning({ id: collaborationRequests.id });
    return rows.length;
  }

  // ----- ratings -----
  async createRating(r: RatingRecord): Promise<void> {
    try {
      await this.db.insert(ratings).values(r);
    } catch (err) {
      if (uniqueConstraint(err) === "uniq_rating_per_rater") throw new UniqueViolationError("rating");
      throw err;
    }
  }
  async listRatingsForRequests(requestIds: string[]): Promise<RatingRecord[]> {
    if (requestIds.length === 0) return [];
    return this.db.select().from(ratings).where(inArray(ratings.requestId, requestIds));
  }
  async listRatingsReceived(rateeId: string): Promise<RatingRecord[]> {
    return this.db.select().from(ratings).where(eq(ratings.rateeId, rateeId)).orderBy(desc(ratings.createdAt));
  }
  async getReliabilityAggregates(ids: string[]): Promise<Map<string, ReliabilityAggregate>> {
    const out = new Map<string, ReliabilityAggregate>(ids.map((id) => [id, { count: 0, sumStars: 0 }]));
    if (ids.length === 0) return out;
    const rated = await this.db
      .select({ id: ratings.rateeId, count: sql<number>`count(*)::int`, sum: sql<number>`coalesce(sum(${ratings.stars}), 0)::int` })
      .from(ratings)
      .where(inArray(ratings.rateeId, ids))
      .groupBy(ratings.rateeId);
    for (const r of rated) {
      const a = out.get(r.id)!;
      a.count += Number(r.count);
      a.sumStars += Number(r.sum);
    }
    const withdrawn = await this.db
      .select({ id: collaborationRequests.partnerId, count: sql<number>`count(*)::int` })
      .from(collaborationRequests)
      .where(and(inArray(collaborationRequests.partnerId, ids), eq(collaborationRequests.cancelledBy, "partner"), isNotNull(collaborationRequests.acceptedAt)))
      .groupBy(collaborationRequests.partnerId);
    for (const w of withdrawn) {
      const a = out.get(w.id)!;
      a.count += Number(w.count); // each withdrawal counts as one 1-star outcome
      a.sumStars += Number(w.count);
    }
    return out;
  }
  async getCompletedCounts(ids: string[]): Promise<Map<string, number>> {
    const out = new Map<string, number>(ids.map((id) => [id, 0]));
    if (ids.length === 0) return out;
    for (const col of [collaborationRequests.requesterId, collaborationRequests.partnerId]) {
      const rows = await this.db
        .select({ id: col, count: sql<number>`count(*)::int` })
        .from(collaborationRequests)
        .where(and(inArray(col, ids), eq(collaborationRequests.status, "completed")))
        .groupBy(col);
      for (const r of rows) out.set(r.id, (out.get(r.id) ?? 0) + Number(r.count));
    }
    return out;
  }
}

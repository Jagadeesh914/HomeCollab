import { AsyncLocalStorage } from "node:async_hooks";
import type { OrderStatus } from "@homecollab/shared";
import { UniqueViolationError, type EntrepreneurPatch, type Repo, type RequestPatch, type UserPatch } from "./repo";
import type {
  AuthTokenPurpose,
  AuthTokenRecord,
  BoundingBox,
  CandidateBundle,
  EntrepreneurRecord,
  NotificationRecord,
  OrderRecord,
  RatingRecord,
  ReliabilityAggregate,
  RequestRecord,
  RunRecord,
  SlotRecord,
  UserRecord,
} from "./types";

interface State {
  users: Map<string, UserRecord>;
  authTokens: Map<string, AuthTokenRecord>;
  entrepreneurs: Map<string, EntrepreneurRecord>;
  skillCatalog: Set<string>;
  entrepreneurSkills: Map<string, string[]>;
  slots: Map<string, SlotRecord[]>;
  orders: Map<string, OrderRecord>;
  runs: Map<string, RunRecord>;
  requests: Map<string, RequestRecord>;
  ratings: Map<string, RatingRecord>;
  notifications: Map<string, NotificationRecord>;
}

const emptyState = (): State => ({
  users: new Map(),
  authTokens: new Map(),
  entrepreneurs: new Map(),
  skillCatalog: new Set(),
  entrepreneurSkills: new Map(),
  slots: new Map(),
  orders: new Map(),
  runs: new Map(),
  requests: new Map(),
  ratings: new Map(),
  notifications: new Map(),
});

const copy = <T extends object>(o: T): T => ({ ...o });
const ACTIVE = new Set(["pending", "accepted", "in_progress", "completed"]);

/** In-memory repository: used by unit tests and by `--memory` demo mode. Data is lost on restart. */
export class MemoryRepo implements Repo {
  private s: State = emptyState();
  private txTail: Promise<void> = Promise.resolve();
  private txContext = new AsyncLocalStorage<boolean>();

  async transaction<T>(fn: (tx: Repo) => Promise<T>): Promise<T> {
    if (this.txContext.getStore()) {
      const snapshot = structuredClone(this.s);
      try {
        return await fn(this);
      } catch (err) {
        this.s = snapshot;
        throw err;
      }
    }
    const prev = this.txTail;
    let release!: () => void;
    this.txTail = new Promise<void>((resolve) => {
      release = resolve;
    });
    await prev;
    const snapshot = structuredClone(this.s);
    try {
      return await this.txContext.run(true, () => fn(this));
    } catch (err) {
      this.s = snapshot;
      throw err;
    } finally {
      release();
    }
  }

  // ----- users and profiles -----
  async createUserWithProfile(user: UserRecord, e: EntrepreneurRecord): Promise<void> {
    if ([...this.s.users.values()].some((u) => u.email === user.email)) throw new UniqueViolationError("email");
    this.s.users.set(user.id, copy(user));
    this.s.entrepreneurs.set(e.id, copy(e));
  }
  async findUserByEmail(email: string) {
    const u = [...this.s.users.values()].find((x) => x.email === email);
    return u ? copy(u) : null;
  }
  async getUserById(id: string) {
    const u = this.s.users.get(id);
    return u ? copy(u) : null;
  }
  async updateUser(id: string, patch: UserPatch) {
    const u = this.s.users.get(id);
    if (!u) throw new Error(`user not found: ${id}`);
    Object.assign(u, patch);
    return copy(u);
  }
  async createAuthToken(token: AuthTokenRecord) {
    this.s.authTokens.set(token.id, copy(token));
  }
  async invalidateUnusedAuthTokens(userId: string, purpose: AuthTokenPurpose, now: Date) {
    for (const t of this.s.authTokens.values()) {
      if (t.userId === userId && t.purpose === purpose && t.usedAt === null) t.usedAt = now;
    }
  }
  async consumeAuthToken(tokenHash: string, purpose: AuthTokenPurpose, now: Date) {
    const t = [...this.s.authTokens.values()].find(
      (x) => x.tokenHash === tokenHash && x.purpose === purpose && x.usedAt === null && x.expiresAt.getTime() > now.getTime(),
    );
    if (!t) return null;
    t.usedAt = now;
    return copy(t);
  }
  async getEntrepreneur(id: string) {
    const e = this.s.entrepreneurs.get(id);
    return e ? copy(e) : null;
  }
  async getEntrepreneurByUserId(userId: string) {
    const e = [...this.s.entrepreneurs.values()].find((x) => x.userId === userId);
    return e ? copy(e) : null;
  }
  async getEntrepreneursByIds(ids: string[]) {
    return ids.flatMap((id) => {
      const e = this.s.entrepreneurs.get(id);
      return e ? [copy(e)] : [];
    });
  }
  async updateEntrepreneur(id: string, patch: EntrepreneurPatch, now: Date) {
    const e = this.s.entrepreneurs.get(id);
    if (!e) throw new Error(`entrepreneur not found: ${id}`);
    Object.assign(e, patch, { updatedAt: now });
    return copy(e);
  }
  async listCandidateBundles({ excludeId, bbox, isSynthetic }: { excludeId: string; bbox: BoundingBox; isSynthetic?: boolean }): Promise<CandidateBundle[]> {
    return [...this.s.entrepreneurs.values()]
      .filter(
        (e) =>
          e.id !== excludeId &&
          e.openToCollab &&
          (isSynthetic === undefined || e.isSynthetic === isSynthetic) &&
          e.lat >= bbox.minLat && e.lat <= bbox.maxLat &&
          e.lng >= bbox.minLng && e.lng <= bbox.maxLng,
      )
      .map((e) => ({
        entrepreneur: copy(e),
        skills: [...(this.s.entrepreneurSkills.get(e.id) ?? [])],
        slots: (this.s.slots.get(e.id) ?? []).map(copy),
      }));
  }
  async deleteUsersByEmailSuffix(suffix: string) {
    const users = [...this.s.users.values()].filter((u) => u.email.endsWith(suffix));
    const eids = new Set<string>();
    for (const u of users) {
      this.s.users.delete(u.id);
      for (const e of [...this.s.entrepreneurs.values()]) if (e.userId === u.id) { eids.add(e.id); this.s.entrepreneurs.delete(e.id); }
    }
    const uids = new Set(users.map((u) => u.id));
    for (const t of [...this.s.authTokens.values()]) if (uids.has(t.userId)) this.s.authTokens.delete(t.id);
    for (const n of [...this.s.notifications.values()]) if (uids.has(n.userId)) this.s.notifications.delete(n.id);
    for (const id of eids) { this.s.entrepreneurSkills.delete(id); this.s.slots.delete(id); }
    const orderIds = new Set([...this.s.orders.values()].filter((o) => eids.has(o.requesterId)).map((o) => o.id));
    for (const id of orderIds) this.s.orders.delete(id);
    for (const r of [...this.s.runs.values()]) if (orderIds.has(r.orderId)) this.s.runs.delete(r.id);
    const reqIds = new Set<string>();
    for (const r of [...this.s.requests.values()]) {
      if (orderIds.has(r.orderId) || eids.has(r.requesterId) || eids.has(r.partnerId)) { reqIds.add(r.id); this.s.requests.delete(r.id); }
    }
    for (const r of [...this.s.ratings.values()]) if (reqIds.has(r.requestId)) this.s.ratings.delete(r.id);
    return users.length;
  }

  // ----- skills and availability -----
  async listSkillCatalog() { return [...this.s.skillCatalog].sort(); }
  async getSkills(id: string) { return [...(this.s.entrepreneurSkills.get(id) ?? [])].sort(); }
  async setSkills(id: string, names: string[]) {
    for (const n of names) this.s.skillCatalog.add(n);
    this.s.entrepreneurSkills.set(id, [...new Set(names)]);
  }
  async getSlots(id: string) { return (this.s.slots.get(id) ?? []).map(copy); }
  async replaceSlots(id: string, slots: SlotRecord[]) { this.s.slots.set(id, slots.map(copy)); }

  // ----- orders -----
  async createOrder(o: OrderRecord) {
    for (const n of o.skills) this.s.skillCatalog.add(n);
    this.s.orders.set(o.id, { ...o, skills: [...o.skills] });
  }
  async getOrder(id: string) {
    const o = this.s.orders.get(id);
    return o ? { ...o, skills: [...o.skills] } : null;
  }
  async getOrdersByIds(ids: string[]) {
    return ids.flatMap((id) => { const o = this.s.orders.get(id); return o ? [{ ...o, skills: [...o.skills] }] : []; });
  }
  async listOrdersByRequester(requesterId: string, limit: number) {
    return [...this.s.orders.values()]
      .filter((o) => o.requesterId === requesterId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .slice(0, limit)
      .map((o) => ({ ...o, skills: [...o.skills] }));
  }
  async updateOrderStatus(id: string, status: OrderStatus, now: Date) {
    const o = this.s.orders.get(id);
    if (!o) throw new Error(`order not found: ${id}`);
    o.status = status;
    o.updatedAt = now;
  }

  // ----- runs -----
  async createRun(run: RunRecord) { this.s.runs.set(run.id, structuredClone(run)); }
  async getRun(id: string) { const r = this.s.runs.get(id); return r ? structuredClone(r) : null; }
  async getLatestRun(orderId: string) {
    const runs = [...this.s.runs.values()].filter((r) => r.orderId === orderId).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    return runs[0] ? structuredClone(runs[0]) : null;
  }
  async averageRunDurationMs(requesterId: string) {
    const orderIds = new Set([...this.s.orders.values()].filter((o) => o.requesterId === requesterId).map((o) => o.id));
    const runs = [...this.s.runs.values()].filter((r) => orderIds.has(r.orderId));
    return runs.length ? runs.reduce((s, r) => s + r.durationMs, 0) / runs.length : null;
  }

  // ----- requests -----
  async createRequest(r: RequestRecord) {
    if (ACTIVE.has(r.status) && [...this.s.requests.values()].some((x) => x.orderId === r.orderId && x.partnerId === r.partnerId && ACTIVE.has(x.status)))
      throw new UniqueViolationError("active_request");
    this.s.requests.set(r.id, copy(r));
  }
  async getRequest(id: string) { const r = this.s.requests.get(id); return r ? copy(r) : null; }
  async listRequestsForOrder(orderId: string) {
    return [...this.s.requests.values()].filter((r) => r.orderId === orderId).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()).map(copy);
  }
  async listRequestsForEntrepreneur(id: string, role: "requester" | "partner") {
    return [...this.s.requests.values()]
      .filter((r) => (role === "requester" ? r.requesterId === id : r.partnerId === id))
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .map(copy);
  }
  async findActiveRequest(orderId: string, partnerId: string) {
    const r = [...this.s.requests.values()].find((x) => x.orderId === orderId && x.partnerId === partnerId && ACTIVE.has(x.status));
    return r ? copy(r) : null;
  }
  async updateRequest(id: string, patch: RequestPatch) {
    const r = this.s.requests.get(id);
    if (!r) throw new Error(`request not found: ${id}`);
    if (
      patch.status &&
      ACTIVE.has(patch.status) &&
      !ACTIVE.has(r.status) &&
      [...this.s.requests.values()].some((x) => x.id !== id && x.orderId === r.orderId && x.partnerId === r.partnerId && ACTIVE.has(x.status))
    ) {
      throw new UniqueViolationError("active_request");
    }
    Object.assign(r, patch);
    return copy(r);
  }
  async cancelOtherPendingRequests(orderId: string, exceptId: string, now: Date) {
    let n = 0;
    for (const r of this.s.requests.values()) {
      if (r.orderId === orderId && r.id !== exceptId && r.status === "pending") {
        r.status = "cancelled"; r.cancelledBy = "system"; r.respondedAt = now; r.updatedAt = now; n++;
      }
    }
    return n;
  }

  // ----- ratings -----
  async createRating(r: RatingRecord) {
    if ([...this.s.ratings.values()].some((x) => x.requestId === r.requestId && x.raterId === r.raterId)) throw new UniqueViolationError("rating");
    this.s.ratings.set(r.id, copy(r));
  }
  async listRatingsForRequests(ids: string[]) {
    const set = new Set(ids);
    return [...this.s.ratings.values()].filter((r) => set.has(r.requestId)).map(copy);
  }
  async listRatingsReceived(rateeId: string) {
    return [...this.s.ratings.values()].filter((r) => r.rateeId === rateeId).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()).map(copy);
  }
  async getReliabilityAggregates(ids: string[]) {
    const out = new Map<string, ReliabilityAggregate>();
    for (const id of ids) out.set(id, { count: 0, sumStars: 0 });
    for (const r of this.s.ratings.values()) {
      const a = out.get(r.rateeId);
      if (a) { a.count++; a.sumStars += r.stars; }
    }
    for (const q of this.s.requests.values()) {
      const a = out.get(q.partnerId);
      if (a && q.cancelledBy === "partner" && q.acceptedAt) { a.count++; a.sumStars += 1; }
    }
    return out;
  }
  async getCompletedCounts(ids: string[]) {
    const out = new Map<string, number>();
    for (const id of ids) out.set(id, 0);
    for (const q of this.s.requests.values()) {
      if (q.status !== "completed") continue;
      for (const id of [q.requesterId, q.partnerId]) if (out.has(id)) out.set(id, (out.get(id) ?? 0) + 1);
    }
    return out;
  }

  // ----- notifications -----
  async createNotification(n: NotificationRecord) {
    if (n.dedupKey && [...this.s.notifications.values()].some((x) => x.userId === n.userId && x.dedupKey === n.dedupKey)) {
      return;
    }
    this.s.notifications.set(n.id, copy(n));
  }
  async listNotifications(userId: string, limit = 50) {
    return [...this.s.notifications.values()]
      .filter((n) => n.userId === userId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .slice(0, limit)
      .map(copy);
  }
  async markNotificationRead(id: string, userId: string, now: Date) {
    const n = this.s.notifications.get(id);
    if (!n || n.userId !== userId) return null;
    if (!n.readAt) n.readAt = now;
    return copy(n);
  }
  async markAllNotificationsRead(userId: string, now: Date) {
    let count = 0;
    for (const n of this.s.notifications.values()) {
      if (n.userId === userId && !n.readAt) {
        n.readAt = now;
        count++;
      }
    }
    return count;
  }
}

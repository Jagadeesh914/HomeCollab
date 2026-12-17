import type { OrderStatus } from "@homecollab/shared";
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
} from "./types";

/** Raised by a repository when a uniqueness rule is violated. */
export class UniqueViolationError extends Error {
  constructor(readonly constraint: "email" | "active_request" | "order_accepted" | "rating") {
    super(`Unique constraint violated: ${constraint}`);
    this.name = "UniqueViolationError";
  }
}

export type EntrepreneurPatch = Partial<
  Omit<EntrepreneurRecord, "id" | "userId" | "createdAt" | "isSynthetic">
>;

export type RequestPatch = Partial<
  Pick<
    RequestRecord,
    "status" | "cancelledBy" | "respondedAt" | "acceptedAt" | "completedAt" | "updatedAt"
  >
>;

/**
 * Persistence port. Two implementations exist: MemoryRepo (tests, `--memory` mode) and
 * DrizzleRepo (PostgreSQL). Both are exercised by the same contract tests.
 */
export interface Repo {
  /** Runs `fn` atomically; if it throws, every change made through `tx` is rolled back. */
  transaction<T>(fn: (tx: Repo) => Promise<T>): Promise<T>;

  // ----- users and profiles -----
  createUserWithProfile(user: UserRecord, entrepreneur: EntrepreneurRecord): Promise<void>;
  findUserByEmail(email: string): Promise<UserRecord | null>;
  getUserById(id: string): Promise<UserRecord | null>;
  getEntrepreneur(id: string, opts?: { forUpdate?: boolean }): Promise<EntrepreneurRecord | null>;
  getEntrepreneurByUserId(userId: string): Promise<EntrepreneurRecord | null>;
  getEntrepreneursByIds(ids: string[]): Promise<EntrepreneurRecord[]>;
  updateEntrepreneur(id: string, patch: EntrepreneurPatch, now: Date): Promise<EntrepreneurRecord>;
  /** Entrepreneurs open to collaboration inside the box, with skills and weekly slots. */
  listCandidateBundles(opts: { excludeId: string; bbox: BoundingBox }): Promise<CandidateBundle[]>;
  deleteUsersByEmailSuffix(suffix: string): Promise<number>;

  // ----- skills and availability -----
  listSkillCatalog(): Promise<string[]>;
  getSkills(entrepreneurId: string): Promise<string[]>;
  setSkills(entrepreneurId: string, names: string[]): Promise<void>;
  getSlots(entrepreneurId: string): Promise<SlotRecord[]>;
  replaceSlots(entrepreneurId: string, slots: SlotRecord[]): Promise<void>;

  // ----- orders -----
  createOrder(order: OrderRecord): Promise<void>;
  getOrder(id: string): Promise<OrderRecord | null>;
  getOrdersByIds(ids: string[]): Promise<OrderRecord[]>;
  listOrdersByRequester(requesterId: string, limit: number): Promise<OrderRecord[]>;
  updateOrderStatus(id: string, status: OrderStatus, now: Date): Promise<void>;

  // ----- recommendation runs -----
  createRun(run: RunRecord): Promise<void>;
  getRun(id: string): Promise<RunRecord | null>;
  getLatestRun(orderId: string): Promise<RunRecord | null>;
  averageRunDurationMs(requesterId: string): Promise<number | null>;

  // ----- collaboration requests -----
  createRequest(request: RequestRecord): Promise<void>;
  getRequest(id: string): Promise<RequestRecord | null>;
  listRequestsForOrder(orderId: string): Promise<RequestRecord[]>;
  listRequestsForEntrepreneur(entrepreneurId: string, role: "requester" | "partner"): Promise<RequestRecord[]>;
  findActiveRequest(orderId: string, partnerId: string): Promise<RequestRecord | null>;
  updateRequest(id: string, patch: RequestPatch): Promise<RequestRecord>;
  /** Cancels other pending requests for an order (by the system). Returns how many changed. */
  cancelOtherPendingRequests(orderId: string, exceptRequestId: string, now: Date): Promise<number>;

  // ----- ratings -----
  createRating(rating: RatingRecord): Promise<void>;
  listRatingsForRequests(requestIds: string[]): Promise<RatingRecord[]>;
  listRatingsReceived(rateeId: string): Promise<RatingRecord[]>;
  /**
   * Per entrepreneur: ratings received plus accepted-then-withdrawn collaborations,
   * which count as a 1-star outcome so that backing out after accepting lowers reliability.
   */
  getReliabilityAggregates(ids: string[]): Promise<Map<string, ReliabilityAggregate>>;
  /** Completed collaborations in which the entrepreneur took part (either side). */
  getCompletedCounts(ids: string[]): Promise<Map<string, number>>;
}

import { randomUUID } from "node:crypto";
import type { CollaborationDto, CounterpartDto } from "@homecollab/shared";
import { freeCapacity } from "../domain/candidates";
import { badRequest, conflict, forbidden, notFound, unprocessable } from "../domain/errors";
import { UniqueViolationError, type Repo } from "../domain/repo";
import type { RatingRecord, RequestRecord } from "../domain/types";
import type { Actor, ServiceDeps } from "./context";
import { allowedActions, iso, toRatingDto, toReliabilityDto } from "./mappers";
import type { OrderService } from "./orders";

export interface SendRequestInput {
  partnerId: string;
  runId: string;
  message: string;
}

export class CollaborationService {
  constructor(
    private readonly deps: ServiceDeps,
    private readonly orders: OrderService,
  ) {}

  /** Paper step 6: the requester sends a collaboration request to a recommended partner. */
  async sendRequest(actor: Actor, orderId: string, input: SendRequestInput): Promise<CollaborationDto> {
    const { repo, clock } = this.deps;
    const now = clock();
    const order = await this.orders.getOwned(actor, orderId);
    if (order.status !== "open") throw conflict("Requests can only be sent for open orders");
    if (order.windowEnd.getTime() <= now.getTime()) throw conflict("The order's collaboration window has already ended");
    if (input.partnerId === actor.entrepreneurId) throw badRequest("You cannot send a request to yourself");

    const run = await repo.getRun(input.runId);
    if (!run || run.orderId !== order.id) throw unprocessable("INVALID_RUN", "That recommendation run does not belong to this order");
    const recommended = run.result.recommendations.find((r) => r.entrepreneurId === input.partnerId);
    if (!recommended) throw unprocessable("NOT_RECOMMENDED", "Requests can only be sent to collaborators recommended for this order");

    const partner = await repo.getEntrepreneur(input.partnerId);
    if (!partner || !partner.openToCollab) throw conflict("This entrepreneur is not accepting collaboration requests right now");
    if (await repo.findActiveRequest(order.id, partner.id)) throw conflict("You already have an active request to this entrepreneur for this order");

    const request: RequestRecord = {
      id: randomUUID(),
      orderId: order.id,
      requesterId: actor.entrepreneurId,
      partnerId: partner.id,
      runId: run.id,
      quantityUnits: order.excessUnits,
      message: input.message.trim(),
      status: "pending",
      matchScore: recommended.score,
      matchRank: recommended.rank,
      distanceKm: recommended.distanceKm,
      cancelledBy: null,
      createdAt: now,
      respondedAt: null,
      acceptedAt: null,
      completedAt: null,
      updatedAt: now,
    };
    try {
      await repo.createRequest(request);
    } catch (err) {
      if (err instanceof UniqueViolationError) throw conflict("You already have an active request to this entrepreneur for this order");
      throw err;
    }
    return this.one(actor, request.id);
  }

  async list(actor: Actor, role: "requester" | "partner" | "all"): Promise<CollaborationDto[]> {
    const { repo } = this.deps;
    const sets: RequestRecord[][] = [];
    if (role !== "partner") sets.push(await repo.listRequestsForEntrepreneur(actor.entrepreneurId, "requester"));
    if (role !== "requester") sets.push(await repo.listRequestsForEntrepreneur(actor.entrepreneurId, "partner"));
    const merged = sets.flat().sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    return this.toDtos(actor, merged);
  }

  async one(actor: Actor, id: string): Promise<CollaborationDto> {
    const request = await this.loadVisible(actor, id);
    return (await this.toDtos(actor, [request]))[0]!;
  }

  async accept(actor: Actor, id: string): Promise<CollaborationDto> {
    const { repo, clock } = this.deps;
    const now = clock();
    await repo.transaction(async (tx) => {
      const request = await this.loadVisibleWith(tx, actor, id);
      if (request.partnerId !== actor.entrepreneurId) throw forbidden("Only the invited partner can accept this request");
      if (request.status !== "pending") throw conflict(`This request is already ${request.status}`);
      const order = await tx.getOrder(request.orderId);
      if (!order || order.status !== "open") throw conflict("This order is no longer open");
      if (order.windowEnd.getTime() <= now.getTime()) throw conflict("The collaboration window has already ended");

      const partner = await tx.getEntrepreneur(actor.entrepreneurId, { forUpdate: true });
      if (!partner) throw notFound("Profile not found");
      if (freeCapacity(partner) < request.quantityUnits) {
        throw conflict(`You only have ${freeCapacity(partner)} free units but this request needs ${request.quantityUnits}. Update your capacity first.`);
      }
      try {
        await tx.updateRequest(request.id, { status: "accepted", respondedAt: now, acceptedAt: now, updatedAt: now });
      } catch (err) {
        if (err instanceof UniqueViolationError) throw conflict("This order already has an accepted collaboration");
        throw err;
      }
      await tx.updateEntrepreneur(partner.id, { committedUnits: partner.committedUnits + request.quantityUnits }, now);
      await tx.updateOrderStatus(order.id, "matched", now);
      await tx.cancelOtherPendingRequests(order.id, request.id, now);
    });
    return this.one(actor, id);
  }

  async reject(actor: Actor, id: string): Promise<CollaborationDto> {
    const { repo, clock } = this.deps;
    const now = clock();
    const request = await this.loadVisible(actor, id);
    if (request.partnerId !== actor.entrepreneurId) throw forbidden("Only the invited partner can reject this request");
    if (request.status !== "pending") throw conflict(`This request is already ${request.status}`);
    await repo.updateRequest(id, { status: "rejected", respondedAt: now, updatedAt: now });
    return this.one(actor, id);
  }

  /** Requester may cancel pending or accepted; the partner may withdraw an accepted one (counts against reliability). */
  async cancel(actor: Actor, id: string): Promise<CollaborationDto> {
    const { repo, clock } = this.deps;
    const now = clock();
    await repo.transaction(async (tx) => {
      const request = await this.loadVisibleWith(tx, actor, id);
      const isRequester = request.requesterId === actor.entrepreneurId;
      if (request.status === "pending") {
        if (!isRequester) throw conflict("Use reject to decline a pending request");
        await tx.updateRequest(id, { status: "cancelled", cancelledBy: "requester", respondedAt: now, updatedAt: now });
        return;
      }
      if (request.status !== "accepted") throw conflict(`A ${request.status} collaboration cannot be cancelled`);
      const partner = await tx.getEntrepreneur(request.partnerId, { forUpdate: true });
      await tx.updateRequest(id, { status: "cancelled", cancelledBy: isRequester ? "requester" : "partner", updatedAt: now });
      if (partner) {
        await tx.updateEntrepreneur(partner.id, { committedUnits: Math.max(0, partner.committedUnits - request.quantityUnits) }, now);
      }
      await tx.updateOrderStatus(request.orderId, "open", now);
    });
    return this.one(actor, id);
  }

  /** The requester confirms the work was delivered. Frees the partner's capacity and enables ratings. */
  async complete(actor: Actor, id: string): Promise<CollaborationDto> {
    const { repo, clock } = this.deps;
    const now = clock();
    await repo.transaction(async (tx) => {
      const request = await this.loadVisibleWith(tx, actor, id);
      if (request.requesterId !== actor.entrepreneurId) throw forbidden("Only the requester can mark a collaboration as completed");
      if (request.status !== "accepted") throw conflict("Only an accepted collaboration can be completed");
      const partner = await tx.getEntrepreneur(request.partnerId, { forUpdate: true });
      await tx.updateRequest(id, { status: "completed", completedAt: now, updatedAt: now });
      if (partner) {
        await tx.updateEntrepreneur(partner.id, { committedUnits: Math.max(0, partner.committedUnits - request.quantityUnits) }, now);
      }
      await tx.updateOrderStatus(request.orderId, "fulfilled", now);
    });
    return this.one(actor, id);
  }

  async rate(actor: Actor, id: string, input: { stars: number; comment: string }): Promise<CollaborationDto> {
    const { repo, clock } = this.deps;
    const request = await this.loadVisible(actor, id);
    if (request.status !== "completed") throw conflict("You can rate a collaboration once it has been completed");
    const rateeId = request.requesterId === actor.entrepreneurId ? request.partnerId : request.requesterId;
    const rating: RatingRecord = {
      id: randomUUID(),
      requestId: request.id,
      raterId: actor.entrepreneurId,
      rateeId,
      stars: input.stars,
      comment: input.comment.trim(),
      createdAt: clock(),
    };
    try {
      await repo.createRating(rating);
    } catch (err) {
      if (err instanceof UniqueViolationError) throw conflict("You have already rated this collaboration");
      throw err;
    }
    return this.one(actor, id);
  }

  // ---------- helpers ----------
  private loadVisible(actor: Actor, id: string) {
    return this.loadVisibleWith(this.deps.repo, actor, id);
  }

  /** Both parties can see a request; everyone else gets 404 so ids cannot be probed. */
  private async loadVisibleWith(repo: Repo, actor: Actor, id: string): Promise<RequestRecord> {
    const request = await repo.getRequest(id);
    if (!request || (request.requesterId !== actor.entrepreneurId && request.partnerId !== actor.entrepreneurId)) {
      throw notFound("Collaboration not found");
    }
    return request;
  }

  private async toDtos(actor: Actor, requests: RequestRecord[]): Promise<CollaborationDto[]> {
    if (requests.length === 0) return [];
    const { repo } = this.deps;
    const orderIds = [...new Set(requests.map((r) => r.orderId))];
    const counterpartIds = [...new Set(requests.map((r) => (r.requesterId === actor.entrepreneurId ? r.partnerId : r.requesterId)))];
    const [orders, entrepreneurs, aggregates, ratings] = await Promise.all([
      repo.getOrdersByIds(orderIds),
      repo.getEntrepreneursByIds(counterpartIds),
      repo.getReliabilityAggregates(counterpartIds),
      repo.listRatingsForRequests(requests.map((r) => r.id)),
    ]);
    const orderMap = new Map(orders.map((o) => [o.id, o]));
    const entMap = new Map(entrepreneurs.map((e) => [e.id, e]));

    return requests.map((r): CollaborationDto => {
      const role = r.requesterId === actor.entrepreneurId ? "requester" : "partner";
      const counterId = role === "requester" ? r.partnerId : r.requesterId;
      const order = orderMap.get(r.orderId);
      const e = entMap.get(counterId);
      const mine = ratings.find((x) => x.requestId === r.id && x.raterId === actor.entrepreneurId);
      const theirs = ratings.find((x) => x.requestId === r.id && x.raterId === counterId);
      const counterpart: CounterpartDto = {
        entrepreneurId: counterId,
        businessName: e?.businessName ?? "Unknown",
        ownerName: e?.ownerName ?? "",
        city: e?.city ?? "",
        isSynthetic: e?.isSynthetic ?? false,
        reliability: toReliabilityDto(aggregates.get(counterId)),
      };
      return {
        id: r.id,
        orderId: r.orderId,
        orderTitle: order?.title ?? "(deleted order)",
        orderSkills: order?.skills ?? [],
        windowStart: order ? iso(order.windowStart) : iso(r.createdAt),
        windowEnd: order ? iso(order.windowEnd) : iso(r.createdAt),
        preparationHours: order?.preparationHours ?? 0,
        quantityUnits: r.quantityUnits,
        status: r.status,
        message: r.message,
        matchScore: r.matchScore,
        matchRank: r.matchRank,
        distanceKm: r.distanceKm,
        cancelledBy: r.cancelledBy,
        createdAt: iso(r.createdAt),
        respondedAt: r.respondedAt ? iso(r.respondedAt) : null,
        completedAt: r.completedAt ? iso(r.completedAt) : null,
        role,
        counterpart,
        myRating: toRatingDto(mine),
        theirRating: toRatingDto(theirs),
        allowedActions: allowedActions(role, r.status, Boolean(mine)),
      };
    });
  }
}

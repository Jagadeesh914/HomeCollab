import { randomUUID } from "node:crypto";
import type { CollaborationDto, CounterpartDto, SplitPlanDto } from "@homecollab/shared";
import { freeCapacity } from "../domain/candidates";
import { badRequest, conflict, forbidden, notFound, unprocessable } from "../domain/errors";
import { UniqueViolationError, type Repo } from "../domain/repo";
import type { RatingRecord, RequestRecord } from "../domain/types";
import type { Actor, ServiceDeps } from "./context";
import { allowedActions, iso, summarizeAllocations, toRatingDto, toReliabilityDto } from "./mappers";
import type { NotificationService } from "./notifications";
import type { OrderService } from "./orders";
import type { RecommendationService } from "./recommendations";

export interface SendRequestInput {
  partnerId: string;
  runId: string;
  message: string;
  quantityUnits?: number;
}

export interface AllocateSplitInput {
  runId: string;
  message: string;
  allocations: Array<{ partnerId: string; quantityUnits: number }>;
}

export class CollaborationService {
  constructor(
    private readonly deps: ServiceDeps,
    private readonly orders: OrderService,
    private readonly notifications?: NotificationService,
  ) {}

  /** Paper step 6: the requester sends a collaboration request (full or partial split) to a recommended partner. */
  async sendRequest(actor: Actor, orderId: string, input: SendRequestInput): Promise<CollaborationDto> {
    const { repo, clock } = this.deps;
    const now = clock();
    if (input.partnerId === actor.entrepreneurId) throw badRequest("You cannot send a request to yourself");

    const createdId = await repo.transaction(async (tx) => {
      const order = await tx.getOrder(orderId, { forUpdate: true });
      if (!order || order.requesterId !== actor.entrepreneurId) throw notFound("Order not found");
      if (order.status !== "open") throw conflict("Requests can only be sent for open orders");
      if (order.windowEnd.getTime() <= now.getTime()) throw conflict("The order's collaboration window has already ended");

      const existing = await tx.listRequestsForOrder(order.id);
      const summary = summarizeAllocations(order.excessUnits, existing);
      if (summary.remainingUnits <= 0) throw conflict("This order is already fully allocated");

      const run = await tx.getRun(input.runId);
      if (!run || run.orderId !== order.id) throw unprocessable("INVALID_RUN", "That recommendation run does not belong to this order");
      const recommended = run.result.recommendations.find((r) => r.entrepreneurId === input.partnerId);
      if (!recommended) throw unprocessable("NOT_RECOMMENDED", "Requests can only be sent to collaborators recommended for this order");

      const qty = input.quantityUnits ?? summary.remainingUnits;
      if (!Number.isInteger(qty) || qty < 1 || qty > summary.remainingUnits) {
        throw conflict(`Quantity must be between 1 and the remaining ${summary.remainingUnits} unallocated units`);
      }

      const partner = await tx.getEntrepreneur(input.partnerId);
      if (!partner || !partner.openToCollab) throw conflict("This entrepreneur is not accepting collaboration requests right now");
      if (input.quantityUnits !== undefined && freeCapacity(partner) < qty) {
        throw conflict(`${partner.businessName} only has ${freeCapacity(partner)} free units available`);
      }
      if (await tx.findActiveRequest(order.id, partner.id)) {
        throw conflict("You already have an active or completed allocation with this entrepreneur for this order");
      }

      const request: RequestRecord = {
        id: randomUUID(),
        orderId: order.id,
        requesterId: actor.entrepreneurId,
        partnerId: partner.id,
        runId: run.id,
        quantityUnits: qty,
        message: input.message.trim(),
        status: "pending",
        matchScore: recommended.score,
        matchRank: recommended.rank,
        distanceKm: recommended.distanceKm,
        cancelledBy: null,
        createdAt: now,
        respondedAt: null,
        acceptedAt: null,
        startedAt: null,
        completedAt: null,
        updatedAt: now,
      };
      try {
        await tx.createRequest(request);
      } catch (err) {
        if (err instanceof UniqueViolationError) {
          throw conflict("You already have an active or completed allocation with this entrepreneur for this order");
        }
        throw err;
      }
      return { requestId: request.id, orderTitle: order.title, partnerId: partner.id, qty };
    });
    await this.notifications?.notifyEntrepreneur(repo, createdId.partnerId, {
      type: "incoming_request",
      title: "New collaboration request",
      body: `You received a request for ${createdId.qty} units on "${createdId.orderTitle}".`,
      link: "/app/collaborations",
      dedupKey: `req:${createdId.requestId}:incoming`,
    });
    return this.one(actor, createdId.requestId);
  }

  /** Atomically dispatches split allocation requests for an order from a recommendation/split run. */
  async allocateSplit(
    actor: Actor,
    orderId: string,
    input: AllocateSplitInput,
    opts: { isReassignment?: boolean } = {},
  ): Promise<CollaborationDto[]> {
    const { repo, clock } = this.deps;
    const now = clock();
    if (input.allocations.length === 0) throw badRequest("Choose at least one partner allocation");

    const seenPartners = new Set<string>();
    for (const item of input.allocations) {
      if (item.partnerId === actor.entrepreneurId) throw badRequest("You cannot allocate units to yourself");
      if (seenPartners.has(item.partnerId)) throw badRequest("Duplicate partner in split allocation");
      seenPartners.add(item.partnerId);
    }

    const createdIds = await repo.transaction(async (tx) => {
      const order = await tx.getOrder(orderId, { forUpdate: true });
      if (!order || order.requesterId !== actor.entrepreneurId) throw notFound("Order not found");
      if (order.status !== "open") throw conflict("Allocations can only be sent for open orders");
      if (order.windowEnd.getTime() <= now.getTime()) throw conflict("The order's collaboration window has already ended");

      const existing = await tx.listRequestsForOrder(order.id);
      const summary = summarizeAllocations(order.excessUnits, existing);
      if (summary.remainingUnits <= 0) throw conflict("This order is already fully allocated");

      const totalRequested = input.allocations.reduce((s, a) => s + a.quantityUnits, 0);
      if (totalRequested > summary.remainingUnits) {
        throw conflict(`Total allocated quantity (${totalRequested}) exceeds remaining unallocated units (${summary.remainingUnits})`);
      }

      const run = await tx.getRun(input.runId);
      if (!run || run.orderId !== order.id) throw unprocessable("INVALID_RUN", "That recommendation run does not belong to this order");

      const ids: string[] = [];
      for (const item of input.allocations) {
        const recommended = run.result.recommendations.find((r) => r.entrepreneurId === item.partnerId);
        if (!recommended) throw unprocessable("NOT_RECOMMENDED", "Allocations can only use collaborators recommended in the run");
        const partner = await tx.getEntrepreneur(item.partnerId);
        if (!partner || !partner.openToCollab) throw conflict("A selected entrepreneur is not accepting collaboration requests");
        if (freeCapacity(partner) < item.quantityUnits) {
          throw conflict(`${partner.businessName} only has ${freeCapacity(partner)} free units available`);
        }
        if (await tx.findActiveRequest(order.id, partner.id)) {
          throw conflict(`${partner.businessName} already has an active or completed allocation for this order`);
        }

        const request: RequestRecord = {
          id: randomUUID(),
          orderId: order.id,
          requesterId: actor.entrepreneurId,
          partnerId: partner.id,
          runId: run.id,
          quantityUnits: item.quantityUnits,
          message: input.message.trim(),
          status: "pending",
          matchScore: recommended.score,
          matchRank: recommended.rank,
          distanceKm: recommended.distanceKm,
          cancelledBy: null,
          createdAt: now,
          respondedAt: null,
          acceptedAt: null,
          startedAt: null,
          completedAt: null,
          updatedAt: now,
        };
        try {
          await tx.createRequest(request);
        } catch (err) {
          if (err instanceof UniqueViolationError) {
            throw conflict(`${partner.businessName} already has an active or completed allocation for this order`);
          }
          throw err;
        }
        ids.push(request.id);
      }
      return { ids, orderTitle: order.title };
    });

    const createdRequests = (await Promise.all(createdIds.ids.map((id) => repo.getRequest(id)))).filter((r): r is RequestRecord => Boolean(r));
    await Promise.all(
      createdRequests.map((r) =>
        this.notifications?.notifyEntrepreneur(repo, r.partnerId, {
          type: opts.isReassignment ? "reassigned" : "incoming_request",
          title: opts.isReassignment ? "Reassigned collaboration request" : "New collaboration request",
          body: `${opts.isReassignment ? "Reassigned" : "Allocated"} ${r.quantityUnits} units on "${createdIds.orderTitle}".`,
          link: "/app/collaborations",
          dedupKey: `req:${r.id}:${opts.isReassignment ? "reassigned" : "incoming"}`,
        }),
      ),
    );
    const out = await this.toDtos(actor, createdRequests);
    return out;
  }

  /** Recomputes eligible partners for remaining unallocated units (excluding rejected/active ones) and sends new allocations. */
  async reassignRemaining(
    actor: Actor,
    orderId: string,
    recommendations: RecommendationService,
    message = "",
  ): Promise<{ plan: SplitPlanDto; created: CollaborationDto[] }> {
    const plan = await recommendations.planSplit(actor, orderId, { excludeRejected: true });
    if (plan.allocations.length === 0) {
      return { plan, created: [] };
    }
    const created = await this.allocateSplit(
      actor,
      orderId,
      {
        runId: plan.runId,
        message,
        allocations: plan.allocations.map((a) => ({ partnerId: a.entrepreneurId, quantityUnits: a.allocatedUnits })),
      },
      { isReassignment: true },
    );
    return { plan, created };
  }

  async list(actor: Actor, role: "requester" | "partner" | "all"): Promise<CollaborationDto[]> {
    const { repo } = this.deps;
    const sets: RequestRecord[][] = [];
    if (role !== "partner") sets.push(await repo.listRequestsForEntrepreneur(actor.entrepreneurId, "requester"));
    if (role !== "requester") sets.push(await repo.listRequestsForEntrepreneur(actor.entrepreneurId, "partner"));
    const merged = sets.flat().sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    return this.toDtos(actor, merged);
  }

  async listForOrder(actor: Actor, orderId: string): Promise<CollaborationDto[]> {
    const order = await this.orders.getOwned(actor, orderId);
    const requests = await this.deps.repo.listRequestsForOrder(order.id);
    return this.toDtos(actor, requests);
  }

  async one(actor: Actor, id: string): Promise<CollaborationDto> {
    const request = await this.loadVisible(actor, id);
    return (await this.toDtos(actor, [request]))[0]!;
  }

  async accept(actor: Actor, id: string): Promise<CollaborationDto> {
    const { repo, clock } = this.deps;
    const now = clock();
    const meta = await repo.transaction(async (tx) => {
      const request = await this.loadVisibleWith(tx, actor, id);
      if (request.partnerId !== actor.entrepreneurId) throw forbidden("Only the invited partner can accept this request");
      if (request.status !== "pending") throw conflict(`This request is already ${request.status}`);

      const order = await tx.getOrder(request.orderId, { forUpdate: true });
      if (!order || order.status !== "open") throw conflict("This order is no longer open");
      if (order.windowEnd.getTime() <= now.getTime()) throw conflict("The collaboration window has already ended");

      const allRequests = await tx.listRequestsForOrder(order.id);
      const summary = summarizeAllocations(order.excessUnits, allRequests);
      if (summary.allocatedUnits + request.quantityUnits > order.excessUnits) {
        throw conflict(`Only ${summary.remainingUnits} unallocated units remain on this order`);
      }

      const partner = await tx.getEntrepreneur(actor.entrepreneurId, { forUpdate: true });
      if (!partner) throw notFound("Profile not found");
      if (freeCapacity(partner) < request.quantityUnits) {
        throw conflict(`You only have ${freeCapacity(partner)} free units but this request needs ${request.quantityUnits}. Update your capacity first.`);
      }
      await tx.updateRequest(request.id, { status: "accepted", respondedAt: now, acceptedAt: now, updatedAt: now });
      await tx.updateEntrepreneur(partner.id, { committedUnits: partner.committedUnits + request.quantityUnits }, now);

      const autoCancelled: Array<{ requestId: string; partnerId: string }> = [];
      const newRemaining = order.excessUnits - (summary.allocatedUnits + request.quantityUnits);
      if (newRemaining === 0) {
        await tx.updateOrderStatus(order.id, "matched", now);
        await tx.cancelOtherPendingRequests(order.id, request.id, now);
        for (const other of allRequests) {
          if (other.id !== request.id && other.status === "pending") {
            autoCancelled.push({ requestId: other.id, partnerId: other.partnerId });
          }
        }
      } else {
        for (const other of allRequests) {
          if (other.id !== request.id && other.status === "pending" && other.quantityUnits > newRemaining) {
            await tx.updateRequest(other.id, { status: "cancelled", cancelledBy: "system", respondedAt: now, updatedAt: now });
            autoCancelled.push({ requestId: other.id, partnerId: other.partnerId });
          }
        }
      }
      return { requesterId: request.requesterId, partnerName: partner.businessName, orderTitle: order.title, qty: request.quantityUnits, autoCancelled };
    });

    await this.notifications?.notifyEntrepreneur(repo, meta.requesterId, {
      type: "request_accepted",
      title: "Collaboration request accepted",
      body: `${meta.partnerName} accepted ${meta.qty} units on "${meta.orderTitle}".`,
      link: "/app/collaborations",
      dedupKey: `req:${id}:accepted`,
    });
    await Promise.all(
      meta.autoCancelled.map((c) =>
        this.notifications?.notifyEntrepreneur(repo, c.partnerId, {
          type: "collaboration_cancelled",
          title: "Pending request closed",
          body: `Remaining capacity for "${meta.orderTitle}" was fulfilled by other partners.`,
          link: "/app/collaborations",
          dedupKey: `req:${c.requestId}:autocancelled`,
        }),
      ),
    );
    return this.one(actor, id);
  }

  async reject(actor: Actor, id: string): Promise<CollaborationDto> {
    const { repo, clock } = this.deps;
    const now = clock();
    const request = await this.loadVisible(actor, id);
    if (request.partnerId !== actor.entrepreneurId) throw forbidden("Only the invited partner can reject this request");
    if (request.status !== "pending") throw conflict(`This request is already ${request.status}`);
    await repo.updateRequest(id, { status: "rejected", respondedAt: now, updatedAt: now });
    await this.notifications?.notifyEntrepreneur(repo, request.requesterId, {
      type: "request_rejected",
      title: "Collaboration request declined",
      body: `A partner declined your ${request.quantityUnits}-unit request. You can reassign remaining units.`,
      link: `/app/orders/${request.orderId}`,
      dedupKey: `req:${id}:rejected`,
    });
    return this.one(actor, id);
  }

  /** Partner starts work on an accepted collaboration, transitioning accepted -> in_progress. */
  async start(actor: Actor, id: string): Promise<CollaborationDto> {
    const { repo, clock } = this.deps;
    const now = clock();
    const request = await this.loadVisible(actor, id);
    if (request.partnerId !== actor.entrepreneurId) throw forbidden("Only the assigned partner can mark work as in progress");
    if (request.status !== "accepted") throw conflict("Only an accepted collaboration can be started");
    await repo.updateRequest(id, { status: "in_progress", startedAt: now, updatedAt: now });
    await this.notifications?.notifyEntrepreneur(repo, request.requesterId, {
      type: "work_started",
      title: "Collaboration work started",
      body: `Your partner started work on ${request.quantityUnits} units.`,
      link: "/app/collaborations",
      dedupKey: `req:${id}:started`,
    });
    return this.one(actor, id);
  }

  /** Requester may cancel pending, accepted, or in_progress; the partner may withdraw accepted or in_progress. */
  async cancel(actor: Actor, id: string): Promise<CollaborationDto> {
    const { repo, clock } = this.deps;
    const now = clock();
    const meta = await repo.transaction(async (tx) => {
      const request = await this.loadVisibleWith(tx, actor, id);
      const isRequester = request.requesterId === actor.entrepreneurId;
      if (request.status === "pending") {
        if (!isRequester) throw conflict("Use reject to decline a pending request");
        await tx.updateRequest(id, { status: "cancelled", cancelledBy: "requester", respondedAt: now, updatedAt: now });
        return { notifyId: request.partnerId, qty: request.quantityUnits, isRequester };
      }
      if (request.status !== "accepted" && request.status !== "in_progress") {
        throw conflict(`A ${request.status} collaboration cannot be cancelled`);
      }
      const order = await tx.getOrder(request.orderId, { forUpdate: true });
      const partner = await tx.getEntrepreneur(request.partnerId, { forUpdate: true });
      await tx.updateRequest(id, { status: "cancelled", cancelledBy: isRequester ? "requester" : "partner", updatedAt: now });
      if (partner) {
        await tx.updateEntrepreneur(partner.id, { committedUnits: Math.max(0, partner.committedUnits - request.quantityUnits) }, now);
      }
      if (order && order.status === "matched") {
        await tx.updateOrderStatus(request.orderId, "open", now);
      }
      return { notifyId: isRequester ? request.partnerId : request.requesterId, qty: request.quantityUnits, isRequester };
    });
    await this.notifications?.notifyEntrepreneur(repo, meta.notifyId, {
      type: "collaboration_cancelled",
      title: "Collaboration cancelled",
      body: meta.isRequester
        ? `The requester cancelled the ${meta.qty}-unit collaboration.`
        : `The partner withdrew from the ${meta.qty}-unit collaboration; capacity is released.`,
      link: "/app/collaborations",
      dedupKey: `req:${id}:cancelled`,
    });
    return this.one(actor, id);
  }

  /** The requester confirms the work was delivered. Frees the partner's capacity and fulfills the order only once all allocated excess is complete. */
  async complete(actor: Actor, id: string): Promise<CollaborationDto> {
    const { repo, clock } = this.deps;
    const now = clock();
    const meta = await repo.transaction(async (tx) => {
      const request = await this.loadVisibleWith(tx, actor, id);
      if (request.requesterId !== actor.entrepreneurId) throw forbidden("Only the requester can mark a collaboration as completed");
      if (request.status !== "accepted" && request.status !== "in_progress") {
        throw conflict("Only an accepted or in-progress collaboration can be completed");
      }

      const order = await tx.getOrder(request.orderId, { forUpdate: true });
      const partner = await tx.getEntrepreneur(request.partnerId, { forUpdate: true });
      await tx.updateRequest(id, { status: "completed", completedAt: now, updatedAt: now });
      if (partner) {
        await tx.updateEntrepreneur(partner.id, { committedUnits: Math.max(0, partner.committedUnits - request.quantityUnits) }, now);
      }
      if (order) {
        const allRequests = await tx.listRequestsForOrder(order.id);
        const summary = summarizeAllocations(order.excessUnits, allRequests);
        if (summary.completedUnits >= order.excessUnits) {
          await tx.updateOrderStatus(order.id, "fulfilled", now);
        }
      }
      return { partnerId: request.partnerId, orderTitle: order?.title ?? "order", qty: request.quantityUnits };
    });
    await this.notifications?.notifyEntrepreneur(repo, meta.partnerId, {
      type: "collaboration_completed",
      title: "Collaboration completed",
      body: `Completion was confirmed for ${meta.qty} units on "${meta.orderTitle}". You can now exchange ratings.`,
      link: "/app/collaborations",
      dedupKey: `req:${id}:completed`,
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
    await this.notifications?.notifyEntrepreneur(repo, rateeId, {
      type: "rating_received",
      title: "New collaboration rating",
      body: `You received a ${input.stars}-star reliability rating.`,
      link: "/app/collaborations",
      dedupKey: `req:${id}:rated:${actor.entrepreneurId}`,
    });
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
    const orders = await repo.getOrdersByIds(orderIds);
    const orderMap = new Map(orders.map((o) => [o.id, o]));
    const counterpartIds = [...new Set(requests.map((r) => (r.requesterId === actor.entrepreneurId ? r.partnerId : r.requesterId)))];
    const allEntIds = [...new Set([...counterpartIds, ...orders.map((o) => o.requesterId)])];
    const [entrepreneurs, aggregates, ratings] = await Promise.all([
      repo.getEntrepreneursByIds(allEntIds),
      repo.getReliabilityAggregates(counterpartIds),
      repo.listRatingsForRequests(requests.map((r) => r.id)),
    ]);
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
        orderExcessUnits: order?.excessUnits ?? r.quantityUnits,
        orderCreatorName: (order ? entMap.get(order.requesterId)?.businessName : undefined) ?? "Unknown",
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
        acceptedAt: r.acceptedAt ? iso(r.acceptedAt) : null,
        startedAt: r.startedAt ? iso(r.startedAt) : null,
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

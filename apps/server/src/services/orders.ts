import { randomUUID } from "node:crypto";
import type { OrderDto } from "@homecollab/shared";
import { badRequest, conflict, notFound, unprocessable } from "../domain/errors";
import { freeCapacity } from "../domain/candidates";
import type { OrderRecord, RequestRecord } from "../domain/types";
import type { Actor, ServiceDeps } from "./context";
import { summarizeAllocations, toOrderDto } from "./mappers";
import { normalizeSkillName } from "./profile";

export interface CreateOrderInput {
  title: string;
  description: string;
  demandUnits: number;
  /** C: the requester's own available capacity for this order. Defaults to their free capacity. */
  ownCapacityUnits?: number;
  windowStart: Date;
  windowEnd: Date;
  preparationHours: number;
  maxDistanceKm: number;
  skills: string[];
  lat?: number;
  lng?: number;
}

const MAX_WINDOW_MS = 14 * 86_400_000;
const HOUR_MS = 3_600_000;

export class OrderService {
  constructor(private readonly deps: ServiceDeps) {}

  async create(actor: Actor, input: CreateOrderInput): Promise<OrderDto> {
    const { repo, clock } = this.deps;
    const now = clock();
    const requester = await repo.getEntrepreneur(actor.entrepreneurId);
    if (!requester) throw notFound("Profile not found");

    if (input.windowStart.getTime() <= now.getTime()) throw badRequest("The collaboration window must start in the future");
    if (input.windowEnd.getTime() <= input.windowStart.getTime()) throw badRequest("The window must end after it starts");
    if (input.windowEnd.getTime() - input.windowStart.getTime() > MAX_WINDOW_MS) throw badRequest("The window can be at most 14 days long");
    const windowHours = (input.windowEnd.getTime() - input.windowStart.getTime()) / HOUR_MS;
    if (input.preparationHours > windowHours) throw badRequest("Preparation time cannot be longer than the window");

    const skills = [...new Set(input.skills.map(normalizeSkillName).filter(Boolean))];
    if (skills.length === 0) throw badRequest("Choose at least one required skill or product");

    const ownCapacity = input.ownCapacityUnits ?? freeCapacity(requester);
    const excess = Math.max(0, input.demandUnits - ownCapacity); // paper Eq. 1
    if (excess === 0) {
      throw unprocessable("NO_EXCESS", "Your own capacity already covers this demand, so no collaboration is needed.");
    }

    const order: OrderRecord = {
      id: randomUUID(),
      requesterId: requester.id,
      title: input.title.trim(),
      description: input.description.trim(),
      demandUnits: input.demandUnits,
      ownCapacityUnits: ownCapacity,
      excessUnits: excess,
      windowStart: input.windowStart,
      windowEnd: input.windowEnd,
      preparationHours: input.preparationHours,
      maxDistanceKm: input.maxDistanceKm,
      lat: input.lat ?? requester.lat,
      lng: input.lng ?? requester.lng,
      status: "open",
      skills,
      isSynthetic: requester.isSynthetic,
      createdAt: now,
      updatedAt: now,
    };
    await repo.createOrder(order);
    return toOrderDto(order, []);
  }

  async list(actor: Actor): Promise<OrderDto[]> {
    const { repo } = this.deps;
    const [orders, sent] = await Promise.all([
      repo.listOrdersByRequester(actor.entrepreneurId, 100),
      repo.listRequestsForEntrepreneur(actor.entrepreneurId, "requester"),
    ]);
    const byOrder = new Map<string, RequestRecord[]>();
    for (const r of sent) {
      const list = byOrder.get(r.orderId);
      if (list) list.push(r);
      else byOrder.set(r.orderId, [r]);
    }
    return orders.map((o) => toOrderDto(o, byOrder.get(o.id) ?? []));
  }

  async getOwned(actor: Actor, id: string): Promise<OrderRecord> {
    const order = await this.deps.repo.getOrder(id);
    // 404 rather than 403 so that order ids of other users cannot be probed.
    if (!order || order.requesterId !== actor.entrepreneurId) throw notFound("Order not found");
    return order;
  }

  async get(actor: Actor, id: string): Promise<OrderDto> {
    const order = await this.getOwned(actor, id);
    const requests = await this.deps.repo.listRequestsForOrder(order.id);
    return toOrderDto(order, requests);
  }

  async cancel(actor: Actor, id: string): Promise<OrderDto> {
    const { repo, clock } = this.deps;
    const now = clock();
    let updatedOrder!: OrderRecord;
    let requests: RequestRecord[] = [];
    await repo.transaction(async (tx) => {
      const order = await tx.getOrder(id, { forUpdate: true });
      if (!order || order.requesterId !== actor.entrepreneurId) throw notFound("Order not found");
      requests = await tx.listRequestsForOrder(order.id);
      const summary = summarizeAllocations(order.excessUnits, requests);
      if (order.status !== "open" || summary.allocatedUnits > 0) {
        throw conflict(
          summary.allocatedUnits > 0 || order.status === "matched"
            ? "This order has accepted allocations. Cancel those collaborations first."
            : `A ${order.status} order cannot be cancelled`,
        );
      }
      await tx.updateOrderStatus(order.id, "cancelled", now);
      for (const r of requests) {
        if (r.status === "pending") {
          const cancelled = await tx.updateRequest(r.id, { status: "cancelled", cancelledBy: "requester", respondedAt: now, updatedAt: now });
          Object.assign(r, cancelled);
        }
      }
      updatedOrder = { ...order, status: "cancelled", updatedAt: now };
    });
    return toOrderDto(updatedOrder, requests);
  }
}

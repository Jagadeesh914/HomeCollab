import { notFound } from "../domain/errors";
import type { Services } from "../services";
import { unauthenticated } from "../domain/errors";
import type { Actor } from "../services";
import {
  availabilitySchema,
  createOrderSchema,
  loginSchema,
  profilePatchSchema,
  ratingSchema,
  registerSchema,
  roleQuerySchema,
  sendRequestSchema,
  skillsSchema,
} from "./schemas";
import type { Route, RouteContext } from "./types";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function id(c: RouteContext, name = "id"): string {
  const v = c.params[name];
  if (!v || !UUID.test(v)) throw notFound(); // a malformed id can never match anything
  return v;
}

function actor(c: RouteContext): Actor {
  if (!c.actor) throw unauthenticated();
  return c.actor;
}

/** The full REST surface. Handlers only parse input, call a service and shape the response. */
export function buildRoutes(s: Services): Route[] {
  return [
    { method: "GET", path: "/api/health", auth: false, handler: async () => ({ body: { status: "ok" } }) },

    // ----- auth -----
    {
      method: "POST", path: "/api/auth/register", auth: false, rateLimited: true,
      handler: async (c) => {
        const { token, me } = await s.auth.register(registerSchema.parse(c.body));
        return { status: 201, body: { me }, session: token };
      },
    },
    {
      method: "POST", path: "/api/auth/login", auth: false, rateLimited: true,
      handler: async (c) => {
        const input = loginSchema.parse(c.body);
        const { token, me } = await s.auth.login(input.email, input.password);
        return { body: { me }, session: token };
      },
    },
    { method: "POST", path: "/api/auth/logout", auth: false, handler: async () => ({ status: 204, session: null }) },
    {
      method: "GET", path: "/api/auth/me", auth: true,
      handler: async (c) => {
        const a = actor(c);
        return { body: { me: await s.auth.me(a.userId, a.entrepreneurId) } };
      },
    },

    // ----- profile, skills, availability -----
    { method: "GET", path: "/api/profile", auth: true, handler: async (c) => ({ body: { profile: await s.profile.get(actor(c)) } }) },
    {
      method: "PATCH", path: "/api/profile", auth: true,
      handler: async (c) => ({ body: { profile: await s.profile.update(actor(c), profilePatchSchema.parse(c.body)) } }),
    },
    {
      method: "PUT", path: "/api/profile/skills", auth: true,
      handler: async (c) => ({ body: { skills: await s.profile.setSkills(actor(c), skillsSchema.parse(c.body).skills) } }),
    },
    {
      method: "GET", path: "/api/profile/availability", auth: true,
      handler: async (c) => ({ body: { slots: await s.profile.getAvailability(actor(c)) } }),
    },
    {
      method: "PUT", path: "/api/profile/availability", auth: true,
      handler: async (c) => ({ body: { slots: await s.profile.setAvailability(actor(c), availabilitySchema.parse(c.body).slots) } }),
    },
    { method: "GET", path: "/api/skills", auth: true, handler: async () => ({ body: { skills: await s.profile.skillCatalog() } }) },

    // ----- orders and recommendations -----
    { method: "GET", path: "/api/orders", auth: true, handler: async (c) => ({ body: { orders: await s.orders.list(actor(c)) } }) },
    {
      method: "POST", path: "/api/orders", auth: true,
      handler: async (c) => {
        const i = createOrderSchema.parse(c.body);
        const order = await s.orders.create(actor(c), { ...i, windowStart: new Date(i.windowStart), windowEnd: new Date(i.windowEnd) });
        return { status: 201, body: { order } };
      },
    },
    { method: "GET", path: "/api/orders/:id", auth: true, handler: async (c) => ({ body: { order: await s.orders.get(actor(c), id(c)) } }) },
    { method: "POST", path: "/api/orders/:id/cancel", auth: true, handler: async (c) => ({ body: { order: await s.orders.cancel(actor(c), id(c)) } }) },
    {
      method: "POST", path: "/api/orders/:id/recommendations", auth: true,
      handler: async (c) => ({ status: 201, body: { run: await s.recommendations.run(actor(c), id(c)) } }),
    },
    {
      method: "GET", path: "/api/orders/:id/recommendations/latest", auth: true,
      handler: async (c) => ({ body: { run: await s.recommendations.latest(actor(c), id(c)) } }),
    },
    {
      method: "POST", path: "/api/orders/:id/requests", auth: true,
      handler: async (c) => ({ status: 201, body: { collaboration: await s.collaborations.sendRequest(actor(c), id(c), sendRequestSchema.parse(c.body)) } }),
    },

    // ----- collaborations and ratings -----
    {
      method: "GET", path: "/api/collaborations", auth: true,
      handler: async (c) => ({ body: { collaborations: await s.collaborations.list(actor(c), roleQuerySchema.parse(c.query["role"])) } }),
    },
    { method: "GET", path: "/api/collaborations/:id", auth: true, handler: async (c) => ({ body: { collaboration: await s.collaborations.one(actor(c), id(c)) } }) },
    { method: "POST", path: "/api/collaborations/:id/accept", auth: true, handler: async (c) => ({ body: { collaboration: await s.collaborations.accept(actor(c), id(c)) } }) },
    { method: "POST", path: "/api/collaborations/:id/reject", auth: true, handler: async (c) => ({ body: { collaboration: await s.collaborations.reject(actor(c), id(c)) } }) },
    { method: "POST", path: "/api/collaborations/:id/cancel", auth: true, handler: async (c) => ({ body: { collaboration: await s.collaborations.cancel(actor(c), id(c)) } }) },
    { method: "POST", path: "/api/collaborations/:id/complete", auth: true, handler: async (c) => ({ body: { collaboration: await s.collaborations.complete(actor(c), id(c)) } }) },
    {
      method: "POST", path: "/api/collaborations/:id/ratings", auth: true,
      handler: async (c) => ({ status: 201, body: { collaboration: await s.collaborations.rate(actor(c), id(c), ratingSchema.parse(c.body)) } }),
    },

    // ----- analytics -----
    { method: "GET", path: "/api/analytics/summary", auth: true, handler: async (c) => ({ body: { analytics: await s.analytics.summary(actor(c)) } }) },
  ];
}

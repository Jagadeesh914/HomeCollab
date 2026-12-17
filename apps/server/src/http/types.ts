import type { Actor } from "../services";

export type HttpMethod = "GET" | "POST" | "PATCH" | "PUT" | "DELETE";

/** Framework-neutral request. The Express adapter builds this; tests build it directly. */
export interface ApiRequest {
  method: string;
  /** Path without the query string, e.g. /api/orders/123. */
  path: string;
  query: Record<string, string>;
  /** Header names lower-cased. */
  headers: Record<string, string | undefined>;
  body: unknown;
  ip: string;
}

export interface ApiResponse {
  status: number;
  body?: unknown;
  headers: Record<string, string | string[]>;
}

export interface RouteContext {
  req: ApiRequest;
  params: Record<string, string>;
  query: Record<string, string>;
  body: unknown;
  actor: Actor | null;
}

export interface HandlerResult {
  status?: number;
  body?: unknown;
  /** Token to store in the session cookie, or null to clear it. */
  session?: string | null;
}

export interface Route {
  method: HttpMethod;
  /** Pattern with :params, e.g. /api/orders/:id/requests. */
  path: string;
  auth: boolean;
  /** Apply the strict per-IP limiter (used for sign-in / sign-up). */
  rateLimited?: boolean;
  handler: (c: RouteContext) => Promise<HandlerResult>;
}

import type { ApiRequest, ApiResponse } from "./types";

/** The few Express request fields we read (structural type, so this file needs no Express import). */
export interface ExpressLikeRequest {
  method: string;
  originalUrl: string;
  headers: Record<string, string | string[] | undefined>;
  body: unknown;
  ip?: string | undefined;
  query: Record<string, unknown>;
}

export interface ExpressLikeResponse {
  setHeader(name: string, value: string | string[]): unknown;
  status(code: number): unknown;
  json(body: unknown): unknown;
  end(): unknown;
}

/** Maps an Express request to the framework-neutral ApiRequest. */
export function toApiRequest(req: ExpressLikeRequest): ApiRequest {
  const headers: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(req.headers)) headers[k.toLowerCase()] = Array.isArray(v) ? v.join(", ") : v;
  const query: Record<string, string> = {};
  for (const [k, v] of Object.entries(req.query ?? {})) {
    const first = Array.isArray(v) ? v[0] : v;
    if (typeof first === "string") query[k] = first;
  }
  return {
    method: req.method,
    path: (req.originalUrl ?? "").split("?")[0] ?? "",
    query,
    headers,
    body: req.body,
    ip: req.ip ?? "unknown",
  };
}

/** Writes an ApiResponse to an Express response. */
export function sendApiResponse(res: ExpressLikeResponse, out: ApiResponse): void {
  for (const [name, value] of Object.entries(out.headers)) res.setHeader(name, value);
  res.status(out.status);
  if (out.body === undefined) res.end();
  else res.json(out.body);
}


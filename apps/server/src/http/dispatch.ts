import { ZodError } from "zod";
import { RateLimiter } from "../auth/rateLimit";
import { verifyToken, type TokenPayload } from "../auth/token";
import { AppError, tooManyRequests, unauthenticated } from "../domain/errors";
import { clearSessionCookie, parseCookies, SESSION_COOKIE, sessionCookie, type SameSite } from "./cookies";
import type { ApiRequest, ApiResponse, Route } from "./types";

export interface DispatcherOptions {
  routes: Route[];
  jwtSecret: string;
  tokenTtlSeconds: number;
  clock: () => Date;
  /** Origins allowed to make state-changing requests (same-host requests are always allowed). */
  allowedOrigins: string[];
  secureCookies: boolean;
  cookieSameSite?: SameSite;
  authAttemptsPerMinute?: number;
  verifySession?: (claims: TokenPayload) => Promise<boolean>;
  logError?: (err: unknown) => void;
}

const SECURITY_HEADERS: Record<string, string> = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "no-referrer",
  "Cache-Control": "no-store",
  "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
};

interface Compiled extends Route {
  regex: RegExp;
  keys: string[];
}

function compile(route: Route): Compiled {
  const keys: string[] = [];
  const pattern = route.path
    .split("/")
    .map((seg) => {
      if (seg.startsWith(":")) {
        keys.push(seg.slice(1));
        return "([^/]+)";
      }
      return seg.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    })
    .join("/");
  return { ...route, regex: new RegExp(`^${pattern}/?$`), keys };
}

function originAllowed(req: ApiRequest, allowed: string[]): boolean {
  const origin = req.headers["origin"];
  if (!origin) return true; // non-browser clients (curl, tests) send no Origin
  if (allowed.includes(origin)) return true;
  try {
    return new URL(origin).host === req.headers["host"];
  } catch {
    return false;
  }
}

function errorBody(code: string, message: string, details?: unknown) {
  return { error: { code, message, ...(details !== undefined ? { details } : {}) } };
}

export function createDispatcher(opts: DispatcherOptions) {
  const compiled = opts.routes.map(compile);
  const authLimiter = new RateLimiter(60_000, opts.authAttemptsPerMinute ?? 20);

  return async function dispatch(req: ApiRequest): Promise<ApiResponse> {
    const headers: Record<string, string | string[]> = { ...SECURITY_HEADERS };
    const respond = (status: number, body?: unknown): ApiResponse => {
      if (body !== undefined) headers["Content-Type"] = "application/json; charset=utf-8";
      return { status, body, headers };
    };

    try {
      const method = req.method.toUpperCase();
      const pathMatches = compiled.filter((r) => r.regex.test(req.path));
      const route = pathMatches.find((r) => r.method === method);
      if (!route) {
        if (pathMatches.length > 0) {
          headers["Allow"] = pathMatches.map((r) => r.method).join(", ");
          return respond(405, errorBody("METHOD_NOT_ALLOWED", "Method not allowed"));
        }
        return respond(404, errorBody("NOT_FOUND", "Not found"));
      }

      if (method !== "GET" && method !== "HEAD" && !originAllowed(req, opts.allowedOrigins)) {
        return respond(403, errorBody("FORBIDDEN", "Cross-origin request blocked"));
      }

      const nowMs = opts.clock().getTime();
      if (route.rateLimited) {
        const verdict = authLimiter.hit(`${req.ip}:${route.path}`, nowMs);
        if (!verdict.allowed) throw tooManyRequests(verdict.retryAfterSeconds);
      }

      const cookies = parseCookies(req.headers["cookie"]);
      const bearer = req.headers["authorization"]?.startsWith("Bearer ") ? req.headers["authorization"].slice(7) : undefined;
      let claims = verifyToken(cookies[SESSION_COOKIE] ?? bearer, opts.jwtSecret, nowMs);
      if (claims && opts.verifySession && !(await opts.verifySession(claims))) {
        claims = null;
      }
      if (route.auth && !claims) throw unauthenticated();

      const match = route.regex.exec(req.path)!;
      const params: Record<string, string> = {};
      route.keys.forEach((k, i) => (params[k] = decodeURIComponent(match[i + 1]!)));

      const result = await route.handler({
        req,
        params,
        query: req.query,
        body: req.body,
        actor: claims ? { userId: claims.sub, entrepreneurId: claims.eid } : null,
      });

      if (result.session === null) headers["Set-Cookie"] = clearSessionCookie(opts.secureCookies, opts.cookieSameSite);
      else if (typeof result.session === "string") {
        headers["Set-Cookie"] = sessionCookie(result.session, {
          maxAgeSeconds: opts.tokenTtlSeconds,
          secure: opts.secureCookies,
          sameSite: opts.cookieSameSite,
        });
      }
      const status = result.status ?? 200;
      return respond(status, status === 204 ? undefined : result.body);
    } catch (err) {
      if (err instanceof AppError) {
        const details = err.details as { retryAfterSeconds?: number } | undefined;
        if (err.status === 429 && details?.retryAfterSeconds) headers["Retry-After"] = String(details.retryAfterSeconds);
        return respond(err.status, errorBody(err.code, err.message, err.status === 429 ? undefined : err.details));
      }
      if (err instanceof ZodError) {
        const details = err.issues.map((i) => ({ path: i.path.join("."), message: i.message }));
        return respond(400, errorBody("VALIDATION_ERROR", "Some fields are invalid", details));
      }
      (opts.logError ?? console.error)(err);
      return respond(500, errorBody("INTERNAL", "Something went wrong on our side. Please try again."));
    }
  };
}

export type Dispatch = ReturnType<typeof createDispatcher>;

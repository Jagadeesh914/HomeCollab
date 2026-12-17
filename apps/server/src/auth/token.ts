import { createHmac, timingSafeEqual } from "node:crypto";

/** Minimal HS256 signed token (JWT-compatible layout) so no extra dependency is needed. */
export interface TokenPayload {
  /** User id. */
  sub: string;
  /** Entrepreneur id. */
  eid: string;
  iat: number;
  exp: number;
}

const b64url = (input: Buffer | string) => Buffer.from(input).toString("base64url");
const HEADER = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));

function sign(data: string, secret: string): Buffer {
  return createHmac("sha256", secret).update(data).digest();
}

export function signToken(
  claims: { sub: string; eid: string },
  secret: string,
  ttlSeconds: number,
  nowMs: number,
): string {
  const iat = Math.floor(nowMs / 1000);
  const payload: TokenPayload = { ...claims, iat, exp: iat + ttlSeconds };
  const body = `${HEADER}.${b64url(JSON.stringify(payload))}`;
  return `${body}.${b64url(sign(body, secret))}`;
}

export function verifyToken(token: string | undefined, secret: string, nowMs: number): TokenPayload | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [header, payload, signature] = parts as [string, string, string];
  if (header !== HEADER) return null;
  const expected = sign(`${header}.${payload}`, secret);
  const given = Buffer.from(signature, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as TokenPayload;
    if (typeof claims.sub !== "string" || typeof claims.eid !== "string" || typeof claims.exp !== "number") return null;
    if (claims.exp <= Math.floor(nowMs / 1000)) return null;
    return claims;
  } catch {
    return null;
  }
}

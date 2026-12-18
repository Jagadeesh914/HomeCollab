export const SESSION_COOKIE = "hc_session";

export type SameSite = "Lax" | "None" | "Strict";

export function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i < 0) continue;
    const name = part.slice(0, i).trim();
    const value = part.slice(i + 1).trim();
    if (!name) continue;
    try {
      out[name] = decodeURIComponent(value);
    } catch {
      out[name] = value;
    }
  }
  return out;
}

export interface CookieOptions {
  maxAgeSeconds: number;
  secure: boolean;
  sameSite?: SameSite;
}

function cookieAttributes(secure: boolean, sameSite: SameSite): string {
  // Browsers reject SameSite=None cookies unless the Secure attribute is also present.
  const useSecure = secure || sameSite === "None";
  return `Path=/; HttpOnly; SameSite=${sameSite}${useSecure ? "; Secure" : ""}`;
}

/** HttpOnly session cookie; uses SameSite=None; Secure when frontend and API are cross-site HTTPS origins. */
export function sessionCookie(token: string, { maxAgeSeconds, secure, sameSite = "Lax" }: CookieOptions): string {
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; ${cookieAttributes(secure, sameSite)}; Max-Age=${maxAgeSeconds}`;
}

export function clearSessionCookie(secure: boolean, sameSite: SameSite = "Lax"): string {
  return `${SESSION_COOKIE}=; ${cookieAttributes(secure, sameSite)}; Max-Age=0`;
}

import { randomBytes } from "node:crypto";
import path from "node:path";
import { z } from "zod";
import type { SameSite } from "./http/cookies";

const SAME_SITE_MAP: Record<"lax" | "none" | "strict", SameSite> = {
  lax: "Lax",
  none: "None",
  strict: "Strict",
};

function isExternalHttpsOrigin(origin: string): boolean {
  try {
    const u = new URL(origin);
    return u.protocol === "https:" && u.hostname !== "localhost" && u.hostname !== "127.0.0.1" && u.hostname !== "[::1]";
  } catch {
    return false;
  }
}

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  DATABASE_URL: z.string().optional(),
  JWT_SECRET: z.string().optional(),
  TOKEN_TTL_SECONDS: z.coerce.number().int().min(60).default(7 * 24 * 3600),
  ALLOWED_ORIGINS: z.string().default("http://localhost:5173"),
  COOKIE_SECURE: z.enum(["true", "false"]).optional(),
  COOKIE_SAME_SITE: z.enum(["lax", "none", "strict"]).optional(),
  TRUST_PROXY: z.enum(["true", "false"]).default("false"),
  WEB_DIST: z.string().optional(),
  APP_URL: z.string().optional(),
  EMAIL_WEBHOOK_URL: z.string().optional(),
  EMAIL_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().optional(),
});

export interface AppConfig {
  nodeEnv: "development" | "test" | "production";
  port: number;
  databaseUrl: string | undefined;
  jwtSecret: string;
  tokenTtlSeconds: number;
  allowedOrigins: string[];
  secureCookies: boolean;
  cookieSameSite: SameSite;
  trustProxy: boolean;
  webDist: string;
  appUrl: string;
  emailWebhookUrl: string | undefined;
  emailApiKey: string | undefined;
  emailFrom: string;
  warnings: string[];
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env, cwd = process.cwd()): AppConfig {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => `  ${i.path.join(".")}: ${i.message}`);
    throw new Error(`Invalid environment configuration:\n${lines.join("\n")}`);
  }
  const e = parsed.data;
  const production = e.NODE_ENV === "production";
  const warnings: string[] = [];

  let jwtSecret = e.JWT_SECRET;
  if (!jwtSecret || jwtSecret.length < 32) {
    if (production) throw new Error("JWT_SECRET must be set to a random string of at least 32 characters in production.");
    jwtSecret = randomBytes(32).toString("hex");
    warnings.push("JWT_SECRET is missing or shorter than 32 characters; using a temporary secret (everyone is signed out on each restart).");
  }
  const allowedOrigins = e.ALLOWED_ORIGINS.split(",").map((s) => s.trim().replace(/\/+$/, "")).filter(Boolean);
  const secureCookies = e.COOKIE_SECURE ? e.COOKIE_SECURE === "true" : production;
  const hasExternalHttpsOrigin = allowedOrigins.some(isExternalHttpsOrigin);
  if (e.COOKIE_SAME_SITE === "none" && !secureCookies) {
    throw new Error("COOKIE_SAME_SITE=none requires secure cookies (NODE_ENV=production or COOKIE_SECURE=true).");
  }
  if (!secureCookies && hasExternalHttpsOrigin) {
    warnings.push("ALLOWED_ORIGINS includes external HTTPS origins while secureCookies is false; cross-site browsers require NODE_ENV=production or COOKIE_SECURE=true for session cookies.");
  }
  const cookieSameSite: SameSite = e.COOKIE_SAME_SITE
    ? SAME_SITE_MAP[e.COOKIE_SAME_SITE]
    : secureCookies && hasExternalHttpsOrigin
      ? "None"
      : "Lax";
  const appUrl = (e.APP_URL?.trim() || allowedOrigins[0] || `http://localhost:${e.PORT}`).replace(/\/+$/, "");
  const emailWebhookUrl = e.EMAIL_WEBHOOK_URL?.trim() || undefined;
  if (production && !emailWebhookUrl) {
    warnings.push("EMAIL_WEBHOOK_URL is not set; email verification and password reset emails will not be delivered externally.");
  }

  return {
    nodeEnv: e.NODE_ENV,
    port: e.PORT,
    databaseUrl: e.DATABASE_URL,
    jwtSecret,
    tokenTtlSeconds: e.TOKEN_TTL_SECONDS,
    allowedOrigins,
    secureCookies,
    cookieSameSite,
    trustProxy: e.TRUST_PROXY === "true",
    webDist: path.resolve(cwd, e.WEB_DIST ?? "../web/dist"),
    appUrl,
    emailWebhookUrl,
    emailApiKey: e.EMAIL_API_KEY?.trim() || undefined,
    emailFrom: e.EMAIL_FROM?.trim() || "no-reply@homecollab.local",
    warnings,
  };
}

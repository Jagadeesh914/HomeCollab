import { randomBytes } from "node:crypto";
import path from "node:path";
import { z } from "zod";

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  DATABASE_URL: z.string().optional(),
  JWT_SECRET: z.string().optional(),
  TOKEN_TTL_SECONDS: z.coerce.number().int().min(60).default(7 * 24 * 3600),
  ALLOWED_ORIGINS: z.string().default("http://localhost:5173"),
  COOKIE_SECURE: z.enum(["true", "false"]).optional(),
  TRUST_PROXY: z.enum(["true", "false"]).default("false"),
  WEB_DIST: z.string().optional(),
});

export interface AppConfig {
  nodeEnv: "development" | "test" | "production";
  port: number;
  databaseUrl: string | undefined;
  jwtSecret: string;
  tokenTtlSeconds: number;
  allowedOrigins: string[];
  secureCookies: boolean;
  trustProxy: boolean;
  webDist: string;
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
  return {
    nodeEnv: e.NODE_ENV,
    port: e.PORT,
    databaseUrl: e.DATABASE_URL,
    jwtSecret,
    tokenTtlSeconds: e.TOKEN_TTL_SECONDS,
    allowedOrigins: e.ALLOWED_ORIGINS.split(",").map((s) => s.trim()).filter(Boolean),
    secureCookies: e.COOKIE_SECURE ? e.COOKIE_SECURE === "true" : production,
    trustProxy: e.TRUST_PROXY === "true",
    webDist: path.resolve(cwd, e.WEB_DIST ?? "../web/dist"),
    warnings,
  };
}

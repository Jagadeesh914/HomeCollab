import { createMailer, type EmailSender } from "./auth/mailer";
import { createDispatcher } from "./http/dispatch";
import { buildRoutes } from "./http/routes";
import type { Repo } from "./domain/repo";
import { createServices } from "./services";
import type { AppConfig } from "./config";

/** Wires repository -> services -> routes -> dispatcher. No framework or database specifics. */
export function createApi(
  repo: Repo,
  config: Pick<AppConfig, "jwtSecret" | "tokenTtlSeconds" | "allowedOrigins" | "secureCookies"> &
    Partial<Pick<AppConfig, "nodeEnv" | "appUrl" | "emailWebhookUrl" | "emailApiKey" | "emailFrom" | "cookieSameSite">>,
  clock: () => Date = () => new Date(),
  opts: { mailer?: EmailSender } = {},
) {
  const mailer =
    opts.mailer ??
    createMailer({
      nodeEnv: config.nodeEnv ?? "development",
      webhookUrl: config.emailWebhookUrl,
      apiKey: config.emailApiKey,
      from: config.emailFrom,
    });
  const services = createServices({
    repo,
    clock,
    jwtSecret: config.jwtSecret,
    tokenTtlSeconds: config.tokenTtlSeconds,
    mailer,
    appUrl: config.appUrl ?? config.allowedOrigins[0],
  });
  const dispatch = createDispatcher({
    routes: buildRoutes(services),
    jwtSecret: config.jwtSecret,
    tokenTtlSeconds: config.tokenTtlSeconds,
    clock,
    allowedOrigins: config.allowedOrigins,
    secureCookies: config.secureCookies,
    cookieSameSite: config.cookieSameSite,
    verifySession: (claims) => services.auth.verifySession(claims.sub, claims.sv),
  });
  return { services, dispatch };
}

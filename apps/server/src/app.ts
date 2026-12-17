import { createDispatcher } from "./http/dispatch";
import { buildRoutes } from "./http/routes";
import type { Repo } from "./domain/repo";
import { createServices } from "./services";
import type { AppConfig } from "./config";

/** Wires repository -> services -> routes -> dispatcher. No framework or database specifics. */
export function createApi(repo: Repo, config: Pick<AppConfig, "jwtSecret" | "tokenTtlSeconds" | "allowedOrigins" | "secureCookies">, clock: () => Date = () => new Date()) {
  const services = createServices({ repo, clock, jwtSecret: config.jwtSecret, tokenTtlSeconds: config.tokenTtlSeconds });
  const dispatch = createDispatcher({
    routes: buildRoutes(services),
    jwtSecret: config.jwtSecret,
    tokenTtlSeconds: config.tokenTtlSeconds,
    clock,
    allowedOrigins: config.allowedOrigins,
    secureCookies: config.secureCookies,
  });
  return { services, dispatch };
}

import { AnalyticsService } from "./analytics";
import { AuthService } from "./auth";
import { CollaborationService } from "./collaborations";
import type { ServiceDeps } from "./context";
import { OrderService } from "./orders";
import { ProfileService } from "./profile";
import { RecommendationService } from "./recommendations";

export interface Services {
  auth: AuthService;
  profile: ProfileService;
  orders: OrderService;
  recommendations: RecommendationService;
  collaborations: CollaborationService;
  analytics: AnalyticsService;
}

export function createServices(deps: ServiceDeps): Services {
  const orders = new OrderService(deps);
  return {
    auth: new AuthService(deps),
    profile: new ProfileService(deps),
    orders,
    recommendations: new RecommendationService(deps, orders),
    collaborations: new CollaborationService(deps, orders),
    analytics: new AnalyticsService(deps),
  };
}

export type { Actor, ServiceDeps } from "./context";

import { AnalyticsService } from "./analytics";
import { AuthService } from "./auth";
import { CollaborationService } from "./collaborations";
import type { ServiceDeps } from "./context";
import { NotificationService } from "./notifications";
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
  notifications: NotificationService;
}

export function createServices(deps: ServiceDeps): Services {
  const notifications = new NotificationService(deps);
  const orders = new OrderService(deps);
  return {
    auth: new AuthService(deps, notifications),
    profile: new ProfileService(deps),
    orders,
    recommendations: new RecommendationService(deps, orders),
    collaborations: new CollaborationService(deps, orders, notifications),
    analytics: new AnalyticsService(deps),
    notifications,
  };
}

export type { Actor, ServiceDeps } from "./context";

import type {
  AnalyticsDto, AuthNoticeDto, AvailabilitySlotDto, CollaborationDto, MeDto, NotificationDto,
  OrderDto, ProfileDto, RecommendationRunDto, SplitPlanDto, ApiErrorBody,
} from "@homecollab/shared";

const BASE = ((import.meta.env.VITE_API_URL as string | undefined) ?? "").trim().replace(/\/+$/, "");

export interface FieldIssue {
  path: string;
  message: string;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
  }
  /** Field-level problems from the server's validation, keyed by field name. */
  get fields(): Record<string, string> {
    const out: Record<string, string> = {};
    if (Array.isArray(this.details)) for (const d of this.details as FieldIssue[]) if (d.path && !out[d.path]) out[d.path] = d.message;
    return out;
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${BASE}/api${path}`, {
      method,
      credentials: "include",
      headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, "NETWORK", "Cannot reach the server. Check your connection and try again.");
  }
  if (res.status === 204) return undefined as T;
  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    /* non-JSON body */
  }
  if (!res.ok) {
    const e = (data as ApiErrorBody | null)?.error;
    throw new ApiError(res.status, e?.code ?? "ERROR", e?.message ?? `Request failed (${res.status})`, e?.details);
  }
  return data as T;
}

export interface RegisterBody {
  email: string; password: string; businessName: string; ownerName: string; city: string; lat: number; lng: number; capacityUnits: number;
}
export type ProfilePatch = Partial<Pick<ProfileDto, "businessName" | "ownerName" | "bio" | "city" | "lat" | "lng" | "capacityUnits" | "committedUnits" | "openToCollab" | "declaredExperienceOrders">>;
export interface CreateOrderBody {
  title: string; description: string; demandUnits: number; ownCapacityUnits?: number; windowStart: string; windowEnd: string;
  preparationHours: number; maxDistanceKm: number; skills: string[];
}

export const api = {
  register: (b: RegisterBody) => request<{ me: MeDto }>("POST", "/auth/register", b),
  login: (email: string, password: string) => request<{ me: MeDto }>("POST", "/auth/login", { email, password }),
  logout: () => request<void>("POST", "/auth/logout"),
  me: () => request<{ me: MeDto }>("GET", "/auth/me"),
  verifyEmail: (token: string) => request<{ verified: boolean }>("POST", "/auth/verify-email", { token }),
  resendVerification: (email?: string) => request<AuthNoticeDto>("POST", "/auth/resend-verification", email ? { email } : {}),
  forgotPassword: (email: string) => request<AuthNoticeDto>("POST", "/auth/forgot-password", { email }),
  resetPassword: (token: string, password: string) => request<{ message: string }>("POST", "/auth/reset-password", { token, password }),

  profile: () => request<{ profile: ProfileDto }>("GET", "/profile"),
  updateProfile: (p: ProfilePatch) => request<{ profile: ProfileDto }>("PATCH", "/profile", p),
  setSkills: (skills: string[]) => request<{ skills: string[] }>("PUT", "/profile/skills", { skills }),
  availability: () => request<{ slots: AvailabilitySlotDto[] }>("GET", "/profile/availability"),
  setAvailability: (slots: AvailabilitySlotDto[]) => request<{ slots: AvailabilitySlotDto[] }>("PUT", "/profile/availability", { slots }),
  skillCatalog: () => request<{ skills: string[] }>("GET", "/skills"),

  orders: () => request<{ orders: OrderDto[] }>("GET", "/orders"),
  order: (id: string) => request<{ order: OrderDto }>("GET", `/orders/${id}`),
  createOrder: (b: CreateOrderBody) => request<{ order: OrderDto }>("POST", "/orders", b),
  cancelOrder: (id: string) => request<{ order: OrderDto }>("POST", `/orders/${id}/cancel`),
  runRecommendations: (id: string) => request<{ run: RecommendationRunDto }>("POST", `/orders/${id}/recommendations`),
  latestRecommendations: (id: string) => request<{ run: RecommendationRunDto }>("GET", `/orders/${id}/recommendations/latest`),
  planSplit: (id: string) => request<{ plan: SplitPlanDto }>("POST", `/orders/${id}/split-plan`),
  allocateSplit: (id: string, b: { runId: string; message: string; allocations: Array<{ partnerId: string; quantityUnits: number }> }) =>
    request<{ collaborations: CollaborationDto[] }>("POST", `/orders/${id}/allocations`, b),
  reassignOrder: (id: string, message = "") =>
    request<{ plan: SplitPlanDto; created: CollaborationDto[] }>("POST", `/orders/${id}/reassign`, { message }),
  sendRequest: (orderId: string, b: { partnerId: string; runId: string; message: string; quantityUnits?: number }) =>
    request<{ collaboration: CollaborationDto }>("POST", `/orders/${orderId}/requests`, b),

  collaborations: (role: "requester" | "partner" | "all" = "all") => request<{ collaborations: CollaborationDto[] }>("GET", `/collaborations?role=${role}`),
  collabAction: (id: string, action: "accept" | "reject" | "start" | "cancel" | "complete") =>
    request<{ collaboration: CollaborationDto }>("POST", `/collaborations/${id}/${action}`),
  rate: (id: string, stars: number, comment: string) => request<{ collaboration: CollaborationDto }>("POST", `/collaborations/${id}/ratings`, { stars, comment }),

  notifications: () => request<{ notifications: NotificationDto[]; unreadCount: number }>("GET", "/notifications"),
  markNotificationRead: (id: string) => request<{ notification: NotificationDto }>("POST", `/notifications/${id}/read`),
  markAllNotificationsRead: () => request<{ markedRead: number }>("POST", "/notifications/read-all"),

  analytics: () => request<{ analytics: AnalyticsDto }>("GET", "/analytics/summary"),
};

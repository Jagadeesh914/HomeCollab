/**
 * Types and constants shared by the API server and the web app.
 * Types only (plus small constants): safe to import from the browser.
 */
import type { Explanation, FactorKey, FactorScores, MatchStatus, FeasibilityReason } from "@homecollab/matching-engine";

export type { Explanation, FactorKey, FactorScores, MatchStatus, FeasibilityReason };

export const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;

export type OrderStatus = "open" | "matched" | "fulfilled" | "cancelled";
export type RequestStatus = "pending" | "accepted" | "in_progress" | "rejected" | "cancelled" | "completed";
export type CancelledBy = "requester" | "partner" | "system";
export type CollaborationAction = "accept" | "reject" | "start" | "cancel" | "complete" | "rate";

/** Preset locations (approximate city-centre coordinates) used by the sign-up form and demo data. */
export const CITY_PRESETS = [
  { name: "Guntur", lat: 16.3067, lng: 80.4365 },
  { name: "Vijayawada", lat: 16.5062, lng: 80.648 },
  { name: "Tenali", lat: 16.243, lng: 80.64 },
  { name: "Mangalagiri", lat: 16.43, lng: 80.568 },
  { name: "Amaravati", lat: 16.573, lng: 80.3575 },
  { name: "Narasaraopet", lat: 16.2352, lng: 80.049 },
] as const;

/** Suggested product / skill names. Users may add their own. */
export const SKILL_SUGGESTIONS = [
  "cake baking",
  "decoration",
  "eggless baking",
  "cookies",
  "sweets",
  "savouries",
  "tiffin meals",
  "catering",
  "pickles",
  "chocolates",
] as const;

// ---------- API error envelope ----------
export interface ApiErrorBody {
  error: { code: string; message: string; details?: unknown };
}

// ---------- Auth / profile ----------
export interface ReliabilityDto {
  /** Bayesian-smoothed reliability R_i in [0,1]. */
  score: number;
  ratingCount: number;
  /** Plain average of star ratings, null when unrated. */
  averageStars: number | null;
}

export interface ProfileDto {
  id: string;
  email: string;
  businessName: string;
  ownerName: string;
  bio: string;
  city: string;
  lat: number;
  lng: number;
  utcOffsetMinutes: number;
  capacityUnits: number;
  committedUnits: number;
  availableCapacity: number;
  workloadRatio: number;
  openToCollab: boolean;
  declaredExperienceOrders: number;
  completedCollaborations: number;
  skills: string[];
  reliability: ReliabilityDto;
  isSynthetic: boolean;
}

export interface MeDto {
  userId: string;
  entrepreneurId: string;
  email: string;
  emailVerified: boolean;
  businessName: string;
  ownerName: string;
  isSynthetic: boolean;
}

export interface AuthNoticeDto {
  message: string;
  deliveryMode?: "webhook" | "dev-log" | "unconfigured";
}

export interface AvailabilitySlotDto {
  /** 0 = Monday ... 6 = Sunday, in the entrepreneur's local time. */
  weekday: number;
  /** Minutes after local midnight, 0-1439. */
  startMinute: number;
  /** Minutes after local midnight, 1-1440 (> startMinute). */
  endMinute: number;
}

// ---------- Orders ----------
export interface OrderDto {
  id: string;
  title: string;
  description: string;
  demandUnits: number;
  ownCapacityUnits: number;
  /** E = max(0, D - C). */
  excessUnits: number;
  /** Total units currently accepted or completed across partner allocations. */
  allocatedUnits: number;
  /** Total units currently awaiting partner response in pending requests. */
  pendingUnits: number;
  /** Total units already completed across partner allocations. */
  completedUnits: number;
  /** Remaining excess units not yet accepted/completed: max(0, excessUnits - allocatedUnits). */
  remainingUnits: number;
  windowStart: string;
  windowEnd: string;
  preparationHours: number;
  maxDistanceKm: number;
  skills: string[];
  status: OrderStatus;
  createdAt: string;
  isSynthetic: boolean;
}

// ---------- Recommendations ----------
export interface RecommendationDto {
  rank: number;
  entrepreneurId: string;
  businessName: string;
  city: string;
  isSynthetic: boolean;
  /** M_i in [0,1]. */
  score: number;
  factors: FactorScores;
  contributions: FactorScores;
  explanation: Explanation;
  distanceKm: number;
  overlapHours: number;
  ratingCount: number;
  reliabilityScore: number;
  availableCapacity?: number;
  matchedSkills?: string[];
  missingSkills?: string[];
  completedCollaborations?: number;
  experienceScore?: number;
  /** Status of an existing active request to this entrepreneur for this order. */
  requestStatus: RequestStatus | null;
}

export interface RecommendationRunDto {
  runId: string;
  orderId: string;
  createdAt: string;
  engineVersion: string;
  status: MatchStatus;
  excessUnits: number;
  diagnostics: {
    evaluated: number;
    feasible: number;
    rejectedByReason: Record<FeasibilityReason, number>;
  };
  durationMs: number;
  recommendations: RecommendationDto[];
}

export type SplitMatchStatus =
  | "COLLABORATION_NOT_REQUIRED"
  | "FULL_ALLOCATION"
  | "PARTIAL_ALLOCATION"
  | "NO_SUITABLE_COLLABORATOR";

export interface SplitAllocationDto {
  rank: number;
  entrepreneurId: string;
  businessName: string;
  city: string;
  isSynthetic: boolean;
  allocatedUnits: number;
  availableCapacity: number;
  score: number;
  factors: FactorScores;
  contributions: FactorScores;
  explanation: Explanation;
  distanceKm: number;
  overlapHours: number;
  ratingCount: number;
  reliabilityScore: number;
  matchedSkills?: string[];
  missingSkills?: string[];
  completedCollaborations?: number;
  experienceScore?: number;
  requestStatus: RequestStatus | null;
}

export interface SplitPlanDto {
  runId: string;
  orderId: string;
  createdAt: string;
  engineVersion: string;
  status: SplitMatchStatus;
  excessUnits: number;
  targetUnits: number;
  allocatedUnits: number;
  remainingUnits: number;
  totalEligibleCapacity: number;
  shortfallReason: string | null;
  diagnostics: {
    evaluated: number;
    feasible: number;
    rejectedByReason: Record<FeasibilityReason, number>;
  };
  durationMs: number;
  allocations: SplitAllocationDto[];
}

// ---------- Collaborations ----------
export interface RatingDto {
  stars: number;
  comment: string;
  createdAt: string;
}

export interface CounterpartDto {
  entrepreneurId: string;
  businessName: string;
  ownerName: string;
  city: string;
  isSynthetic: boolean;
  reliability: ReliabilityDto;
}

export interface CollaborationDto {
  id: string;
  orderId: string;
  orderTitle: string;
  orderExcessUnits: number;
  orderCreatorName: string;
  orderSkills: string[];
  windowStart: string;
  windowEnd: string;
  preparationHours: number;
  quantityUnits: number;
  status: RequestStatus;
  message: string;
  matchScore: number | null;
  matchRank: number | null;
  distanceKm: number | null;
  cancelledBy: CancelledBy | null;
  createdAt: string;
  respondedAt: string | null;
  acceptedAt: string | null;
  startedAt: string | null;
  completedAt: string | null;
  /** The viewer's role in this collaboration. */
  role: "requester" | "partner";
  counterpart: CounterpartDto;
  myRating: RatingDto | null;
  theirRating: RatingDto | null;
  allowedActions: CollaborationAction[];
}

export type NotificationType =
  | "incoming_request"
  | "request_accepted"
  | "request_rejected"
  | "work_started"
  | "collaboration_completed"
  | "collaboration_cancelled"
  | "reassigned"
  | "rating_received"
  | "email_verified"
  | "password_reset";

export interface NotificationDto {
  id: string;
  type: NotificationType;
  title: string;
  body: string;
  link: string | null;
  readAt: string | null;
  createdAt: string;
}

// ---------- Analytics ----------
export interface AnalyticsDto {
  orders: { total: number; open: number; matched: number; fulfilled: number; cancelled: number };
  requestsSent: { total: number; pending: number; accepted: number; inProgress: number; rejected: number; cancelled: number; completed: number };
  requestsReceived: { total: number; pending: number; accepted: number; inProgress: number; rejected: number; completed: number };
  /** Paper Eq. 14: requests ever accepted / requests sent x 100. Null when none were sent. */
  acceptanceRate: number | null;
  /** Completed collaborations / ever accepted collaborations x 100. Null when none were accepted. */
  completionRate: number | null;
  /** Paper Eq. 15: mean distance of accepted collaborations (km). Null when none. */
  averageCollaborationDistanceKm: number | null;
  /** Paper Eq. 16: mean engine matching time over this user's recommendation runs (ms). Null when none. */
  averageMatchingTimeMs: number | null;
  unitsOutsourced: number;
  unitsFulfilledAsPartner: number;
  reliability: ReliabilityDto;
  ratingDistribution: Record<"1" | "2" | "3" | "4" | "5", number>;
  recentActivity: Array<{ at: string; text: string }>;
}

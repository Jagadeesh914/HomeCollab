import type { CancelledBy, NotificationType, OrderStatus, RequestStatus } from "@homecollab/shared";

export type AuthTokenPurpose = "email_verification" | "password_reset";

export interface UserRecord {
  id: string;
  email: string;
  passwordHash: string;
  emailVerifiedAt: Date | null;
  sessionVersion: number;
  createdAt: Date;
}

export interface AuthTokenRecord {
  id: string;
  userId: string;
  purpose: AuthTokenPurpose;
  tokenHash: string;
  expiresAt: Date;
  usedAt: Date | null;
  createdAt: Date;
}

export interface EntrepreneurRecord {
  id: string;
  userId: string;
  businessName: string;
  ownerName: string;
  bio: string;
  city: string;
  lat: number;
  lng: number;
  utcOffsetMinutes: number;
  /** Production capacity per order cycle (units). */
  capacityUnits: number;
  /** Units already committed to other work. Free capacity C_i = capacity - committed. */
  committedUnits: number;
  openToCollab: boolean;
  /** Self-declared past orders (unverified); added to platform-completed collaborations. */
  declaredExperienceOrders: number;
  isSynthetic: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface SlotRecord {
  weekday: number;
  startMinute: number;
  endMinute: number;
}

export interface OrderRecord {
  id: string;
  requesterId: string;
  title: string;
  description: string;
  demandUnits: number;
  ownCapacityUnits: number;
  excessUnits: number;
  windowStart: Date;
  windowEnd: Date;
  preparationHours: number;
  maxDistanceKm: number;
  lat: number;
  lng: number;
  status: OrderStatus;
  skills: string[];
  isSynthetic: boolean;
  createdAt: Date;
  updatedAt: Date;
}

/** Recommendation as persisted (a snapshot, so what the user saw is what was logged). */
export interface StoredRecommendation {
  rank: number;
  entrepreneurId: string;
  businessName: string;
  city: string;
  isSynthetic: boolean;
  score: number;
  factors: Record<string, number>;
  contributions: Record<string, number>;
  explanation: unknown;
  distanceKm: number;
  overlapHours: number;
  ratingCount: number;
  reliabilityScore: number;
  availableCapacity?: number;
  matchedSkills?: string[];
  missingSkills?: string[];
  completedCollaborations?: number;
  experienceScore?: number;
}

export interface StoredRunResult {
  engineVersion: string;
  status: string;
  excessUnits: number;
  diagnostics: {
    evaluated: number;
    feasible: number;
    rejectedByReason: Record<string, number>;
  };
  recommendations: StoredRecommendation[];
}

export interface RunRecord {
  id: string;
  orderId: string;
  createdAt: Date;
  engineVersion: string;
  status: string;
  excessUnits: number;
  evaluated: number;
  feasible: number;
  durationMs: number;
  result: StoredRunResult;
}

export interface RequestRecord {
  id: string;
  orderId: string;
  requesterId: string;
  partnerId: string;
  runId: string | null;
  quantityUnits: number;
  message: string;
  status: RequestStatus;
  matchScore: number | null;
  matchRank: number | null;
  distanceKm: number | null;
  cancelledBy: CancelledBy | null;
  createdAt: Date;
  respondedAt: Date | null;
  acceptedAt: Date | null;
  startedAt: Date | null;
  completedAt: Date | null;
  updatedAt: Date;
}

export interface NotificationRecord {
  id: string;
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  link: string | null;
  dedupKey: string | null;
  readAt: Date | null;
  createdAt: Date;
}

export interface RatingRecord {
  id: string;
  requestId: string;
  raterId: string;
  rateeId: string;
  stars: number;
  comment: string;
  createdAt: Date;
}

export interface CandidateBundle {
  entrepreneur: EntrepreneurRecord;
  skills: string[];
  slots: SlotRecord[];
}

export interface ReliabilityAggregate {
  count: number;
  sumStars: number;
}

export interface BoundingBox {
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
}

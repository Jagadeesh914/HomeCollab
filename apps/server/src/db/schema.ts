/**
 * Drizzle table definitions. They mirror migrations/0000_init.sql, which is the source of truth for
 * CHECK constraints and partial unique indexes. Use `npm run db:migrate` (not `drizzle-kit push`)
 * so those constraints are created.
 */
import { sql } from "drizzle-orm";
import {
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type { StoredRunResult } from "../domain/types";

export const orderStatus = pgEnum("order_status", ["open", "matched", "fulfilled", "cancelled"]);
export const requestStatus = pgEnum("request_status", ["pending", "accepted", "in_progress", "rejected", "cancelled", "completed"]);
export const cancelledByEnum = pgEnum("cancelled_by", ["requester", "partner", "system"]);

const ts = (name: string) => timestamp(name, { withTimezone: true });

export const users = pgTable("users", {
  id: uuid("id").primaryKey(),
  email: text("email").notNull().unique("users_email_unique"),
  passwordHash: text("password_hash").notNull(),
  emailVerifiedAt: ts("email_verified_at"),
  sessionVersion: integer("session_version").notNull().default(1),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const authTokens = pgTable(
  "auth_tokens",
  {
    id: uuid("id").primaryKey(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    purpose: text("purpose").$type<"email_verification" | "password_reset">().notNull(),
    tokenHash: text("token_hash").notNull().unique("auth_tokens_hash_unique"),
    expiresAt: ts("expires_at").notNull(),
    usedAt: ts("used_at"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => ({ byUserPurpose: index("auth_tokens_user_purpose_idx").on(t.userId, t.purpose, t.createdAt) }),
);

export const entrepreneurs = pgTable("entrepreneurs", {
  id: uuid("id").primaryKey(),
  userId: uuid("user_id").notNull().unique("entrepreneurs_user_unique").references(() => users.id, { onDelete: "cascade" }),
  businessName: text("business_name").notNull(),
  ownerName: text("owner_name").notNull(),
  bio: text("bio").notNull().default(""),
  city: text("city").notNull(),
  lat: doublePrecision("lat").notNull(),
  lng: doublePrecision("lng").notNull(),
  utcOffsetMinutes: integer("utc_offset_minutes").notNull().default(330),
  capacityUnits: integer("capacity_units").notNull().default(0),
  committedUnits: integer("committed_units").notNull().default(0),
  openToCollab: boolean("open_to_collab").notNull().default(true),
  declaredExperienceOrders: integer("declared_experience_orders").notNull().default(0),
  isSynthetic: boolean("is_synthetic").notNull().default(false),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const skills = pgTable("skills", {
  id: uuid("id").primaryKey(),
  name: text("name").notNull().unique("skills_name_unique"),
});

export const entrepreneurSkills = pgTable(
  "entrepreneur_skills",
  {
    entrepreneurId: uuid("entrepreneur_id").notNull().references(() => entrepreneurs.id, { onDelete: "cascade" }),
    skillId: uuid("skill_id").notNull().references(() => skills.id, { onDelete: "cascade" }),
  },
  (t) => ({ pk: primaryKey({ columns: [t.entrepreneurId, t.skillId] }) }),
);

export const availabilitySlots = pgTable(
  "availability_slots",
  {
    id: uuid("id").primaryKey(),
    entrepreneurId: uuid("entrepreneur_id").notNull().references(() => entrepreneurs.id, { onDelete: "cascade" }),
    weekday: smallint("weekday").notNull(),
    startMinute: smallint("start_minute").notNull(),
    endMinute: smallint("end_minute").notNull(),
  },
  (t) => ({ byEntrepreneur: index("availability_slots_entrepreneur_idx").on(t.entrepreneurId) }),
);

export const orders = pgTable(
  "orders",
  {
    id: uuid("id").primaryKey(),
    requesterId: uuid("requester_id").notNull().references(() => entrepreneurs.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    demandUnits: integer("demand_units").notNull(),
    ownCapacityUnits: integer("own_capacity_units").notNull(),
    excessUnits: integer("excess_units").notNull(),
    windowStart: ts("window_start").notNull(),
    windowEnd: ts("window_end").notNull(),
    preparationHours: doublePrecision("preparation_hours").notNull(),
    maxDistanceKm: doublePrecision("max_distance_km").notNull().default(15),
    lat: doublePrecision("lat").notNull(),
    lng: doublePrecision("lng").notNull(),
    status: orderStatus("status").notNull().default("open"),
    isSynthetic: boolean("is_synthetic").notNull().default(false),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => ({ byRequester: index("orders_requester_idx").on(t.requesterId, t.createdAt) }),
);

export const orderSkills = pgTable(
  "order_skills",
  {
    orderId: uuid("order_id").notNull().references(() => orders.id, { onDelete: "cascade" }),
    skillId: uuid("skill_id").notNull().references(() => skills.id, { onDelete: "cascade" }),
  },
  (t) => ({ pk: primaryKey({ columns: [t.orderId, t.skillId] }) }),
);

export const recommendationRuns = pgTable(
  "recommendation_runs",
  {
    id: uuid("id").primaryKey(),
    orderId: uuid("order_id").notNull().references(() => orders.id, { onDelete: "cascade" }),
    createdAt: ts("created_at").notNull().defaultNow(),
    engineVersion: text("engine_version").notNull(),
    status: text("status").notNull(),
    excessUnits: integer("excess_units").notNull(),
    evaluated: integer("evaluated").notNull(),
    feasible: integer("feasible").notNull(),
    durationMs: doublePrecision("duration_ms").notNull(),
    result: jsonb("result").$type<StoredRunResult>().notNull(),
  },
  (t) => ({ byOrder: index("recommendation_runs_order_idx").on(t.orderId, t.createdAt) }),
);

export const collaborationRequests = pgTable(
  "collaboration_requests",
  {
    id: uuid("id").primaryKey(),
    orderId: uuid("order_id").notNull().references(() => orders.id, { onDelete: "cascade" }),
    requesterId: uuid("requester_id").notNull().references(() => entrepreneurs.id, { onDelete: "cascade" }),
    partnerId: uuid("partner_id").notNull().references(() => entrepreneurs.id, { onDelete: "cascade" }),
    runId: uuid("run_id").references(() => recommendationRuns.id, { onDelete: "set null" }),
    quantityUnits: integer("quantity_units").notNull(),
    message: text("message").notNull().default(""),
    status: requestStatus("status").notNull().default("pending"),
    matchScore: doublePrecision("match_score"),
    matchRank: integer("match_rank"),
    distanceKm: doublePrecision("distance_km"),
    cancelledBy: cancelledByEnum("cancelled_by"),
    createdAt: ts("created_at").notNull().defaultNow(),
    respondedAt: ts("responded_at"),
    acceptedAt: ts("accepted_at"),
    startedAt: ts("started_at"),
    completedAt: ts("completed_at"),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => ({
    activePerPartner: uniqueIndex("uniq_active_request_per_partner").on(t.orderId, t.partnerId).where(sql`${t.status} in ('pending', 'accepted', 'in_progress', 'completed')`),
    byPartner: index("requests_partner_idx").on(t.partnerId, t.createdAt),
    byRequester: index("requests_requester_idx").on(t.requesterId, t.createdAt),
  }),
);

export const ratings = pgTable(
  "ratings",
  {
    id: uuid("id").primaryKey(),
    requestId: uuid("request_id").notNull().references(() => collaborationRequests.id, { onDelete: "cascade" }),
    raterId: uuid("rater_id").notNull().references(() => entrepreneurs.id, { onDelete: "cascade" }),
    rateeId: uuid("ratee_id").notNull().references(() => entrepreneurs.id, { onDelete: "cascade" }),
    stars: smallint("stars").notNull(),
    comment: text("comment").notNull().default(""),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => ({
    uniqueRating: uniqueIndex("uniq_rating_per_rater").on(t.requestId, t.raterId),
    byRatee: index("ratings_ratee_idx").on(t.rateeId),
  }),
);

export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").primaryKey(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    title: text("title").notNull(),
    body: text("body").notNull(),
    link: text("link"),
    dedupKey: text("dedup_key"),
    readAt: ts("read_at"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => ({
    byUser: index("notifications_user_created_idx").on(t.userId, t.createdAt),
    dedup: uniqueIndex("uniq_notification_dedup").on(t.userId, t.dedupKey).where(sql`${t.dedupKey} is not null`),
  }),
);

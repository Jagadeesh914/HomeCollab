import { z } from "zod";

const email = z.string().trim().toLowerCase().email().max(254);
const text = (min: number, max: number) => z.string().trim().min(min).max(max);
const lat = z.number().min(-90).max(90);
const lng = z.number().min(-180).max(180);
const skillName = z.string().trim().min(2).max(40);

export const registerSchema = z
  .object({
    email,
    password: z.string().min(8, "Use at least 8 characters").max(128),
    businessName: text(2, 80),
    ownerName: text(2, 80),
    city: text(2, 60),
    lat,
    lng,
    capacityUnits: z.number().int().min(0).max(100_000).default(20),
  })
  .strict();

export const loginSchema = z.object({ email, password: z.string().min(1).max(128) }).strict();

export const profilePatchSchema = z
  .object({
    businessName: text(2, 80),
    ownerName: text(2, 80),
    bio: z.string().trim().max(500),
    city: text(2, 60),
    lat,
    lng,
    utcOffsetMinutes: z.number().int().min(-720).max(840),
    capacityUnits: z.number().int().min(0).max(100_000),
    committedUnits: z.number().int().min(0).max(100_000),
    openToCollab: z.boolean(),
    declaredExperienceOrders: z.number().int().min(0).max(100_000),
  })
  .partial()
  .strict();

export const skillsSchema = z.object({ skills: z.array(skillName).max(20) }).strict();

export const availabilitySchema = z
  .object({
    slots: z
      .array(
        z
          .object({
            weekday: z.number().int().min(0).max(6),
            startMinute: z.number().int().min(0).max(1439),
            endMinute: z.number().int().min(1).max(1440),
          })
          .strict()
          .refine((s) => s.endMinute > s.startMinute, "endMinute must be after startMinute"),
      )
      .max(42),
  })
  .strict();

export const createOrderSchema = z
  .object({
    title: text(3, 100),
    description: z.string().trim().max(1000).default(""),
    demandUnits: z.number().int().min(1).max(100_000),
    ownCapacityUnits: z.number().int().min(0).max(100_000).optional(),
    windowStart: z.string().datetime({ offset: true }),
    windowEnd: z.string().datetime({ offset: true }),
    preparationHours: z.number().min(0).max(168),
    maxDistanceKm: z.number().min(1).max(200).default(15),
    skills: z.array(skillName).min(1).max(10),
    lat: lat.optional(),
    lng: lng.optional(),
  })
  .strict();

export const verifyEmailSchema = z.object({ token: z.string().trim().min(10).max(256) }).strict();

export const resendVerificationSchema = z.object({ email: email.optional() }).strict();

export const forgotPasswordSchema = z.object({ email }).strict();

export const resetPasswordSchema = z
  .object({
    token: z.string().trim().min(10).max(256),
    password: z.string().min(8, "Use at least 8 characters").max(128),
  })
  .strict();

export const sendRequestSchema = z
  .object({
    partnerId: z.string().uuid(),
    runId: z.string().uuid(),
    message: z.string().trim().max(500).default(""),
    quantityUnits: z.number().int().min(1).max(100_000).optional(),
  })
  .strict();

export const allocateSplitSchema = z
  .object({
    runId: z.string().uuid(),
    message: z.string().trim().max(500).default(""),
    allocations: z
      .array(
        z
          .object({
            partnerId: z.string().uuid(),
            quantityUnits: z.number().int().min(1).max(100_000),
          })
          .strict(),
      )
      .min(1)
      .max(20),
  })
  .strict();

export const reassignSchema = z.object({ message: z.string().trim().max(500).default("") }).strict();

export const ratingSchema = z
  .object({
    stars: z.number().int().min(1).max(5),
    comment: z.string().trim().max(500).default(""),
  })
  .strict();

export const roleQuerySchema = z.enum(["requester", "partner", "all"]).default("all");

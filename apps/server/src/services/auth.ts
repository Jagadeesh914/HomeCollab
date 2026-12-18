import { randomUUID } from "node:crypto";
import type { AuthNoticeDto, MeDto } from "@homecollab/shared";
import { createMailer, type EmailDeliveryMode, type EmailSender } from "../auth/mailer";
import { hashPassword, verifyPassword } from "../auth/password";
import { generateOpaqueToken, hashOpaqueToken, signToken } from "../auth/token";
import { badRequest, conflict, unauthenticated } from "../domain/errors";
import { UniqueViolationError, type Repo } from "../domain/repo";
import type { AuthTokenPurpose, AuthTokenRecord, EntrepreneurRecord, UserRecord } from "../domain/types";
import type { Actor, ServiceDeps } from "./context";
import type { NotificationService } from "./notifications";

export interface RegisterInput {
  email: string;
  password: string;
  businessName: string;
  ownerName: string;
  city: string;
  lat: number;
  lng: number;
  capacityUnits: number;
}

const EMAIL_VERIFICATION_TTL_MS = 24 * 3_600_000;
const PASSWORD_RESET_TTL_MS = 30 * 60_000;

let dummyHash: Promise<string> | undefined;

export class AuthService {
  private readonly mailer: EmailSender;
  private readonly appUrl: string;

  constructor(
    private readonly deps: ServiceDeps,
    private readonly notifications?: NotificationService,
  ) {
    this.mailer = deps.mailer ?? createMailer({ nodeEnv: "test", log: () => {} });
    this.appUrl = (deps.appUrl ?? "http://localhost:5173").replace(/\/+$/, "");
  }

  async register(input: RegisterInput): Promise<{ token: string; me: MeDto }> {
    const { repo, clock } = this.deps;
    const now = clock();
    const email = input.email.trim().toLowerCase();
    if (await repo.findUserByEmail(email)) throw conflict("An account with this email already exists");

    const user: UserRecord = {
      id: randomUUID(),
      email,
      passwordHash: await hashPassword(input.password),
      emailVerifiedAt: null,
      sessionVersion: 1,
      createdAt: now,
    };
    const entrepreneur: EntrepreneurRecord = {
      id: randomUUID(),
      userId: user.id,
      businessName: input.businessName.trim(),
      ownerName: input.ownerName.trim(),
      bio: "",
      city: input.city.trim(),
      lat: input.lat,
      lng: input.lng,
      utcOffsetMinutes: 330,
      capacityUnits: input.capacityUnits,
      committedUnits: 0,
      openToCollab: true,
      declaredExperienceOrders: 0,
      isSynthetic: false,
      createdAt: now,
      updatedAt: now,
    };
    try {
      await repo.createUserWithProfile(user, entrepreneur);
    } catch (err) {
      if (err instanceof UniqueViolationError && err.constraint === "email") throw conflict("An account with this email already exists");
      throw err;
    }

    const rawToken = await this.issueAuthToken(repo, user.id, "email_verification", EMAIL_VERIFICATION_TTL_MS, now);
    const url = `${this.appUrl}/verify-email?token=${encodeURIComponent(rawToken)}`;
    await this.mailer.send({
      to: user.email,
      subject: "Verify your HomeCollab email address",
      text: `Verify your HomeCollab account by opening: ${url}`,
      url,
      kind: "verification",
      rawToken,
    });

    return { token: this.issueToken(user, entrepreneur), me: this.toMe(user, entrepreneur) };
  }

  async login(emailRaw: string, password: string): Promise<{ token: string; me: MeDto }> {
    const { repo } = this.deps;
    const user = await repo.findUserByEmail(emailRaw.trim().toLowerCase());
    // Always do one hash verification so that unknown emails and wrong passwords take similar time.
    dummyHash ??= hashPassword("not-a-real-password");
    const ok = await verifyPassword(password, user?.passwordHash ?? (await dummyHash));
    if (!user || !ok) throw unauthenticated("Invalid email or password");
    const entrepreneur = await this.entrepreneurOfUser(user.id);
    return { token: this.issueToken(user, entrepreneur), me: this.toMe(user, entrepreneur) };
  }

  async me(userId: string, entrepreneurId: string): Promise<MeDto> {
    const user = await this.deps.repo.getUserById(userId);
    const entrepreneur = await this.deps.repo.getEntrepreneur(entrepreneurId);
    if (!user || !entrepreneur || entrepreneur.userId !== user.id) throw unauthenticated("Your session is no longer valid");
    return this.toMe(user, entrepreneur);
  }

  async verifySession(userId: string, sessionVersion: number | undefined): Promise<boolean> {
    const user = await this.deps.repo.getUserById(userId);
    if (!user) return false;
    return user.sessionVersion === (sessionVersion ?? 1);
  }

  async verifyEmail(rawToken: string): Promise<{ verified: true }> {
    const { repo, clock } = this.deps;
    const now = clock();
    const tokenHash = hashOpaqueToken(rawToken.trim());
    await repo.transaction(async (tx) => {
      const consumed = await tx.consumeAuthToken(tokenHash, "email_verification", now);
      if (!consumed) throw badRequest("This verification link is invalid or has expired.");
      const user = await tx.getUserById(consumed.userId);
      if (!user) throw badRequest("This verification link is invalid or has expired.");
      if (!user.emailVerifiedAt) {
        await tx.updateUser(user.id, { emailVerifiedAt: now });
        await this.notifications?.notifyUser(tx, {
          userId: user.id,
          type: "email_verified",
          title: "Email address verified",
          body: "Your email address has been verified.",
          link: "/app/profile",
          dedupKey: `email-verified:${user.id}`,
        });
      }
    });
    return { verified: true };
  }

  async resendVerification(input: { actor?: Actor | null; email?: string }): Promise<AuthNoticeDto> {
    const { repo, clock } = this.deps;
    const now = clock();
    let user: UserRecord | null = null;
    if (input.actor) {
      user = await repo.getUserById(input.actor.userId);
    } else if (input.email) {
      user = await repo.findUserByEmail(input.email.trim().toLowerCase());
    }

    let deliveryMode: EmailDeliveryMode | undefined;
    if (user && !user.emailVerifiedAt) {
      const rawToken = await repo.transaction(async (tx) => {
        await tx.invalidateUnusedAuthTokens(user!.id, "email_verification", now);
        return this.issueAuthToken(tx, user!.id, "email_verification", EMAIL_VERIFICATION_TTL_MS, now);
      });
      const url = `${this.appUrl}/verify-email?token=${encodeURIComponent(rawToken)}`;
      const res = await this.mailer.send({
        to: user.email,
        subject: "Verify your HomeCollab email address",
        text: `Verify your HomeCollab account by opening: ${url}`,
        url,
        kind: "verification",
        rawToken,
      });
      deliveryMode = res.deliveryMode;
    }

    // Never reveal whether an email is registered or already verified.
    return {
      message: "If an unverified account matches that email, a verification link has been prepared.",
      ...(deliveryMode === "unconfigured" ? { deliveryMode: "unconfigured" } : {}),
    };
  }

  async forgotPassword(emailRaw: string): Promise<AuthNoticeDto> {
    const { repo, clock } = this.deps;
    const now = clock();
    const user = await repo.findUserByEmail(emailRaw.trim().toLowerCase());

    if (user) {
      const rawToken = await repo.transaction(async (tx) => {
        await tx.invalidateUnusedAuthTokens(user.id, "password_reset", now);
        return this.issueAuthToken(tx, user.id, "password_reset", PASSWORD_RESET_TTL_MS, now);
      });
      const url = `${this.appUrl}/reset-password?token=${encodeURIComponent(rawToken)}`;
      await this.mailer.send({
        to: user.email,
        subject: "Reset your HomeCollab password",
        text: `Reset your HomeCollab password by opening (expires in 30 minutes): ${url}`,
        url,
        kind: "password_reset",
        rawToken,
      });
    }

    // Identical response regardless of whether the email exists.
    return {
      message: "If an account exists for that email, password reset instructions have been prepared.",
    };
  }

  async resetPassword(rawToken: string, newPassword: string): Promise<void> {
    const { repo, clock } = this.deps;
    const now = clock();
    const tokenHash = hashOpaqueToken(rawToken.trim());
    const passwordHash = await hashPassword(newPassword);

    await repo.transaction(async (tx) => {
      const consumed = await tx.consumeAuthToken(tokenHash, "password_reset", now);
      if (!consumed) throw badRequest("This password reset link is invalid or has expired.");
      const user = await tx.getUserById(consumed.userId);
      if (!user) throw badRequest("This password reset link is invalid or has expired.");
      await tx.updateUser(user.id, {
        passwordHash,
        sessionVersion: user.sessionVersion + 1,
      });
      await tx.invalidateUnusedAuthTokens(user.id, "password_reset", now);
      await this.notifications?.notifyUser(tx, {
        userId: user.id,
        type: "password_reset",
        title: "Password updated",
        body: "Your password was reset and earlier sessions were signed out.",
        link: "/app/profile",
        dedupKey: `password-reset:${consumed.id}`,
      });
    });
  }

  private async issueAuthToken(
    repo: Repo,
    userId: string,
    purpose: AuthTokenPurpose,
    ttlMs: number,
    now: Date,
  ): Promise<string> {
    const rawToken = generateOpaqueToken();
    const record: AuthTokenRecord = {
      id: randomUUID(),
      userId,
      purpose,
      tokenHash: hashOpaqueToken(rawToken),
      expiresAt: new Date(now.getTime() + ttlMs),
      usedAt: null,
      createdAt: now,
    };
    await repo.createAuthToken(record);
    return rawToken;
  }

  private async entrepreneurOfUser(userId: string): Promise<EntrepreneurRecord> {
    // Profiles are created together with users, so a missing profile is a data-integrity problem.
    const e = await this.deps.repo.getEntrepreneurByUserId(userId);
    if (!e) throw new Error(`user ${userId} has no entrepreneur profile`);
    return e;
  }

  private issueToken(user: UserRecord, e: EntrepreneurRecord): string {
    return signToken(
      { sub: user.id, eid: e.id, sv: user.sessionVersion },
      this.deps.jwtSecret,
      this.deps.tokenTtlSeconds,
      this.deps.clock().getTime(),
    );
  }

  private toMe(user: UserRecord, e: EntrepreneurRecord): MeDto {
    return {
      userId: user.id,
      entrepreneurId: e.id,
      email: user.email,
      emailVerified: Boolean(user.emailVerifiedAt),
      businessName: e.businessName,
      ownerName: e.ownerName,
      isSynthetic: e.isSynthetic,
    };
  }
}
